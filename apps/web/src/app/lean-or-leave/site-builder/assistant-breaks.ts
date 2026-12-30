import { distributionIssue, type Distribution } from "./distribution";
import type { ModelTarget } from "./assistant-model";
import { shiftName, type Shift, type Site } from "./model";
import { staffKey, setDistribution } from "./distribution-keys";
import type { Role } from "./team-coverage";
import {
  breakLabels,
  defaultShiftPolicy,
  shiftMinutes,
  validShiftPolicy,
  type BreakWindow,
  type ShiftPolicy,
} from "./shift-policy";

const yesNo = (value: boolean) => (value ? "yes" : "no");

export function policyValues(policy: ShiftPolicy): Record<string, string> {
  const values: Record<string, string> = {
    enabled: yesNo(policy.enabled),
    mode: policy.mode,
    seed: String(policy.seed),
    relief: yesNo(policy.relief),
    interruptSetup: yesNo(policy.interruptSetup),
    autonomousMixing: yesNo(policy.autonomousMixing),
    walkMinutes: String(policy.walkMinutes),
    handoverMinutes: String(policy.handoverMinutes),
  };
  for (const key of ["regular", "flexible"] as const) {
    values[key + "Earliest"] = String(policy[key].earliest);
    values[key + "Latest"] = String(policy[key].latest);
    values[key + "Duration"] = String(policy[key].duration);
  }
  return values;
}

function timing(w: BreakWindow) {
  return (
    w.earliest + "–" + w.latest + " min start, " + w.duration + " min duration"
  );
}

const shifts = Object.keys(shiftName) as Shift[];
const teams: Array<Role | undefined> = [
  undefined,
  "Production",
  "Warehouse",
  "Lab",
];
export function proposedAbsence(raw: string): Distribution | undefined {
  if (raw === "inherit") return;
  const params = raw.split(";").map((item) => {
    const v = item.trim().replace(",", ".");
    return /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN;
  });
  const result: Distribution = {
    kind: params.length === 1 ? "binomial" : "empirical",
    origin: "assumption",
    params,
  };
  const issue = distributionIssue(result, "absence");
  if (issue) throw Error(issue);
  return result;
}

export function localAbsenceRates(d: Distribution) {
  const values = d.params.join("; ");
  return d.kind === "binomial"
    ? values + "%"
    : "Empirical (" +
        d.params.length +
        ") " +
        (values.length <= 720 ? values + "%" : "see distribution");
}
function absenceRows(site: Site, local: boolean) {
  return shifts.flatMap((shift) =>
    teams.map((role) => {
      const value = site.uncertainty?.[staffKey(shift, role)];
      const summary = !value
        ? role
          ? "inherited"
          : "off"
        : local || value.kind === "binomial"
          ? localAbsenceRates(value)
          : "empirical (" + value.params.length + ")";
      return {
        value,
        label:
          shiftName[shift] + " " + (role ?? "shift") + " absence " + summary,
      };
    }),
  );
}

export function breaksTarget(site: Site, local = false): ModelTarget {
  const policy = site.shiftPolicy ?? defaultShiftPolicy();
  const absence = absenceRows(site, local);
  return {
    id: "breaks:policy",
    field: "breaks",
    kind: "object",
    label: "Breaks and relief",
    configured: true,
    unit: "",
    current: [
      policy.enabled ? "All shifts" : "Disabled",
      breakLabels[policy.mode],
      "Seed " + policy.seed,
      "Regular " + timing(policy.regular),
      "Flexible " + timing(policy.flexible),
      "Walk " + policy.walkMinutes + " min",
      "Handover " + policy.handoverMinutes + " min",
      "Qualified relief " + yesNo(policy.relief),
      "Pause setup and cleaning " + yesNo(policy.interruptSetup),
      "Unattended mixing " + yesNo(policy.autonomousMixing),
      ...absence.map((row) => row.label),
    ].join(" · "),
    impact:
      "Start times are minutes from shift start. Both breaks must fit in order within " +
      shiftMinutes +
      " minutes. A plan can override the strategy, including when plant breaks are disabled. Recipe phases can override unattended mixing.",
    fingerprint: JSON.stringify([
      policyValues(policy),
      absence.map((row) => row.value),
    ]),
  };
}

export function editBreaks(site: Site, values: Map<string, string>): Site {
  if (
    ["absenceShift", "absenceTeam", "absencePct"].some((k) => values.has(k))
  ) {
    const shift = shifts.find(
      (s) => shiftName[s].toLowerCase() === values.get("absenceShift"),
    );
    const team = values.get("absenceTeam");
    const role = teams.find((r) => r === team);
    const raw = values.get("absencePct");
    if (!shift || (!role && team !== "all") || !raw)
      throw Error(
        "Choose a shift, team and an absence rate between 0 and 100%.",
      );
    const uncertainty = setDistribution(
      site.uncertainty,
      staffKey(shift, role),
      proposedAbsence(raw),
    );
    site = { ...site, uncertainty };
    values = new Map(values);
    for (const k of ["absenceShift", "absenceTeam", "absencePct"])
      values.delete(k);
    if (!values.size) return site;
  }
  const fields = policyValues(site.shiftPolicy ?? defaultShiftPolicy());
  for (const [key, value] of values) {
    if (!Object.hasOwn(fields, key))
      throw Error("Choose a setting in Breaks and relief.");
    fields[key] = value;
  }
  const flag = (key: string) => {
    if (fields[key] !== "yes" && fields[key] !== "no")
      throw Error("Use yes or no for shift options.");
    return fields[key] === "yes";
  };
  const whole = (key: string) => {
    if (!/^\d+$/.test(fields[key]))
      throw Error("Use whole numbers for shift minutes and the random seed.");
    return Number(fields[key]);
  };
  const window = (key: "regular" | "flexible") => ({
    earliest: whole(key + "Earliest"),
    latest: whole(key + "Latest"),
    duration: whole(key + "Duration"),
  });
  const shiftPolicy = {
    enabled: flag("enabled"),
    mode: fields.mode,
    seed: whole("seed"),
    regular: window("regular"),
    flexible: window("flexible"),
    walkMinutes: whole("walkMinutes"),
    handoverMinutes: whole("handoverMinutes"),
    relief: flag("relief"),
    interruptSetup: flag("interruptSetup"),
    autonomousMixing: flag("autonomousMixing"),
  };
  if (!validShiftPolicy(shiftPolicy))
    throw Error(
      "Check the break strategy, seed and times. The regular break must finish before the flexible window and both must end by minute " +
        shiftMinutes +
        ".",
    );
  return { ...site, shiftPolicy };
}
