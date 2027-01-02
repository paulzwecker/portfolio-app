import { Field } from "./fields";
import { containersPerSlot } from "./material-policy";
import type { Material, Recipe } from "./model";
import { packBatch, qty } from "./packaging";
import { MaterialLoad } from "./recipe-material";
import {
  fillingIssue,
  fillingPack,
  isFillingPhase,
  type FillingPlan,
} from "./resin-filling";
import "./filling-editor.css";

type Props = {
  kg?: number;
  material?: Material;
  recipe: Recipe;
  plan?: FillingPlan;
  edit?: (material: Material) => void;
  save: (recipe: Recipe) => void;
};

export function FillingEditor({
  kg,
  material,
  recipe,
  plan,
  edit,
  save,
}: Props) {
  const { filling, packaging } = recipe;
  const phase = recipe.phases.find(isFillingPhase);
  const disable = () => {
    const next = { ...recipe };
    delete next.filling;
    save(next);
  };
  if (!material)
    return (
      <>
        <p>Choose an output material to edit the filling settings.</p>
        {filling && (
          <button className="sbma-map" type="button" onClick={disable}>
            Disable timed filling
          </button>
        )}
      </>
    );

  const source = fillingPack(material, filling?.container);
  const pack = source ?? material;
  const perSlot = containersPerSlot(pack);
  const differs =
    packaging &&
    (packaging.kind === "drums"
      ? packaging.kgPerDrum !== material.quantity ||
        packaging.drumsPerPallet !== perSlot
      : packaging.kgPerBox !== material.quantity || perSlot !== 1);
  const settings = { ...recipe };
  delete settings.packaging;
  const containers = kg && packBatch(kg, pack.quantity).containers;
  // Offer a starting value derived from the old full-batch time. The
  // operator sees the proposed rate before enabling per-container timing.
  const proposal = filling ?? {
    minutesPerContainer:
      phase && containers
        ? Math.max(1, Math.min(10080, Math.round(phase.minutes / containers)))
        : 1,
    minutesPerSlot: 0,
  };
  const enabled = { ...settings, filling: proposal };
  const issue = fillingIssue(enabled, material, kg);
  const packs = [material, ...(material.packVariants ?? [])];
  return (
    <>
      {filling && (
        <label className="sbi-field">
          Filling pack
          <select
            aria-label="Filling pack"
            value={filling.container ?? ""}
            onChange={(e) => {
              const next = { ...filling };
              if (e.target.value) next.container = e.target.value;
              else delete next.container;
              save({ ...settings, filling: next });
            }}
          >
            <option value="">Material default · {material.container}</option>
            {!source && (
              <option value={filling.container} disabled>
                Unavailable · {filling.container}
              </option>
            )}
            {packs.map((p, i) => {
              const name = p.container.trim();
              const unique = fillingPack(material, name);
              return (
                <option key={i} value={name} disabled={!unique}>
                  {name} · {qty(p.quantity)} kg ·{" "}
                  {unique
                    ? containersPerSlot(unique) + " per slot"
                    : "Choose a unique name"}
                </option>
              );
            })}
          </select>
        </label>
      )}
      {!source && (
        <p role="alert">
          This pack is unavailable. The material default is shown below. Choose
          a valid pack before running the recipe.
        </p>
      )}
      <MaterialLoad
        material={pack}
        unit="kg"
        amount={kg}
        edit={edit && (() => edit(material))}
      />
      {differs && packaging && (
        <div className="sbi-card">
          <strong>Saved recipe override</strong>
          <p>
            {kg && packBatch(kg, material.quantity, packaging).detail} This
            recipe uses its original filling settings until you change the
            material packaging or switch to the material settings.
          </p>
          <button
            type="button"
            className="sbma-map"
            onClick={() => save(settings)}
          >
            Use material settings
          </button>
        </div>
      )}
      {!differs && (
        <>
          {filling ? (
            <div className="sbr-heading">
              <Field
                label="Minutes per container"
                unit="min"
                min={1}
                max={10080}
                integer
                value={filling.minutesPerContainer}
                save={(minutesPerContainer) =>
                  save({
                    ...settings,
                    filling: { ...filling, minutesPerContainer },
                  })
                }
              />
              <Field
                label="Minutes per slot"
                unit="min"
                min={0}
                max={10080}
                integer
                value={filling.minutesPerSlot}
                save={(minutesPerSlot) =>
                  save({ ...settings, filling: { ...filling, minutesPerSlot } })
                }
              />
            </div>
          ) : (
            !issue && (
              <p>
                {phase
                  ? "Replace the " + qty(phase.minutes) + " min fixed phase"
                  : "Add filling after mixing"}{" "}
                with {proposal.minutesPerContainer} min per container. Set the
                pack and the time to prepare each slot after enabling.
              </p>
            )
          )}
          {issue && source && (
            <p role={filling ? "alert" : undefined}>{issue}</p>
          )}
          {!filling &&
            issue &&
            material.packVariants?.map((variant, i) => {
              const container = variant.container.trim();
              const alternative = {
                ...settings,
                filling: { ...proposal, container },
              };
              if (fillingIssue(alternative, material, kg)) return null;
              return (
                <button
                  className="sbma-map"
                  type="button"
                  key={i}
                  onClick={() => save(alternative)}
                >
                  Enable {container} · {qty(variant.quantity)} kg ·{" "}
                  {qty(proposal.minutesPerContainer)} min per container
                </button>
              );
            })}
          {plan && filling && <FillingResult plan={plan} filling={filling} />}
          <button
            type="button"
            className="sbma-map"
            disabled={!filling && !!issue}
            onClick={filling ? disable : () => save(enabled)}
          >
            {filling ? "Disable timed filling" : "Enable timed filling"}
          </button>
          {filling && phase && (
            <small>
              Disabling restores the fixed {qty(phase.minutes)} min phase.
            </small>
          )}
        </>
      )}
    </>
  );
}

function FillingResult({
  plan,
  filling,
}: {
  plan: FillingPlan;
  filling: NonNullable<Recipe["filling"]>;
}) {
  const { minutes, containers, slots, lastKg, lastSlotKg, cleanMinutes } = plan;
  return (
    <section
      aria-label="Filling result"
      className="sbr-fill-result"
      aria-live="polite"
    >
      <strong>{qty(minutes)} min filling</strong>
      <p>
        {qty(containers)} {containers === 1 ? "container" : "containers"} ×{" "}
        {filling.minutesPerContainer} min + {slots}{" "}
        {slots === 1 ? "slot" : "slots"} × {filling.minutesPerSlot} min
      </p>
      <div>
        <span>
          Last container <b>{qty(lastKg)} kg</b>
        </span>
        <span>
          Last slot <b>{qty(lastSlotKg)} kg</b>
        </span>
      </div>
      <p>
        A partial container takes the full filling time. A full pickup area
        stops filling until a slot opens.
      </p>
      <p>
        {cleanMinutes
          ? "After the last pickup, cleaning takes " +
            qty(cleanMinutes) +
            " min before the next batch."
          : "The last pickup frees the mixer. Add Cleaning in Procedure if needed."}
      </p>
    </section>
  );
}
