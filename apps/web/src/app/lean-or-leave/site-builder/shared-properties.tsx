"use client";
import { hasStockDestination, returnDestinations } from "./cargo-options";
import { DemandInput, demandMaterials } from "./cargo-stock-fields";
import { ModuleRepeatField } from "./repeat-fields";
import { cargoDestinations, deliveryPoints } from "./cargo-stock";
import { CargoEditor } from "./cargo-editor";
import { AlternativeResources } from "./alternative-resources";
import { reservationOptions } from "./reservation-fields";
import { reservationIssues } from "./process-reservations";
import { InterfacePorts, ModuleFields } from "./module-fields";
import { fieldLabel, parameterFields } from "./module-interface";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link2, Pencil, Unlink, X } from "lucide-react";
import type { Site } from "./model";
import type {
  Binding,
  ModuleField,
  ProcessComponent,
  ProcessGraph,
  ProcessGroup,
} from "./process-v7";
import {
  bindStep,
  detach,
  matchCopy,
  updateShared,
  usesOf,
} from "./shared-process";
import { weekRoutes } from "./week-routes";
import { workflowProduct } from "./werk-process";
import { Choice } from "./v7-editor-fields";
import "./shared-properties.css";

type Common = {
  site: Site;
  model: ProcessGraph;
  root: ProcessGroup;
  save: (model: ProcessGraph | string) => void;
};

export function ShareGroup({
  site,
  model,
  root,
  save,
  share,
}: Common & { share: () => void }) {
  const matches = (site.processComponents ?? []).flatMap((def) => {
    const linked = matchCopy(model, root, def);
    return linked ? [{ def, linked }] : [];
  });
  return (
    <div className="sc-box">
      <strong>Reuse this group</strong>
      <p>
        Share the steps across products. Choose local parameters and named
        connections in the shared editor.
      </p>
      {matches.map(({ def, linked }) => (
        <button
          type="button"
          className="ve-button"
          key={def.id}
          onClick={() => save(linked)}
        >
          <Link2 /> Link to {def.name}
        </button>
      ))}
      <button type="button" className="ve-button" onClick={share}>
        <Link2 /> Make shared
      </button>
    </div>
  );
}

// A product can use the same definition several times, and a route-based
// variant can have an implicit product. Count actual models, not their labels.
function useAffectedModels(site: Site, componentId: string) {
  return useMemo(() => {
    const uses = usesOf(site, componentId);
    const models = [...new Set(uses.map(({ workflow }) => workflow))];
    const routes = models.some((w) => w.routeId && !w.productId)
      ? weekRoutes(site).routes
      : [];
    const names = models.map((w) => {
      const owner = workflowProduct(w, routes);
      const product = site.products.find((p) => p.id === owner);
      return product && product.name !== w.name
        ? product.name + " · " + w.name
        : w.name;
    });
    return { count: uses.length, names };
  }, [site, componentId]);
}

