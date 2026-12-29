import type { ModelTarget } from "./assistant-model";
import type { Site } from "./model";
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

export function breaksTarget(site: Site): ModelTarget {
  const policy = site.shiftPolicy ?? defaultShiftPolicy();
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
    ].join(" · "),
    impact:
      "Start times are minutes from shift start. Both breaks must fit in order within " +
      shiftMinutes +
      " minutes. A plan can override the strategy, including when plant breaks are disabled. Recipe phases can override unattended mixing.",
    fingerprint: JSON.stringify(policyValues(policy)),
  };
}

export function editBreaks(site: Site, values: Map<string, string>): Site {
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
