import { useId, useState, type ComponentProps } from "react";
import { Info, Pencil, Plus } from "lucide-react";
import { containersPerSlot } from "./material-policy";
import {
  carrierDimensions,
  carrierName,
  temperatureRange,
} from "./material-storage";
import { qty } from "./packaging";
import { batchContainers } from "./places";
import { blankMaterial } from "./materials";
import { MaterialDialog } from "./materials-editor";
import type { Material, Site, Step } from "./model";
import { Materials } from "./process";

export function RecipeMaterial({
  site,
  output,
  choose,
  staged,
}: {
  staged?: boolean;
  site: Site;
  output?: string;
  choose: (material: Material) => void;
}) {
  const [draft, setDraft] = useState<Material>();
  const isOutput = output !== undefined;
  return (
    <div className="sbr-material">
      <label className="sbi-field">
        {isOutput ? "Output material" : "Add from materials"}
        <select
          disabled={!site.materials?.length}
          value={output ?? ""}
          onChange={(e) => {
            const material = site.materials?.find(
              (m) => m.id === e.target.value,
            );
            if (material) choose(material);
          }}
        >
          <option value="" disabled>
            {!site.materials?.length
              ? "No materials yet"
              : isOutput
                ? "Choose an output"
                : "Choose an input"}
          </option>
          {site.materials?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.unit}
            </option>
          ))}
        </select>
      </label>
      <button
        className="sbma-map"
        type="button"
        onClick={() =>
          setDraft({
            ...blankMaterial(),
            materialType: isOutput ? "wip" : "raw",
          })
        }
      >
        <Plus size={15} />
        {isOutput ? "New output" : "New material"}
      </button>
      {draft && (
        <MaterialDialog
          site={site}
          initial={draft}
          saveLabel={staged ? "Add to recipe" : undefined}
          cancel={() => setDraft(undefined)}
          save={(material) => {
            choose(material);
            setDraft(undefined);
          }}
        />
      )}
    </div>
  );
}

// Use the same full carrier for both ingredients and the finished output.
// Recipe inputs may use a different unit. Do not assume a conversion.
export function MaterialLoad({
  material: m,
  amount,
  unit,
  edit,
}: {
  material: Material;
  amount?: number;
  unit: string;
  edit?: () => void;
}) {
  const count = containersPerSlot(m);
  const same = unit.trim().toLowerCase() === m.unit.trim().toLowerCase();
  const containers =
    amount && same ? batchContainers(amount, m.quantity) : undefined;
  const conditions = [temperatureRange(m) || m.storage, ...m.hazards]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="sbr-load">
      <div>
        <strong>{m.name}</strong>
        <span>
          {qty(m.quantity)} {m.unit} per {m.container} · {qty(count)} per{" "}
          {m.carrier ? "carrier" : "slot"}
        </span>
        {m.carrier && (
          <span>
            {carrierName(m)} · {carrierDimensions(m)} · {qty(m.carrier.grossKg)}{" "}
            kg gross
          </span>
        )}
        {conditions && <span>{conditions}</span>}
        {!same ? (
          <span>Use {m.unit} to calculate the number of containers.</span>
        ) : (
          amount !== undefined &&
          containers &&
          Number.isSafeInteger(containers) && (
            <b>
              {qty(amount)} {unit} · {qty(containers)} × {m.container}
              {m.carrier && (
                <>
                  {" "}
                  · {qty(batchContainers(containers, count))}{" "}
                  {containers <= count ? "carrier" : "carriers"}
                </>
              )}
            </b>
          )
        )}
      </div>
      {edit && (
        <button type="button" onClick={edit} className="sbma-map">
          <Pencil size={14} /> Edit material
        </button>
      )}
    </div>
  );
}

export function RecipeInputs({
  step,
  projected = step.inputs,
  materials,
  editMaterial,
  extra,
  ...props
}: Omit<ComponentProps<typeof Materials>, "inspect"> & {
  projected?: Step["inputs"];
  editMaterial?: (material: Material) => void;
}) {
  const [detail, inspect] = useState<string>();
  const rowId = useId();
  const id = (index: number) =>
    rowId + index + "-" + projected[index].materialId;
  return (
    <Materials
      {...props}
      step={step}
      materials={materials}
      inspect={(index) => {
        const item = projected[index];
        if (!item.materialId) return null;
        const key = id(index);
        return (
          <button
            className="sbb-inspect"
            type="button"
            aria-label={"About " + item.name}
            title={"About " + item.name}
            aria-controls={detail === key ? key : undefined}
            aria-expanded={detail === key}
            onClick={() => inspect(detail === key ? undefined : key)}
          >
            <Info size={15} />
          </button>
        );
      }}
      extra={(index) => {
        const item = projected[index];
        const key = id(index);
        const m =
          detail === key && materials?.find((m) => m.id === item.materialId);
        return (
          <>
            {extra?.(index)}
            {m && (
              <div className="sbb-detail" id={key}>
                <MaterialLoad
                  material={m}
                  amount={item.amount}
                  unit={item.unit}
                  edit={editMaterial && (() => editMaterial(m))}
                />
              </div>
            )}
          </>
        );
      }}
    />
  );
}
