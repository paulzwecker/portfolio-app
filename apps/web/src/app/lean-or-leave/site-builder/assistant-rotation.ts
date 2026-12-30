import { rosterRevision } from "./coded-roster";
import { proposedAbsence } from "./assistant-breaks";
import {
  assignTeam,
  clock,
  modelMembers,
  replaceModel,
  shiftTemplate,
  shiftTemplates,
  teamLetter,
  type Duty,
  type ShiftModel,
  type Template,
} from "./shift-model";
import { shiftName, type Person, type Site } from "./model";
import type { ModelTarget } from "./assistant-model";
import type { ChatTarget, ObjectChange } from "./assistant-types";

export function rotationTargets(site: Site): ModelTarget[] {
  const models = site.shiftModels ?? [];
  const targets = models.map((m): ModelTarget => {
    const members = modelMembers(site, m.id);
    return {
      id: "rotation:" + m.id,
      kind: "object",
      field: "rotation",
      modelId: m.id,
      label: "Shift model · " + m.name,
      configured: true,
      unit: "",
      current: [
        m.name,
        m.teams + " teams",
        m.cadence + (m.reverse ? " reverse" : ""),
        "First team " + teamLetter(m.offset),
        m.sundayNight ? "Sunday night starts week" : "Monday starts week",
        ...m.duties.map(encodeDuty),
        ...Object.keys(m.absence ?? {}).map((r) => r + " absence override"),
      ].join(" · "),
      impact:
        members.length +
        " assigned. Days Mon–Sun. R required, O optional, X extra on, - off. Updating this pattern moves all assigned teams.",
      fingerprint: JSON.stringify([
        m,
        members.map((p) => [rosterRevision(p.id), p.rotation?.team]),
      ]),
    };
  });
  if (models.length < 24) {
    let n = 1;
    while (models.some((m) => m.id === "rotation-" + n)) n++;
    targets.push({
      id: "create:rotation:1",
      kind: "object",
      field: "rotation",
      modelId: "rotation-" + n,
      create: true,
      label: "New shift model",
      configured: false,
      current: "Not added",
      unit: "",
      impact:
        "Choose a template and name. People can join a specific team in this review.",
      fingerprint: "rotation-" + n,
    });
  }
  return targets;
}
const encodeDuty = (d: Duty) =>
  clock(d.start) + "-" + clock(d.end) + " " + d.days;
function decodeDuty(v: string) {
  const match = v.match(
    /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d) ([-ROX]{7})$/,
  );
  if (!match) throw Error("Check shift times and seven day codes.");
  return {
    start: Number(match[1]) * 60 + Number(match[2]),
    end: Number(match[3]) * 60 + Number(match[4]),
    days: match[5],
  };
}
export function rotationValues(m: ShiftModel) {
  const result: Record<string, string> = {
    name: m.name,
    teams: String(m.teams),
    cadence: m.cadence,
    reverse: m.reverse ? "yes" : "no",
    sundayNight: m.sundayNight ? "yes" : "no",
    offset: String(m.offset),
  };
  for (let i = 0; i < 3; i++)
    result["duty" + (i + 1)] = m.duties[i] ? encodeDuty(m.duties[i]) : "none";
  return result;
}
// Keep temporary invalid values in the form until the whole model validates.
export function rotationDraft(
  base: ShiftModel,
  values: Record<string, string>,
): ShiftModel {
  const fields = { ...rotationValues(base), ...values };
  const duties = [fields.duty1, fields.duty2, fields.duty3];
  if (duties[0] === "none" || (duties[1] === "none" && duties[2] !== "none"))
    throw Error("Provide shift times in order.");
  return {
    ...base,
    name: fields.name,
    teams: Number(fields.teams),
    cadence: fields.cadence as ShiftModel["cadence"],
    offset: Number(fields.offset),
    reverse: fields.reverse === "yes",
    sundayNight: fields.sundayNight === "yes",
    duties: duties.filter((d) => d !== "none").map(decodeDuty),
  };
}
export function editRotation(
  site: Site,
  source: ModelTarget,
  v: Map<string, string>,
) {
  const id = source.modelId!;
  const existing = site.shiftModels?.find((m) => m.id === id);
  if (v.has("remove")) {
    if (!existing || modelMembers(site, id).length)
      throw Error("Reassign all people before removing this shift model.");
    return {
      ...site,
      shiftModels: site.shiftModels?.filter((m) => m.id !== id),
    };
  }
  const template = v.get("template") as Template;
  if (
    source.create
      ? !Object.hasOwn(shiftTemplates, template)
      : !existing || template
  )
    throw Error("Choose a template for new shift models only.");
  const base = existing ?? shiftTemplate(template, id);
  const m = rotationDraft(base, Object.fromEntries(v));
  const role = v.get("absenceTeam"),
    rate = v.get("absencePct");
  if (
    rate &&
    role &&
    (role === "Production" || role === "Lab" || role === "Warehouse")
  ) {
    const value = proposedAbsence(rate);
    m.absence = { ...m.absence };
    if (value) m.absence[role] = value;
    else delete m.absence[role];
  }
  return replaceModel(site, m);
}
export function shiftLabel(site: Site, p: Person) {
  const r = p.rotation;
  if (!r) return shiftName[p.shift];
  return (
    (site.shiftModels?.find((m) => m.id === r.modelId)?.name ??
      "Unknown model") +
    " · Team " +
    teamLetter(r.team)
  );
}
export function shiftValue(p: Person) {
  return p.rotation
    ? "rotation:" + p.rotation.modelId + "/" + teamLetter(p.rotation.team)
    : shiftName[p.shift].toLowerCase();
}
export function applyShift(
  site: Site,
  person: Person,
  value: string | undefined,
) {
  if (!value) return;
  const [key, letter] = value.split("/");
  const model = site.shiftModels?.find((m) => "rotation:" + m.id === key);
  const n = model
    ? letter?.charCodeAt(0) - 65
    : Object.values(shiftName).findIndex((s) => s.toLowerCase() === value);
  if (!Number.isInteger(n) || n < 0 || n >= (model?.teams ?? 3))
    throw Error("Check the shift model and team.");
  const next = assignTeam(person, model, n);
  person.shift = next.shift;
  if (next.rotation) person.rotation = next.rotation;
  else delete person.rotation;
}

