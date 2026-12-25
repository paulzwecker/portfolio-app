import { useState } from "react";
import { Plus } from "lucide-react";
import { blankMaterial } from "./materials";
import { MaterialDialog } from "./materials-editor";
import type { Material, Site } from "./model";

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
          value={output ?? ""}
          onChange={(e) => {
            const material = site.materials?.find(
              (m) => m.id === e.target.value,
            );
            if (material) choose(material);
          }}
        >
          <option value="" disabled>
            {isOutput ? "Choose an output" : "Choose an input"}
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
