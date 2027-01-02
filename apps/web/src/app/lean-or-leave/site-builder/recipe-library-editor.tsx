import { useState, type ReactNode } from "react";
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
  recipeUses,
  machineKinds,
  names,
  type MachineKind,
  type Site,
} from "./model";
import { qty } from "./packaging";
import { procedureMinutes, procedureRows } from "./mixing-editor";
import { mixerProjection } from "./process-helpers";
import { createRecipe } from "./recipe-creation";
import { type RecipeDrafts } from "./recipe-drafts";
import {
  asUse,
  outputLabel,
  recipeUseKey,
  separateRecipe,
} from "./recipe-groups";
import {
  basesFor,
  groupBases,
  inheritsBase,
  type Base,
} from "./recipe-library";
import { NewRecipe } from "./recipe-workspace";
import { replaceAsset } from "./geometry";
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
  group,
  target,
  onChange,
  open,
  edit,
}: Context & {
  base: Base;
  group: Base[];
  target?: string;
  edit?: () => void;
}) {
  const { step } = base;
  const [error, warn] = useState("");
  const [selected, select] = useState("");
  const [scale, resize] = useState(false);
  const machines = site.assets.filter((a) => a.kind === step.kind);
  const available = machines.filter(
    (a) =>
      (!target || a.id === target) &&
      group.some(({ product, step }) => !storedRecipe(a, product.id, step.id)),
  );
  const machine = available.find((a) => a.id === selected) ?? available[0];
  const missing = machine
    ? group.filter(
        ({ product, step }) => !storedRecipe(machine, product.id, step.id),
      )
    : [];
  // A local version can serve other compatible bases, e.g. both film sides.
  const operations = new Map(
    basesFor(site, step.kind).map((row) => [row.key, row]),
  );
  const groupKeys = new Set(group.map((row) => row.key));
  const versions = machines.flatMap((machine) =>
    (machine.recipes ?? []).flatMap((recipe) => {
      const uses = recipeUses(recipe).flatMap(
        (use) => operations.get(recipeUseKey(use)) ?? [],
      );
      return uses.some((row) => groupKeys.has(row.key))
        ? [{ machine, recipe, uses }]
        : [];
    }),
  );
  const batch = mixerProjection(step, [])?.baseline;
  const mustScale = !!machine && !!batch && batch > machine.capacity + 1e-8;
  const inherited = [
    ...new Set(group.flatMap((row) => inheritsBase(site, row))),
  ];
  function assign() {
    try {
      const built = createRecipe(site, machine, {
        operation: asUse(missing[0]),
        shared: group.length > 1,
        name: step.name,
        scale: mustScale || scale,
      });
      onChange(built.site);
      open(machine.id, recipeUseKey(built.recipe));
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
          {procedureRows(step).map((p, n) => (
            <div key={n}>
              <span>
                {n + 1}. {p.name}
              </span>
              <b>
                {qty(p.minutes)} min
                {p.attendance === "automatic" || p.people === 0
                  ? " · Automatic"
                  : p.people !== undefined
                    ? " · " +
                      p.people +
                      (p.people === 1 ? " person" : " people")
                    : ""}
              </b>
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
        {versions.map(({ machine, recipe, uses }) => {
          const key = recipeUseKey(recipe);
          return (
            <div key={machine.id + key}>
              <button onClick={() => open(machine.id, key)}>
                {machine.name}
                {versions.filter((v) => v.machine === machine).length > 1 &&
                  " · " + recipe.name}
                <ArrowUpRight size={14} />
              </button>
              {uses.length > 1 && (
                <details className="sbr-uses">
                  <summary>
                    {machine.name} · {uses.length} operations
                  </summary>
                  {uses.map((item) => (
                    <div key={item.key}>
                      <span>
                        {item.product.name} · {item.step.name}
                      </span>
                      <button
                        type="button"
                        aria-label={
                          "Detach operation · " +
                          item.product.name +
                          " · " +
                          item.step.name +
                          " · " +
                          machine.name
                        }
                        onClick={() => {
                          const recipes = separateRecipe(
                            machine.recipes ?? [],
                            recipe,
                            asUse(item),
                            item.step.name + " · " + machine.name,
                          );
                          onChange(
                            replaceAsset(site, machine, {
                              ...machine,
                              recipes,
                            }),
                          );
                          open(machine.id, item.key);
                        }}
                      >
                        Detach
                      </button>
                    </div>
                  ))}
                </details>
              )}
            </div>
          );
        })}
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
            Approves{" "}
            {missing.length === 1
              ? "this operation"
              : missing.length + " operations for this output"}{" "}
            and opens an independent copy. Existing copies and supply routes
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
  assignments,
  ...props
}: Context & {
  focus: LibraryFocus;
  changeFocus: (focus: LibraryFocus) => void;
  back?: () => void;
  assignments?: ReactNode;
}) {
  const { kind, key, target } = focus;
  const { site, drafts } = props;
  const [query, filter] = useState("");
  const draftId = libraryDraft(kind);
  const pending = drafts.get(draftId);
  const [editing, edit] = useState(false);
  const pinned = site.assets.find((a) => a.id === target && a.kind === kind);
  const all = basesFor(site, kind);
  const groups =
    site.recipeVersion === 6 ? groupBases(all) : all.map((row) => [row]);
  const rows = groups
    .filter((group) =>
      group.some((row) =>
        [
          row.step.name,
          row.product.name,
          outputLabel(site, row.step),
          ...row.step.inputs.map((i) => i.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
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
            {assignments}
            {!rows.length && (
              <p>
                {all.length
                  ? "No matching recipes."
                  : "Start a base recipe here. You can assign it to equipment later."}
              </p>
            )}
            <div className="sbl-rows">
              {rows.map((group) => {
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
                              ? group.length + " operations"
                              : !step.outputMaterialId &&
                                  product.name !== step.name
                                ? product.name
                                : "",
                          ]
                            .filter(Boolean)
                            .join(" · ") || names[kind]}
                        </small>
                      </span>
                      <span>
                        {step.inputs.length} inputs ·{" "}
                        {qty(procedureMinutes(step))} min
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
                    {active && (
                      <Assignment
                        key={row.key}
                        {...props}
                        base={row}
                        group={group}
                        target={pinned?.id}
                        edit={
                          pending
                            ? undefined
                            : () => {
                                drafts.update(draftId, {
                                  name: step.name,
                                  output: step.outputMaterialId,
                                  base: structuredClone(row),
                                  siblings: structuredClone(
                                    group.filter((item) => item !== row),
                                  ),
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
