import type { Recipe } from "./model";
import type { WeekEvent } from "./week-model";

type Mix = NonNullable<WeekEvent["mix"]>;
type Segment = {
  phase: Recipe["phases"][number];
  minutes: number;
  mix?: Mix;
};

// A clock minute is the smallest schedulable interval. A shorter cycle may
// compress the recipe but must never erase a charge or an inspection.
export function mixingProgram(
  recipe: Pick<Recipe, "inputs" | "phases">,
  duration?: number,
): Segment[] | undefined {
  const { phases } = recipe;
  if (!phases.some((p) => p.charge)) return;
  const total = phases.reduce((sum, p) => sum + p.minutes, 0);
  const cycle = Math.max(phases.length, Math.ceil(duration ?? total));
  const result: Segment[] = [];
  let elapsed = 0;
  let nominal = 0;
  for (const [index, original] of phases.entries()) {
    nominal += original.minutes;
    const end = Math.min(
      cycle - (phases.length - index - 1),
      Math.max(elapsed + 1, Math.round((nominal / total) * cycle)),
    );
    const minutes = end - elapsed;
    elapsed = end;
    const phase = { ...original, minutes };
    const materialId = phase.charge ?? phase.check?.materialId;
    if (!materialId) {
      result.push({ phase, minutes });
      continue;
    }
    const input = recipe.inputs.find((i) => i.materialId === materialId);
    if (!input) return; // A draft may still need a matching BOM row.
    const shortfall =
      phases.find((p) => p.check?.materialId === materialId)?.check
        ?.shortfall ?? 0;
    const base = { materialId, unit: input.unit, phase: phase.name };
    if (!phase.check) {
      result.push({
        phase,
        minutes,
        mix: { ...base, kind: "charge", amount: input.amount - shortfall },
      });
      continue;
    }
    result.push({
      phase,
      minutes,
      mix: { ...base, kind: "check", amount: shortfall },
    });
    if (shortfall > 0) {
      const extra = Math.max(1, Math.ceil(phase.check.topUpMinutes));
      result.push(
        {
          phase: {
            name: "Top up",
            minutes: extra,
            attendance: "manual",
            people: phase.people,
          },
          minutes: extra,
          mix: { ...base, kind: "topUp", amount: shortfall },
        },
        {
          phase: { ...phase, name: "Recheck" },
          minutes,
          mix: { ...base, kind: "recheck", amount: 0 },
        },
      );
    }
  }
  return result;
}

export function mixDescription(recipe: Pick<Recipe, "inputs">, mix: Mix) {
  const material =
    recipe.inputs.find((i) => i.materialId === mix.materialId)?.name ??
    mix.materialId;
  const quantity = Number(mix.amount.toPrecision(14)) + " " + mix.unit;
  const action = {
    charge: "Charge",
    check: "Check",
    topUp: "Top up",
    recheck: "Recheck",
  }[mix.kind];
  const outcome =
    mix.kind === "check" || mix.kind === "recheck"
      ? mix.amount
        ? quantity + " short"
        : "Passed"
      : quantity;
  return action + " · " + material + " · " + outcome;
}
