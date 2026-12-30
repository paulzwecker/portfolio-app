import { validDistribution, type Distribution } from "./distribution";
import type { Person, Shift, Site } from "./model";
import type { Role } from "./team-coverage";

// Clock minutes on the day a duty begins. Every row has seven day codes
// (Mon–Sun). Optional windows remain in the model when switched off.
export const dayCodes = {
  "-": "Off",
  R: "Required",
  O: "Optional",
  X: "Extra on",
};
export type Duty = { start: number; end: number; days: string };
export type ShiftModel = {
  id: string;
  name: string;
  teams: number;
  cadence: "weekly" | "blocks" | "fixed";
  reverse: boolean;
  sundayNight: boolean;
  offset: number;
  duties: Duty[];
  absence?: Partial<Record<Role, Distribution>>;
};
export const shiftTemplates = {
  "24/5.5": "24/5.5 · 3 teams",
  "24/7": "24/7 · 4 teams",
  "16/5": "16/5 · 2 teams",
  "8/5": "8/5 · Day shift",
};
export type Template = keyof typeof shiftTemplates;
export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const teamLetter = (n: number) => String.fromCharCode(65 + n);
export const clock = (minute: number) =>
  String(Math.floor(minute / 60)).padStart(2, "0") +
  ":" +
  String(minute % 60).padStart(2, "0");
export const dutyHours = (d: Duty) => clock(d.start) + "–" + clock(d.end);
export function shiftTemplate(template: Template, id: string): ShiftModel {
  const continuous = template === "24/7";
  const weekly = template === "24/5.5";
  const day = template === "8/5";
  const workdays = continuous ? "RRRRRRR" : "RRRRR--";
  return {
    id,
    name: template,
    teams: continuous ? 4 : weekly ? 3 : day ? 1 : 2,
    cadence: continuous ? "blocks" : day ? "fixed" : "weekly",
    reverse: weekly,
    sundayNight: weekly,
    offset: 0,
    duties: day
      ? [{ start: 540, end: 1020, days: workdays }]
      : [
          { start: 360, end: 840, days: weekly ? "RRRRRO-" : workdays },
          { start: 840, end: 1320, days: workdays },
          ...(continuous || weekly
            ? [{ start: 1320, end: 360, days: weekly ? "RRRRR-R" : workdays }]
            : []),
        ],
  };
}
const bands: Shift[] = ["Früh", "Spät", "Nacht"];
const mod = (n: number, k: number) => ((n % k) + k) % k;
export const legacyShiftAt = (at: number) =>
  bands[mod(Math.floor(at / 480), 3)];
export function assignTeam(
  person: Person,
  model: ShiftModel | undefined,
  team: number,
): Person {
  const updated = { ...person, shift: bands[team % 3] };
  if (model) updated.rotation = { modelId: model.id, team };
  else delete updated.rotation;
  return updated;
}

export function dutyTeam(model: ShiftModel, row: number, day: number) {
  const dow = mod(day, 7);
  const week = Math.floor(day / 7);
  const turns =
    model.cadence === "blocks"
      ? week * 3 + (dow >= 4 ? 2 : dow >= 2 ? 1 : 0)
      : model.cadence === "weekly"
        ? week +
          Number(
            model.sundayNight &&
              dow === 6 &&
              model.duties[row].end < model.duties[row].start,
          )
        : 0;
  return mod(
    row + model.offset + (model.reverse ? turns : -turns),
    model.teams,
  );
}
export function dutyLength(d: Duty) {
  return mod(d.end - d.start, 1440);
}
const active = (d: Duty, day: number) => "RX".includes(d.days[mod(day, 7)]);

// Simulation minute zero is Monday 06:00. Look back one calendar day
// so nights continue across midnight, including the first day of a run.
export function dutyWindow(site: Site, person: Person, at: number) {
  if (!person.rotation) {
    if (person.shift !== legacyShiftAt(at)) return;
    const start = Math.floor(at / 480) * 480;
    return { start, end: start + 480 };
  }
  const { modelId, team } = person.rotation;
  const model = site.shiftModels?.find((m) => m.id === modelId);
  if (!model) return;
  const today = Math.floor((at + 360) / 1440);
  for (let day = today - 1; day <= today; day++) {
    for (let i = 0; i < model.duties.length; i++) {
      const d = model.duties[i],
        start = day * 1440 + d.start - 360;
      if (at < start || !active(d, day)) continue;
      const end = start + dutyLength(d);
      if (at < end && dutyTeam(model, i, day) === team) return { start, end };
    }
  }
}
export const onDuty = (site: Site, p: Person, at: number) =>
  !!dutyWindow(site, p, at);