export function LinkedSettings({
  site,
  model,
  root,
  def,
  save,
  edit,
  openStep,
}: Common & {
  def: ProcessComponent;
  edit: () => void;
  openStep?: (id: string) => void;
}) {
  const shared = root.shared!;
  const places = [
    ...(model.resources ?? []),
    ...site.assets.filter((a) => a.kind !== "wall" && a.kind !== "road"),
  ];
  const materials = site.materials ?? [];
  const reservations = reservationOptions(site, model);
  const { count, names } = useAffectedModels(site, def.id);
  const inputs = def.graph.blocks.filter((b) => parameterFields(def, b).length);
  return (
    <div className="sc-box">
      <strong>
        <Link2 /> {def.name}
      </strong>
      <p className="sc-affected">
        <b>{count === 1 ? "1 linked use" : count + " linked uses"}</b>
        {" · "}Editing shared steps updates {names.join(", ")}.
      </p>
      <button type="button" className="ve-button ve-primary" onClick={edit}>
        <Pencil /> Edit shared process
      </button>
      <InterfacePorts
        site={site}
        save={save}
        def={def}
        model={model}
        root={root}
        openStep={openStep}
      />
      {!!inputs.length && (
        <div className="sc-params">
          <strong>This use only</strong>
          {inputs.map((b) => {
            const settings: Binding = shared.bindings?.find(
              (v) => v.key === b.id,
            ) ?? { key: b.id };
            const fields = parameterFields(def, b);
            const source = shared.members.find((m) => m.key === b.cargoSource);
            const member =
              b.cargoAction === "return" &&
              shared.members.find((m) => m.key === b.id);
            const projected =
              member && model.blocks.find((block) => block.id === member.id);
            const cargo =
              source &&
              model.blocks.find((step) => step.id === source.id)?.cargo;
            const selectedMaterial = materials.find(
              (m) => m.id === (settings.materialId ?? b.materialId),
            );
            const overrides = fields.filter((f) => settings[f] !== undefined);
            const preferred = settings.assetId ?? b.assetId;
            const alternatives = settings.alternatives ?? b.alternatives ?? [];
            function set(key: ModuleField, value?: Binding[ModuleField]) {
              const next = bindStep(model, root, def, {
                ...settings,
                [key]: value,
              });
              if (typeof next === "string") return save(next);
              if (key === "assetId" || key === "alternatives") {
                const prior = new Set(reservationIssues(site, model));
                const issue = reservationIssues(site, next).find(
                  (msg) => !prior.has(msg),
                );
                if (issue) return save(issue);
              }
              save(next);
            }
            return (
              <details
                key={b.id}
                open={inputs.length === 1 || !!overrides.length}
              >
                <summary>
                  {b.name} ·{" "}
                  {overrides.length
                    ? overrides.length + " local"
                    : "Shared defaults"}
                </summary>
                {b.holdUntil && (
                  <p>
                    Release after{" "}
                    {def.graph.blocks.find((item) => item.id === b.holdUntil)
                      ?.name ?? "missing step"}{" "}
                    · shared rule
                  </p>
                )}
                {b.repeatCount && !fields.includes("repeatCount") && (
                  <p>{b.repeatCount} cycles · Duration applies per cycle.</p>
                )}
                {b.carriersPerTrip && !fields.includes("carriersPerTrip") && (
                  <p>
                    Carriers per trip · {b.carriersPerTrip}. Duration applies
                    per trip.
                  </p>
                )}
                {b.cargoAction === "supply" &&
                  !fields.includes("demandQuantity") && (
                    <p>
                      Minimum quantity · {b.demandQuantity}{" "}
                      {selectedMaterial?.unit}.
                    </p>
                  )}
                {fields.map((field) => {
                  if (field === "demandQuantity")
                    return (
                      <div key={field}>
                        <DemandInput
                          unit={selectedMaterial?.unit}
                          value={settings.demandQuantity}
                          inherit={b.demandQuantity}
                          save={(value) => set(field, value)}
                        />
                        <p>
                          Whole carriers only. Leave blank for the shared
                          minimum.
                        </p>
                      </div>
                    );
                  if (field === "cargo")
                    return (
                      <div key={field}>
                        <CargoEditor
                          key={root.id}
                          site={site}
                          value={settings.cargo ?? b.cargo}
                          required={!!b.cargo}
                          onChange={(units) => set(field, units)}
                        />
                        {settings.cargo !== undefined && (
                          <button
                            className="ve-link"
                            type="button"
                            onClick={() => set(field)}
                          >
                            Use shared manifest
                          </button>
                        )}
                      </div>
                    );
                  if (field === "alternatives")
                    return (
                      <div className="sc-reservation" key={field}>
                        <AlternativeResources
                          options={reservations.filter(
                            (r) =>
                              !hasStockDestination(b.cargoAction) ||
                              r.id !== (settings.to ?? b.to),
                          )}
                          preferred={preferred}
                          value={alternatives}
                          save={(values) => set(field, values)}
                        />
                        {settings.alternatives === undefined && (
                          <small>
                            Shared alternatives · {alternatives.length}
                          </small>
                        )}
                        {(alternatives.length > 0 ||
                          settings.alternatives === undefined) && (
                          <button
                            className="ve-link"
                            type="button"
                            onClick={() => set(field, [])}
                          >
                            Preferred resource only
                          </button>
                        )}
                        {settings.alternatives !== undefined && (
                          <button
                            className="ve-link"
                            type="button"
                            onClick={() => set(field)}
                          >
                            Use shared alternatives
                          </button>
                        )}
                      </div>
                    );
                  if (field === "repeatCount" || field === "carriersPerTrip")
                    return (
                      <ModuleRepeatField
                        key={field}
                        field={field}
                        value={settings[field]}
                        block={b}
                        save={(v) => set(field, v)}
                      />
                    );
                  if (field === "minutes")
                    return (
                      <label key={field}>
                        {fieldLabel(field, b)}
                        <input
                          type="number"
                          key={settings.minutes ?? "default"}
                          min={
                            settings.cargo ||
                            b.cargo ||
                            b.cargoAction ||
                            (settings.repeatCount ?? b.repeatCount ?? 1) > 1
                              ? 1
                              : 0
                          }
                          step={1}
                          max={b.maxMinutes ?? 1_000_000}
                          defaultValue={settings.minutes ?? ""}
                          placeholder={"Default · " + (b.minutes ?? 0)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape")
                              e.currentTarget.value = String(
                                settings.minutes ?? "",
                              );
                            if (e.key === "Escape" || e.key === "Enter")
                              e.currentTarget.blur();
                          }}
                          onBlur={(e) => {
                            const el = e.currentTarget;
                            if (!el.validity.valid) {
                              el.reportValidity();
                              el.value = String(settings.minutes ?? "");
                              return;
                            }
                            const value =
                              el.value === "" ? undefined : el.valueAsNumber;
                            if (value !== settings.minutes) set(field, value);
                          }}
                        />
                      </label>
                    );
                  const exclude =
                    field === "from" ||
                    (field === "assetId" && hasStockDestination(b.cargoAction))
                      ? (settings.to ?? b.to)
                      : field === "to"
                        ? (settings.from ?? b.from)
                        : undefined;
                  const options =
                    field === "to" && b.cargoAction === "supply"
                      ? deliveryPoints(site, model, {
                          ...b,
                          materialId: selectedMaterial?.id,
                          assetId: preferred,
                          alternatives,
                        })
                      : field === "to" &&
                          (b.cargoAction === "store" ||
                            b.cargoAction === "return")
                        ? (projected
                            ? returnDestinations(site, model, projected)
                            : cargoDestinations(site, model, cargo ?? [])
                          ).filter(
                            (d) =>
                              d.id !== preferred &&
                              !alternatives.includes(d.id),
                          )
                        : field === "materialId"
                          ? b.cargoAction === "supply"
                            ? demandMaterials(site, model)
                            : b.cargoAction
                              ? materials.filter((m) =>
                                  cargo?.some((u) => u.materialId === m.id),
                                )
                              : materials
                          : field === "assetId" &&
                              (b.holdUntil ||
                                alternatives.length ||
                                fields.includes("alternatives"))
                            ? reservations.filter(
                                (r) =>
                                  !alternatives.includes(r.id) &&
                                  (!hasStockDestination(b.cargoAction) ||
                                    r.id !== (settings.to ?? b.to)),
                              )
                            : places.filter((a) => a.id !== exclude);
                  const fallback =
                    field === "materialId"
                      ? b.read
                        ? "From the running process"
                        : "Any load"
                      : field === "assetId"
                        ? "No resource"
                        : "Choose location";
                  return (
                    <Choice
                      key={field}
                      label={fieldLabel(field, b)}
                      options={options}
                      value={settings[field]}
                      save={(value) => set(field, value || undefined)}
                      empty={
                        "Default · " +
                        (options.find((o) => o.id === b[field])?.name ??
                          fallback)
                      }
                    />
                  );
                })}
                {!!overrides.length && (
                  <button
                    className="ve-link"
                    type="button"
                    onClick={() =>
                      save(bindStep(model, root, def, { key: b.id }))
                    }
                  >
                    Reset to shared defaults
                  </button>
                )}
              </details>
            );
          })}
        </div>
      )}
      <button
        className="ve-link"
        type="button"
        onClick={() => {
          if (
            window.confirm(
              "Keep the current steps and settings as an independent copy? This use will stop receiving updates.",
            )
          )
            save(detach(model, root));
        }}
      >
        <Unlink /> Detach this use
      </button>
    </div>
  );
}

