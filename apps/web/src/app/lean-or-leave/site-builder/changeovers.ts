import type { Changeover } from "./model";

function validSystem(value: unknown): value is string {
  return (
    typeof value === "string" && value.trim() !== "" && value === value.trim()
  );
}

function minutes(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

// A resin transition is directed. A same-system change may still require cleaning.
export function validChangeovers(value: unknown): value is Changeover[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const rule of value) {
    if (
      !validSystem(rule?.from) ||
      !validSystem(rule.to) ||
      !Number.isInteger(rule.people) ||
      rule.people < 1 ||
      rule.people > 30 ||
      !minutes(rule.setup) ||
      !minutes(rule.cleaning) ||
      !Number.isFinite(rule.setup + rule.cleaning)
    )
      return false;
    const key = JSON.stringify([rule.from, rule.to, rule.people]);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export function changeoverRows(rules: Changeover[], people: number) {
  const rows = new Map<
    string,
    Pick<Changeover, "from" | "to"> & { rule?: Changeover }
  >();
  for (const rule of rules) {
    const { from, to } = rule;
    const pair = JSON.stringify([from, to]);
    if (!rows.has(pair) || rule.people === people) {
      rows.set(pair, {
        from,
        to,
        rule: rule.people === people ? rule : undefined,
      });
    }
  }
  return [...rows.values()];
}
