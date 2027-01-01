import { Field } from "./fields";
import type { FillingPlan } from "./resin-filling";
import { mixingProgram, mixDescription } from "./mixing-sequence";
import { isRoutineCleaning, type Step } from "./model";
import { qty } from "./packaging";
import "./mixing-editor.css";

type Phase = Step["phases"][number];
type Procedure = Pick<Step, "inputs" | "phases">;

// Read-only overviews include the conditional work without adding permanent
// phases to the recipe or duplicating the calendar's rounding rules.
export function procedureRows(
  recipe: Procedure,
  filling?: FillingPlan,
): Step["phases"] {
  if (filling)
    return [
      ...procedureRows(filling.mix),
      filling.fillPhase,
      ...filling.cleaning,
    ];
  return (
    mixingProgram(recipe)?.map(({ phase, mix }) =>
      mix ? { ...phase, name: mixDescription(recipe, mix) } : phase,
    ) ?? recipe.phases
  );
}

export function procedureMinutes(recipe: Procedure, filling?: FillingPlan) {
  return procedureRows(recipe, filling).reduce((sum, p) => sum + p.minutes, 0);
}

export function materialActions(step: Step, index = step.phases.length) {
  if (step.kind !== "mixer") return [];
  const charged = new Set<string>();
  const earlier = new Set<string>();
  const checked = new Set<string>();
  step.phases.forEach((phase, i) => {
    if (i === index) return;
    if (phase.charge) {
      charged.add(phase.charge);
      if (i < index) earlier.add(phase.charge);
    }
    if (phase.check) checked.add(phase.check.materialId);
  });
  return step.inputs.flatMap((item) => {
    const id = item.materialId;
    if (!id || step.inputs.filter((row) => row.materialId === id).length !== 1)
      return [];
    const charge = !charged.has(id);
    if (!charge && (!earlier.has(id) || checked.has(id))) return [];
    const action = charge ? "Charge" : "Check";
    return [
      {
        key: action + "-" + id,
        name: (action + " " + item.name).slice(0, 70),
        label:
          action +
          " · " +
          item.name +
          " · " +
          qty(item.amount) +
          " " +
          item.unit,
        item,
        binding: charge
          ? { charge: id }
          : { check: { materialId: id, shortfall: 0, topUpMinutes: 5 } },
      },
    ];
  });
}

export function MaterialAction({
  step,
  index,
  save,
}: {
  step: Step;
  index: number;
  save: (phase: Phase) => void;
}) {
  const phase = step.phases[index];
  if (isRoutineCleaning(phase)) return null;
  const { charge, check } = phase;
  const actions = materialActions(step, index);
  const current = actions.find(
    (option) => option.item.materialId === (charge ?? check?.materialId),
  );
  if (!actions.length) return null;
  const item = current?.item;
  const extra =
    check && check.shortfall > 0
      ? mixingProgram(step)?.reduce((total, { mix, minutes }) => {
          if (mix?.materialId !== check.materialId) return total;
          return mix.kind === "topUp" || mix.kind === "recheck"
            ? total + minutes
            : total;
        }, 0)
      : 0;
  return (
    <div className="sbr-mixing" data-linked={!!current}>
      <label>
        Material action
        <select
          aria-label={"Material action for " + phase.name + " · " + (index + 1)}
          value={current?.key ?? ""}
          onChange={(event) => {
            const action = actions.find((a) => a.key === event.target.value);
            const next = { ...phase };
            delete next.charge;
            delete next.check;
            if (action) {
              if (current?.name === phase.name) next.name = action.name;
              if (next.attendance !== "continuous") next.attendance = "manual";
              if (next.people === 0) delete next.people;
              Object.assign(next, action.binding);
            }
            save(next);
          }}
        >
          <option value="">No material action</option>
          {actions.map((action) => (
            <option key={action.key} value={action.key}>
              {action.label}
            </option>
          ))}
        </select>
      </label>
      {check && item && (
        <>
          <div className="sbr-check">
            <Field
              label={"Shortfall · " + item.name}
              min={0}
              max={item.amount}
              unit={item.unit}
              value={check.shortfall}
              save={(shortfall) =>
                save({ ...phase, check: { ...check, shortfall } })
              }
            />
            <Field
              label={"Top-up time · " + item.name}
              min={1}
              max={10080}
              integer
              unit="min"
              value={check.topUpMinutes}
              save={(topUpMinutes) =>
                save({ ...phase, check: { ...check, topUpMinutes } })
              }
            />
          </div>
          <small aria-live="polite">
            {check.shortfall > 0
              ? "First charge " +
                qty(item.amount - check.shortfall) +
                " " +
                item.unit +
                " · Top up " +
                qty(check.shortfall) +
                " " +
                item.unit +
                " from the weighed amount and check again (+" +
                qty(extra ?? 0) +
                " min)."
              : "The first check passes. Enter a shortfall to test a top-up and a second check."}
          </small>
        </>
      )}
    </div>
  );
}