type EditProps = {
  site: Site;
  def: ProcessComponent;
  close: () => void;
  save: (next: Site) => void;
  children: (
    graph: ProcessGraph,
    change: (graph: ProcessGraph) => void,
  ) => ReactNode;
};

export function SharedEditor({ site, def, close, save, children }: EditProps) {
  const [draft, setDraft] = useState(def);
  const [error, warn] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { names } = useAffectedModels(site, def.id);
  function apply() {
    const next = updateShared(site, { ...draft, name: draft.name.trim() });
    if (typeof next === "string") warn(next);
    else save(next);
  }
  return (
    <dialog
      className="sc-editor"
      aria-label="Edit shared process"
      ref={ref}
      onCancel={close}
    >
      <header>
        <label>
          <Link2 size={17} /> Shared process
          <input
            aria-label="Shared process name"
            maxLength={240}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <div>
          <button type="button" className="ve-button" onClick={close}>
            <X size={15} /> Cancel
          </button>
          <button
            type="button"
            className="ve-button ve-primary"
            onClick={apply}
          >
            Apply to all
          </button>
        </div>
      </header>
      <p>
        <b>
          Updates {names.length === 1 ? "1 model" : names.length + " models"}
        </b>{" "}
        · {names.join(", ")}
      </p>
      <ModuleFields
        site={site}
        def={draft}
        save={(next) => {
          setDraft(next);
          warn("");
        }}
      />
      {error && (
        <div role="alert" className="ve-error">
          {error}
        </div>
      )}
      {children(draft.graph, (graph) => {
        setDraft({ ...draft, graph });
        warn("");
      })}
    </dialog>
  );
}
