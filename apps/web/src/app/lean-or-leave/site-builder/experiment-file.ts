import { experimentRows, resolveDraws, type Row } from "./experiment-design";
import {
  automaticForm,
  initialForm,
  parseForm,
  type MonteForm,
  type MonteRequest,
} from "./monte-carlo";
import {
  parseStudy,
  isWorkforceKey,
  serializeStudy,
  MAX_STUDY_BYTES,
  STUDY_ENGINE,
} from "./week-study";
import { poolRule } from "./pool-inspections";
import type { HorizonInput } from "./horizon";

export const experimentSize = 2 * MAX_STUDY_BYTES + 1_000_000;
const kind = "factory-twin-experiment";
const schema = 2;
export const fixedRanges = {
  receiptDelayHours: 0,
  labPercent: 0,
  changeoverPercent: 0,
};
export const hasRanges = ({ inputs: i }: MonteForm) =>
  !!(i.changeoverPercent || i.receiptDelayHours || i.labPercent);
export const detailed = (rows: Row[], form: MonteForm) =>
  Object.keys(form.choices).length > 0 ||
  rows.some(
    (r) =>
      !r.categories &&
      ((r.value && !r.inactive) ||
        (r.reference?.value && !r.reference.inactive)),
  );
export function createExperiment(input: HorizonInput, weeks: number) {
  const form = automaticForm(weeks);
  if (detailed(experimentRows(input), form))
    form.inputs = { ...form.inputs, ...fixedRanges };
  return form;
}

export function checkExperiment(form: MonteForm, rows: Row[]) {
  const parsed = parseForm(form);
  const draws = resolveDraws(rows, form.choices);
  if (detailed(rows, form) && hasRanges(form))
    throw Error(
      "Turn off the example ranges before using individual distributions.",
    );
  return { ...parsed, draws };
}

// Save a standalone input snapshot, never a result, project handle or roster.
// Reuse study validation and pseudonymisation for both independent models.
export function saveExperiment({ period, form, input }: MonteRequest) {
  const data = JSON.stringify({
    kind,
    schema,
    engine: STUDY_ENGINE,
    period,
    form,
    baseline: JSON.parse(serializeStudy(input.baseline)),
    variant: JSON.parse(serializeStudy(input.variant)),
  });
  openExperiment(data);
  return data;
}

function object(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
function exact(x: unknown, keys: string[], optional: string[] = []) {
  return (
    object(x) &&
    keys.every((k) => Object.hasOwn(x, k)) &&
    Object.keys(x).every((k) => keys.includes(k) || optional.includes(k))
  );
}

export function openExperiment(data: string): MonteRequest {
  if (
    data.length > experimentSize ||
    new TextEncoder().encode(data).length > experimentSize
  )
    throw Error("The experiment must be 5 MB or smaller.");
  let doc: unknown;
  try {
    doc = JSON.parse(data);
  } catch {
    throw Error("Choose a valid experiment JSON file.");
  }
  if (
    !object(doc) ||
    !exact(doc, [
      "kind",
      "schema",
      "engine",
      "form",
      "period",
      "baseline",
      "variant",
    ]) ||
    doc.kind !== kind ||
    (doc.schema !== 1 && doc.schema !== schema) ||
    (doc.engine !== 8 &&
      doc.engine !== 9 &&
      doc.engine !== 10 &&
      doc.engine !== 11 &&
      doc.engine !== 12 &&
      doc.engine !== 13 &&
      doc.engine !== 14 &&
      doc.engine !== 15 &&
      doc.engine !== STUDY_ENGINE)
  )
    throw Error("Choose a supported Factory Twin experiment.");
  const extended = doc.engine >= 12;
  const p = doc.period,
    f =
      doc.schema === 1 && object(doc.form) && !("monitor" in doc.form)
        ? { ...doc.form, monitor: initialForm(1).monitor }
        : doc.form;
  if (
    !object(p) ||
    !Number.isInteger(p.weeks) ||
    Number(p.weeks) < 1 ||
    Number(p.weeks) > 52 ||
    typeof p.backlog !== "boolean" ||
    (p.repeat !== undefined && typeof p.repeat !== "boolean") ||
    (p.repeat && p.backlog) ||
    (p.warmupWeeks !== undefined &&
      (!Number.isInteger(p.warmupWeeks) ||
        Number(p.warmupWeeks) < 0 ||
        Number(p.warmupWeeks) >= Number(p.weeks) ||
        (p.warmupWeeks && !p.backlog && !p.repeat))) ||
    (p.continuous !== undefined &&
      (typeof p.continuous !== "boolean" || !p.repeat)) ||
    (p.poolCheck !== undefined &&
      (typeof p.poolCheck !== "string" ||
        !p.poolCheck ||
        !p.backlog ||
        p.weeks === 1)) ||
    Object.keys(p).some(
      (k) =>
        ![
          "weeks",
          "backlog",
          "repeat",
          ...(extended ? ["continuous", "warmupWeeks", "poolCheck"] : []),
        ].includes(k),
    )
  )
    throw Error("Check the saved experiment period.");
  if (
    !object(f) ||
    !exact(f, Object.keys(initialForm(1))) ||
    !exact(f.monitor, Object.keys(initialForm(1).monitor), [
      "mode",
      "automatic",
      "inputPrecision",
    ]) ||
    !exact(f.inputs, Object.keys(initialForm(1).inputs)) ||
    !Array.isArray(f.extra) ||
    !f.extra.every((a) => exact(a, ["lever", "unit", "values"])) ||
    !Array.isArray(f.goals) ||
    !f.goals.every((g) => exact(g, ["metric", "target", "required"])) ||
    !object(f.choices)
  )
    throw Error("Check the saved experiment settings.");
  const read = (raw: unknown) => {
    if (
      !object(raw) ||
      raw.engine !== doc.engine ||
      raw.recorded !== undefined ||
      raw.comparison !== undefined
    )
      throw Error("Use an input snapshot without recorded results.");
    return parseStudy(JSON.stringify(raw));
  };
  const input = { baseline: read(doc.baseline), variant: read(doc.variant) };
  if (typeof p.poolCheck === "string") poolRule(input.baseline, p.poolCheck);
  const form = f as MonteForm;
  if (doc.engine < 14 && Object.keys(form.choices).some(isWorkforceKey))
    throw Error("Workforce overrides require a newer experiment file.");
  const rows = experimentRows(input);
  if (
    doc.engine < 11 &&
    rows.some(
      (row) => row.field === "cycle" && Object.hasOwn(form.choices, row.id),
    )
  )
    throw Error("Mixing cycle overrides require a newer experiment file.");
  checkExperiment(form, rows);
  return {
    input,
    period: {
      weeks: Number(p.weeks),
      backlog: p.backlog,
      ...(typeof p.repeat === "boolean" && { repeat: p.repeat }),
      ...(typeof p.continuous === "boolean" && { continuous: p.continuous }),
      ...(typeof p.warmupWeeks === "number" && { warmupWeeks: p.warmupWeeks }),
      ...(typeof p.poolCheck === "string" && { poolCheck: p.poolCheck }),
    },
    form,
  };
}
