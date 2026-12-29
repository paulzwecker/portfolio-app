import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Search,
} from "lucide-react";
import {
  machineKinds,
  names,
  type Asset,
  type MachineKind,
  type Site,
} from "./model";
import { qty } from "./packaging";
import { mixerProjection } from "./process-helpers";
import { createRecipe } from "./recipe-creation";
import { type RecipeDrafts } from "./recipe-drafts";
import { asUse, outputLabel, recipeUseKey } from "./recipe-groups";
import {
  basesFor,
  groupBases,
  inheritsBase,
  type Base,
} from "./recipe-library";
import { NewRecipe } from "./recipe-workspace";
import { storedRecipe } from "./recipes";
import { icons } from "./symbols";

type Context = {
  site: Site;
  drafts: RecipeDrafts;
  onChange: (s: Site) => void;
  open: (machine: string, key: string) => void;
};
export type LibraryFocus = { kind: MachineKind; key?: string; target?: string };
export function libraryDraft(kind: MachineKind) {
  return "library:" + kind;
}

function Assignment({
  site,
  base,
  target,
  onChange,
  open,
  edit,
}: Context & {
  base: Base;
  target?: string;
  edit?: () => void;
}) {
  const { step, product, key } = base;
  const [error, warn] = useState("");
  const [selected, select] = useState("");
  const [scale, resize] = useState(false);
  const machines = site.assets.filter((a) => a.kind === step.kind);
  const local = (a: Asset) => storedRecipe(a, product.id, step.id);
  const versions = machines.filter(local);
  const available = machines.filter(
    (a) => !local(a) && (!target || a.id === target),
  );
  const machine = available.find((a) => a.id === selected) ?? available[0];
  const batch = mixerProjection(step, [])?.baseline;
  const mustScale = !!machine && !!batch && batch > machine.capacity + 1e-8;
  const inherited = inheritsBase(site, base);
  function assign() {
    try {
      const built = createRecipe(site, machine, {
        operation: asUse(base),
        name: step.name,
        scale: mustScale || scale,
      });
      onChange(built.site);
      open(machine.id, key);
    } catch (e) {
      warn(
        e instanceof Error ? e.message : "Review the recipe before assigning.",
      );
    }
  }
  return (
    <div className="sbl-expanded">
      <div className="sbl-summary">
        <div>
          <h4>Bill of materials</h4>
          {step.inputs.length === 0 && <small>No inputs yet</small>}
          {step.inputs.map((i, n) => (
            <div key={n}>
              <span>{i.name}</span>
              <b>
                {qty(i.amount)} {i.unit}
              </b>
            </div>
          ))}
        </div>
        <div>
          <h4>Procedure</h4>
          {step.phases.length === 0 && <small>No steps yet</small>}
          {step.phases.map((p, n) => (
            <div key={n}>
              <span>
                {n + 1}. {p.name}
              </span>
              <b>{qty(p.minutes)} min</b>
            </div>
          ))}
        </div>
      </div>
      <div className="sbr-actions">
        {edit && step.outputMaterialId && !inherited.length && (
          <button className="sbma-map" onClick={edit}>
            <Pencil size={14} />
            Edit base
          </button>
        )}
        {versions.length > 0 && <small>Machine versions</small>}
        {versions.map((a) => (
          <button
            key={a.id}
            onClick={() => open(a.id, recipeUseKey(local(a)!))}
          >
            {a.name}
            <ArrowUpRight size={14} />
          </button>
        ))}
      </div>
      {inherited.length > 0 && (
        <small>
          {inherited.map((a) => a.name).join(", ")} still use the base. Make a
          local copy on each before editing it here.
        </small>
      )}
      {machine ? (
        <div className="sbl-assign">
          <div className="sbr-actions">
            {!target && (
              <label className="sbi-field">
                Assign to
                <select
                  value={machine.id}
                  onChange={(e) => {
                    select(e.target.value);
                    resize(false);
                    warn("");
                  }}
                >
                  {available.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {batch && Math.abs(batch - machine.capacity) > 1e-8 ? (
              <label className="sbl-scale">
                <input
                  type="checkbox"
                  checked={scale || mustScale}
                  disabled={mustScale}
                  onChange={(e) => resize(e.target.checked)}
                />
                Scale {qty(batch)} kg to {qty(machine.capacity)} kg
                {mustScale ? " · required to fit" : ""}
              </label>
            ) : null}
            <button className="sbma-primary" onClick={assign}>
              <Copy size={15} />
              Use on {machine.name}
            </button>
          </div>
          {step.kind === "mixer" && step.inputs.length > 0 && !batch && (
            <small>
              Mixed units. Quantities stay unchanged. Verify the total mass
              before use.
            </small>
          )}
          <small>
            Approves this operation and opens an independent copy. Supply routes
            stay unchanged.
          </small>
        </div>
      ) : !machines.length ? (
        <small>
          Add a {names[step.kind].toLowerCase()} to use this recipe on a
          machine.
        </small>
      ) : null}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

export function RecipeLibrary({
  focus,
  changeFocus,
  back,
  ...props
}: Context & {
  focus: LibraryFocus;
  changeFocus: (focus: LibraryFocus) => void;
  back?: () => void;
}) {
  const { kind, key, target } = focus;
  const { site, drafts } = props;
  const [query, filter] = useState("");
  const draftId = libraryDraft(kind);
  const pending = drafts.get(draftId);
  const [editing, edit] = useState(false);
  const pinned = site.assets.find((a) => a.id === target && a.kind === kind);
  const all = basesFor(site, kind);
  const rows = all
    .filter((row) =>
      [
        row.step.name,
        row.product.name,
        outputLabel(site, row.step),
        ...row.step.inputs.map((i) => i.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .reverse();
  function close() {
    drafts.update(draftId);
    edit(false);
  }
  return (
    <div className="sbma-grid">
      <section className="sbma-wide sbl-library">
        <div className="sbma-heading">
          {back && (
            <button
              className="sbma-map"
              aria-label="Back to equipment"
              onClick={back}
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <BookOpen size={22} />
          <div>
            <h2>
              {pinned ? "Choose a recipe for " + pinned.name : "Recipe library"}
            </h2>
            <p>
              {pinned
                ? names[kind] + " · Local copies stay editable"
                : "Base recipes by equipment type"}
            </p>
          </div>
        </div>
        {!pinned && !editing && (
          <div className="sbl-types" role="group" aria-label="Recipe type">
            {machineKinds.map((k) => {
              const Icon = icons[k];
              return (
                <button
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => {
                    edit(false);
                    filter("");
                    changeFocus({ kind: k });
                  }}
                >
                  <Icon size={16} />
                  {names[k]}
                  {drafts.get(libraryDraft(k)) && (
                    <Pencil size={12} aria-label="Recipe draft" />
                  )}
                </button>
              );
            })}
          </div>
        )}
        {editing ? (
          <div className="sbma-panel">
            <NewRecipe
              key={draftId}
              kind={kind}
              site={site}
              draftId={draftId}
              drafts={drafts}
              cancel={close}
              finish={({ site, operation }) => {
                props.onChange(site);
                close();
                filter("");
                changeFocus({ ...focus, key: recipeUseKey(operation) });
              }}
            />
          </div>
        ) : (
          <>
            <div className="sbr-actions">
              <label className="sbi-control">
                <Search size={16} />
                <input
                  aria-label="Search recipes"
                  placeholder="Search recipes or materials"
                  value={query}
                  onChange={(e) => filter(e.target.value)}
                />
              </label>
              <button
                className="sbma-primary"
                type="button"
                onClick={() => edit(true)}
              >
                <Plus size={16} />
                {pending
                  ? "Resume draft"
                  : "New " + names[kind].toLowerCase() + " recipe"}
              </button>
            </div>
            {!rows.length && (
              <p>
                {all.length
                  ? "No matching recipes."
                  : "Start a base recipe here. You can assign it to equipment later."}
              </p>
            )}
            <div className="sbl-rows">
              {groupBases(rows).map((group) => {
                const row =
                  group.find((item) => item.key === key) ??
                  (pinned &&
                    group.find(
                      (item) =>
                        !storedRecipe(pinned, item.product.id, item.step.id),
                    )) ??
                  group[0];
                const { step, product } = row;
                const active = key === row.key;
                const allocated =
                  pinned &&
                  group.every(({ product, step }) =>
                    storedRecipe(pinned, product.id, step.id),
                  );
                const output = outputLabel(site, step);
                const local = site.assets.filter((a) =>
                  group.some((r) => storedRecipe(a, r.product.id, r.step.id)),
                );
                return (
                  <div key={group[0].key} className="sbl-base">
                    <button
                      aria-expanded={active}
                      onClick={() =>
                        changeFocus({
                          ...focus,
                          key: active ? undefined : row.key,
                        })
                      }
                    >
                      <span>
                        <strong>{step.name}</strong>
                        <small>
                          {[
                            output !== step.name ? output : "",
                            group.length > 1
                              ? group.length + " product routes"
                              : product.name !== step.name
                                ? product.name
                                : "",
                          ]
                            .filter(Boolean)
                            .join(" · ") || names[kind]}
                        </small>
                      </span>
                      <span>
                        {step.inputs.length} inputs ·{" "}
                        {qty(step.phases.reduce((v, p) => v + p.minutes, 0))}{" "}
                        min
                      </span>
                      <span>
                        {pinned ? (
                          allocated ? (
                            <>
                              <Check size={14} /> On {pinned.name}
                            </>
                          ) : (
                            "Available"
                          )
                        ) : local.length ? (
                          local.map((a) => a.name).join(", ")
                        ) : (
                          "Unassigned"
                        )}
                      </span>
                      <ChevronDown size={16} />
                    </button>
                    {active && group.length > 1 && (
                      <label className="sbi-field sbl-routes">
                        Product route
                        <select
                          value={row.key}
                          onChange={(e) =>
                            changeFocus({ ...focus, key: e.target.value })
                          }
                        >
                          {group.map((item) => (
                            <option key={item.key} value={item.key}>
                              {item.product.name}
                              {pinned &&
                              storedRecipe(
                                pinned,
                                item.product.id,
                                item.step.id,
                              )
                                ? " · On " + pinned.name
                                : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {active && (
                      <Assignment
                        key={row.key}
                        {...props}
                        base={row}
                        target={pinned?.id}
                        edit={
                          pending
                            ? undefined
                            : () => {
                                drafts.update(draftId, {
                                  name: step.name,
                                  output: step.outputMaterialId,
                                  base: structuredClone(row),
                                  inputs: step.inputs,
                                  phases: step.phases,
                                });
                                edit(true);
                              }
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