export function rosterAt(site: Site, people: Person[], at: number): Person[] {
  const shift = legacyShiftAt(at);
  return people
    .filter((p) => onDuty(site, p, at))
    .map((p) => (p.shift === shift ? p : { ...p, shift }));
}
export function nextDutyChange(site: Site, at: number) {
  let next = (Math.floor(at / 480) + 1) * 480;
  const today = Math.floor((at + 360) / 1440);
  for (const model of site.shiftModels ?? []) {
    for (let day = today - 1; day <= today + 1; day++) {
      for (const d of model.duties) {
        if (!active(d, day)) continue;
        const start = day * 1440 + d.start - 360,
          end = start + dutyLength(d);
        if (start > at) next = Math.min(next, start);
        if (end > at) next = Math.min(next, end);
      }
    }
  }
  return next;
}
export function modelMembers(site: Site, id: string) {
  return [
    ...site.people,
    ...(site.teams?.Warehouse ?? []),
    ...(site.teams?.Lab ?? []),
  ].filter((p) => p.rotation?.modelId === id);
}
const integer = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max;
const only = (o: object, keys: string[]) =>
  !!o &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.keys(o).every((k) => keys.includes(k));
export function modelIssue(m: ShiftModel) {
  if (
    !only(m, [
      "id",
      "name",
      "teams",
      "cadence",
      "reverse",
      "sundayNight",
      "offset",
      "duties",
      "absence",
    ]) ||
    typeof m.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,60}$/.test(m.id) ||
    typeof m.name !== "string" ||
    !m.name.trim() ||
    m.name.length > 60 ||
    /[\p{Cc}]/u.test(m.name)
  )
    return "Enter a shift model name of up to 60 characters.";
  if (
    !integer(m.teams, 1, 4) ||
    !integer(m.offset, 0, m.teams - 1) ||
    !["weekly", "fixed", "blocks"].includes(m.cadence) ||
    typeof m.reverse !== "boolean" ||
    typeof m.sundayNight !== "boolean" ||
    !Array.isArray(m.duties) ||
    !m.duties.length ||
    m.duties.length > Math.min(3, m.teams)
  )
    return "Select at least one team for each shift.";
  if (
    m.absence !== undefined &&
    (!only(m.absence, ["Production", "Lab", "Warehouse"]) ||
      Object.values(m.absence).some((d) => !validDistribution(d, "absence")))
  )
    return "Check the absence distribution.";
  const windows: { start: number; end: number }[] = [];
  for (const d of m.duties) {
    if (
      !only(d, ["start", "end", "days"]) ||
      !integer(d.start, 0, 1439) ||
      !integer(d.end, 0, 1439) ||
      !dutyLength(d) ||
      typeof d.days !== "string" ||
      !/^[-ROX]{7}$/.test(d.days) ||
      !/[ROX]/.test(d.days)
    )
      return "Set two different times and at least one working day per shift.";
    for (let day = -1; day <= 7; day++) {
      if (d.days[mod(day, 7)] === "-") continue;
      const start = day * 1440 + d.start;
      windows.push({ start, end: start + dutyLength(d) });
    }
  }
  windows.sort((a, b) => a.start - b.start);
  if (windows.some((w, i) => i > 0 && windows[i - 1].end > w.start))
    return "Shifts in the same model cannot overlap, including optional hours.";
  if (m.cadence === "fixed" && m.teams !== m.duties.length)
    return "Fixed schedules need one team per shift.";
}
export function rotationIssue(site: Site, m: ShiftModel) {
  const issue = modelIssue(m);
  if (issue) return issue;
  if (
    site.shiftModels?.some(
      (x) =>
        x.id !== m.id && x.name.toLowerCase() === m.name.trim().toLowerCase(),
    )
  )
    return "Choose a unique model name.";
  if (modelMembers(site, m.id).some((p) => p.rotation!.team >= m.teams))
    return "Reassign people on the affected team before reducing the team count.";
  if (
    !site.shiftModels?.some((x) => x.id === m.id) &&
    (site.shiftModels?.length ?? 0) >= 24
  )
    return "This plant has 24 shift models.";
}
export function validRotations(site: Site) {
  const models = site.shiftModels;
  if (
    models !== undefined &&
    (!Array.isArray(models) ||
      models.length > 24 ||
      models.some((m) => !!modelIssue(m)) ||
      new Set(models.map((m) => m.id)).size !== models.length ||
      new Set(models.map((m) => m.name.trim().toLowerCase())).size !==
        models.length)
  )
    return false;
  return [
    ...site.people,
    ...(site.teams?.Warehouse ?? []),
    ...(site.teams?.Lab ?? []),
  ].every((p) => {
    const r = p.rotation;
    if (r === undefined) return true;
    if (!only(r, ["modelId", "team"])) return false;
    const m = models?.find((x) => x.id === r.modelId);
    return (
      !!m && integer(r.team, 0, m.teams - 1) && p.shift === bands[r.team % 3]
    );
  });
}
export function replaceModel(site: Site, m: ShiftModel): Site {
  const error = rotationIssue(site, m);
  if (error) throw Error(error);
  const models = site.shiftModels ?? [];
  const next = { ...m, name: m.name.trim() };
  return {
    ...site,
    shiftModels: models.some((x) => x.id === m.id)
      ? models.map((x) => (x.id === m.id ? next : x))
      : [...models, next],
  };
}
