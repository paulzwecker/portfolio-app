"use client";
import { readMaterial } from "./process-data";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link2, Pencil, Unlink, X } from "lucide-react";
import type { Site } from "./model";
import type {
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
        Share the steps across products. Keep each product’s connections,
        materials and destinations local.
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
}: Common & { def: ProcessComponent; edit: () => void }) {
  const shared = root.shared!;
  const places = [
    ...(model.resources ?? []),
    ...site.assets.filter((a) => a.kind !== "wall" && a.kind !== "road"),
  ];
  const materials = site.materials ?? [];
  const { count, names } = useAffectedModels(site, def.id);
  const inputs = def.graph.blocks.filter(
    (b) =>
      b.kind === "transport" ||
      (b.read ? readMaterial(b.read) : b.kind === "activity" && b.materialId),
  );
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
      {!!inputs.length && (
        <div className="sc-params">
          <strong>This use only</strong>
          {inputs.map((b) => {
            const settings = shared.bindings?.find((v) => v.key === b.id) ?? {
              key: b.id,
            };
            function set(key: "materialId" | "to", v: string) {
              save(
                bindStep(model, root, def, {
                  ...settings,
                  [key]: v || undefined,
                }),
              );
            }
            return (
              <details
                key={b.id}
                open={
                  inputs.length === 1 || !!settings.materialId || !!settings.to
                }
              >
                <summary>{b.name}</summary>
                <Choice
                  label="Material"
                  options={materials}
                  value={settings.materialId}
                  save={(v) => set("materialId", v)}
                  empty={
                    "Default · " +
                    (materials.find((m) => m.id === b.materialId)?.name ??
                      (b.read ? "From the running process" : "Any load"))
                  }
                />
                {b.kind === "transport" && (
                  <Choice
                    label="Storage / destination"
                    options={places.filter((a) => a.id !== b.from)}
                    value={settings.to}
                    save={(v) => set("to", v)}
                    empty={
                      "Default · " +
                      (places.find((a) => a.id === b.to)?.name ??
                        "Choose location")
                    }
                  />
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
