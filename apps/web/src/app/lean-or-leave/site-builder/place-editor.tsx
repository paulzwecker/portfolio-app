import {
  ArrowUpRight,
  Boxes,
  MapPin,
  PackageCheck,
  TriangleAlert,
} from "lucide-react";
import { Field, Group } from "./fields";
import { mass } from "./batch-routes";
import {
  isMachine,
  names,
  type Asset,
  type Material,
  type Site,
  type Place,
} from "./model";
import { packBatch, qty } from "./packaging";
import {
  acceptsMaterial,
  batchContainers,
  capacityCheck,
  defaultPlace,
} from "./places";

type LocationProps = { site: Site; asset: Asset; onFind: (a: Asset) => void };
const slots = (n: number) => n + (n === 1 ? " Platz" : " Plätze");

// Checking a pickup only needs the first leg of the product's material flow.
function packedBatches(
  site: Site,
  mixer: Asset,
  outboundId: string,
  material: Material,
) {
  return (mixer.recipes ?? []).flatMap((recipe) => {
    if (!recipe.packaging) return [];
    const product = site.products.find((p) => p.id === recipe.productId);
    if (
      !product?.steps.some(
        (s) => s.id === recipe.stepId && s.machines.includes(mixer.id),
      ) ||
      !product.flows?.some(
        (f) =>
          f.kind === "material" &&
          f.materialId === material.id &&
          "assetId" in f.from &&
          f.from.assetId === mixer.id &&
          "assetId" in f.to &&
          f.to.assetId === outboundId,
      )
    )
      return [];
    const kg = mass(recipe.inputs, mixer.capacity);
    if (!kg || kg > mixer.capacity) return [];
    const packed = packBatch(kg, material.quantity, recipe.packaging);
    if (packed.slots > 1_000_000) return [];
    return [{ product, recipe, kg, packed }];
  });
}

export function LinkedPlaces({ site, asset, onFind }: LocationProps) {
  const links = site.assets.filter((a) => a.place?.machineId === asset.id);
  return (
    <Group icon={Boxes} label="Materialplätze" count={links.length}>
      {!links.length && (
        <p>
          Füge einen Materialplatz auf der Karte hinzu und ordne ihn dieser
          Anlage zu.
        </p>
      )}
      {links.map((a) => (
        <button
          type="button"
          className="sbi-place-link"
          key={a.id}
          onClick={() => onFind(a)}
        >
          <span>
            {a.name} · {names[a.kind]}
            <small>
              {a.place?.materialIds?.length
                ? a.place.materialIds.length + " Materialien"
                : a.place?.material || "Material offen"}{" "}
              · {a.place?.occupied} / {a.capacity} belegt
            </small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ))}
    </Group>
  );
}