export function previewRotation(message: string, targets: ChatTarget[]) {
  function propose(id: string, values: Record<string, string>) {
    const change: ObjectChange = {
      id,
      fields: Object.entries(values).map(([key, value]) => ({ key, value })),
      reason: "Review the team pattern and its effect on coverage.",
      assumption: false,
    };
    return {
      reply:
        "Check the shift pattern and assignment in People before accepting.",
      changes: [change],
      questions: [],
    };
  }
  const create = message.match(
    /^(?:add shift model|schichtmodell) (24\/5[.,]5|24\/7|16\/5|8\/5)(?: (?:named|als) (.+?))?(?: anlegen)?[.]?$/i,
  );
  if (create && targets.some((t) => t.id === "create:rotation:1")) {
    const template = create[1].replace(",", ".");
    return propose("create:rotation:1", {
      template,
      name: create[2] || template,
    });
  }
  const move = message.match(
    /^(?:assign|move|versetze) ([PWL]\d{3,8}) (?:to|in) (.+?)[, ]+team ([A-D])[.]?$/i,
  );
  const extra = message.match(
    /^(enable|disable) optional shifts (?:on|for) (.+?)[.]?$/i,
  );
  const rate = message.match(
    /^set absence for (Production|Lab|Warehouse) (?:on |in )?shift model (.+?) to (inherit|\d+(?:[.,]\d+)?%)[.]?$/i,
  );
  const name = move?.[2] ?? extra?.[2] ?? rate?.[2];
  if (!name) return;
  const target = targets.find(
    (t) =>
      t.id.startsWith("rotation:") &&
      t.label.toLowerCase() === "shift model · " + name.toLowerCase(),
  );
  if (rate && target) {
    const role = rate[1].toLowerCase();
    return propose(target.id, {
      absenceTeam: role[0].toUpperCase() + role.slice(1),
      absencePct: rate[3].replace("%", "").toLowerCase(),
    });
  }
  if (move && target) {
    const code = move[1].toUpperCase();
    const id =
      (code.startsWith("W")
        ? "warehouse"
        : code.startsWith("L")
          ? "labstaff"
          : "operator") +
      ":" +
      code;
    if (targets.some((t) => t.id === id))
      return propose(id, { shift: target.id + "/" + move[3].toUpperCase() });
  }
  if (extra && target) {
    const enabled = extra[1].toLowerCase() === "enable";
    const lines = target.current
      .split(" · ")
      .filter((x) => /^\d\d:\d\d-\d\d:\d\d [-ROX]{7}$/.test(x));
    const updates: Record<string, string> = {};
    lines.forEach((v, i) => {
      const updated = enabled ? v.replaceAll("O", "X") : v.replaceAll("X", "O");
      if (v !== updated) updates["duty" + (i + 1)] = updated;
    });
    if (Object.keys(updates).length) return propose(target.id, updates);
  }
  return {
    reply: "Check the model, team and optional hours in Shift settings.",
    questions: ["Which model and team should change?"],
    changes: [],
  };
}