export function PlaceEditor({
  asset: a,
  site,
  onChange,
  onFind,
}: LocationProps & { onChange: (patch: Partial<Asset>) => void }) {
  const p = a.place ?? defaultPlace(a.kind);
  const set = (patch: Partial<Place>) =>
    onChange({ place: { ...p, ...patch } });
  const m = site.materials?.find((m) => m.id === p.materialId);
  const machine = site.assets.find((x) => x.id === p.machineId);
  const { free, missing, remaining, replenish } = capacityCheck(a.capacity, p);
  const minimum = Math.max(1, p.occupied, (p.reorderAt ?? -1) + 1);
  const mixerPickup =
    a.kind === "outbound" &&
    machine?.kind === "mixer" &&
    m?.unit.trim().toLowerCase() === "kg";
  const batch = mixerPickup
    ? batchContainers(machine.capacity, m.quantity)
    : undefined;
  const allowed = (site.materials ?? []).filter((x) =>
    acceptsMaterial(p, x.id),
  );
  const options = mixerPickup
    ? allowed.flatMap((x) => packedBatches(site, machine, a.id, x))
    : [];
  return (
    <>
      <Group icon={Boxes} label="Materialplatz" expanded>
        <label className="sbi-field">
          Zugeordnete Anlage
          <select
            value={p.machineId ?? ""}
            onChange={(e) => set({ machineId: e.target.value || undefined })}
          >
            <option value="">Ohne Zuordnung</option>
            {site.assets.filter(isMachine).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {names[x.kind]}
              </option>
            ))}
          </select>
        </label>
        <label className="sbi-field">
          Material am Platz
          <select
            value={p.materialId ?? ""}
            onChange={(e) => {
              const next = site.materials?.find((m) => m.id === e.target.value);
              const ids =
                next && p.materialIds
                  ? [
                      next.id,
                      ...p.materialIds.filter(
                        (id) => id !== next.id && id !== p.materialId,
                      ),
                    ]
                  : undefined;
              set({
                materialId: next?.id,
                material: next?.name ?? "",
                materialIds: ids,
              });
            }}
          >
            <option value="">Offen oder Freitext</option>
            {site.materials?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {m ? (
          <p>
            {options.length > 0 && "Materialstandard · "}
            {m.container} · {m.quantity.toLocaleString("de-DE")} {m.unit} je
            Gebinde
          </p>
        ) : (
          <>
            <label className="sbi-field">
              Material als Freitext
              <span className="sbi-control">
                <input
                  key={p.material}
                  defaultValue={p.material}
                  maxLength={70}
                  placeholder="Material eingeben"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const material = e.target.value.trim();
                    if (material !== p.material) set({ material });
                  }}
                />
              </span>
            </label>
            <p>
              Für Gebindedaten ein Material im Bereich „Materialien“ anlegen und
              hier auswählen.
            </p>
          </>
        )}
        {m && a.kind !== "kanban" && (
          <details className="sbi-allowed">
            <summary>Weitere Materialien · {allowed.length - 1}</summary>
            <p>Alle Freigaben teilen sich die Kapazität dieses Platzes.</p>
            {site.materials
              ?.filter((x) => x.id !== m.id)
              .map((x) => (
                <label key={x.id}>
                  <input
                    type="checkbox"
                    checked={acceptsMaterial(p, x.id)}
                    onChange={(event) => {
                      const ids = p.materialIds ?? [m.id];
                      set({
                        materialIds: event.target.checked
                          ? [...ids, x.id]
                          : ids.filter((id) => id !== x.id),
                      });
                    }}
                  />{" "}
                  {x.name}
                </label>
              ))}
          </details>
        )}
        <div className="sbi-pair">
          <Field
            label="Kapazität"
            min={minimum}
            max={1_000_000}
            integer
            value={a.capacity}
            save={(capacity) => onChange({ capacity })}
          />
          <Field
            label="Belegt"
            min={0}
            max={a.capacity}
            integer
            value={p.occupied}
            save={(occupied) => set({ occupied })}
          />
        </div>
        {p.reorderAt !== undefined && (
          <>
            <Field
              label="Meldebestand"
              unit="Gebinde"
              min={0}
              max={a.capacity - 1}
              integer
              value={p.reorderAt}
              save={(reorderAt) => set({ reorderAt })}
            />
            <p>
              {replenish
                ? "Meldebestand erreicht · Nachschub nötig."
                : "Bestand über der Meldeschwelle."}{" "}
              Keine automatische Bestellung.
            </p>
          </>
        )}
      </Group>
      <Group icon={PackageCheck} label="Kapazität prüfen" expanded>
        <Field
          label="Nächster Zugang"
          unit={mixerPickup ? "Plätze" : "Gebinde"}
          min={0}
          max={1_000_000}
          integer
          value={p.incoming}
          save={(incoming) => set({ incoming })}
        />
        {batch !== undefined && batch <= 1_000_000 && (
          <button
            type="button"
            className="sbi-add"
            onClick={() => set({ incoming: batch })}
          >
            Ganzen Batch ansetzen · {batch} Gebinde
          </button>
        )}
        {options.map(({ product, recipe, kg, packed }) => (
          <button
            type="button"
            className="sbi-place-link"
            key={JSON.stringify([product.id, recipe.stepId])}
            onClick={() => set({ incoming: packed.slots })}
          >
            <span>
              Rezept ansetzen · {slots(packed.slots)}
              <small>
                {product.name} · {recipe.name}
              </small>
              <small>
                {qty(kg)} kg · {packed.summary}
              </small>
            </span>
          </button>
        ))}
        <div className="sbi-balance" role="status" data-short={missing > 0}>
          <strong>
            {missing ? <TriangleAlert size={16} /> : <PackageCheck size={16} />}
            {missing
              ? slots(missing) + (missing === 1 ? " fehlt" : " fehlen")
              : p.incoming
                ? "Zugang passt"
                : slots(free) + " frei"}
          </strong>
          <div>
            <i style={{ width: (p.occupied / a.capacity) * 100 + "%" }} />
            <i
              style={{
                width: (Math.min(free, p.incoming) / a.capacity) * 100 + "%",
              }}
            />
          </div>
          {p.occupied} belegt · {free} frei · {p.incoming} geplant
          {!!p.incoming && !missing && (
            <span>Danach {slots(remaining)} frei</span>
          )}
        </div>
        <p>
          {options.length > 0
            ? "Je Platz zählt beim Standard ein Gebinde, beim Rezept eine Palette oder Kiste."
            : "Ein Gebinde belegt einen Platz."}{" "}
          Der Test ändert den Bestand nicht.
        </p>
        {machine && (
          <button
            type="button"
            className="sbi-add"
            onClick={() => onFind(machine)}
          >
            <MapPin size={15} />
            {machine.name} auf der Karte
          </button>
        )}
      </Group>
    </>
  );
}
