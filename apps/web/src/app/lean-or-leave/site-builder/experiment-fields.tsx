import { useState } from "react";
import { ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { DistributionEditor, DistributionMini } from "./distribution-editor";
import {
  defaultDistribution,
  distributionLabel,
  originLabels,
  type Distribution,
} from "./distribution";
import type { Variable } from "./distribution-catalog";
import {
  capacity,
  gapLabels,
  isOption,
  labelFor,
  labCoverageLabel,
  type Axis,
  type Row,
} from "./experiment-design";
import { fixedRanges, hasRanges } from "./experiment-file";
import { MAX_TRIALS, type MonteForm } from "./monte-carlo";

type Edit = { form: MonteForm; update: (patch: Partial<MonteForm>) => void };
const keys = Object.keys({ ...gapLabels, ...capacity }) as Exclude<
  Axis["lever"],
  "current"
>[];

function starter(lever: Axis["lever"]): Axis {
  return {
    lever,
    unit: "days",
    values: isOption(lever) ? capacity[lever].values : "0, 1, 3, 7",
  };
}

function LabCoverageOptions({
  values,
  onChange,
}: {
  values: string;
  onChange: (v: string) => void;
}) {
  const selected = values.split(",").map(Number).filter(Boolean);
  return (
    <fieldset className="ex-lab">
      <legend>+1 Lab person per selected shift</legend>
      <span className="ex-limit">Each combination is a separate variant.</span>
      <div>
        {Array.from({ length: capacity.labStaff.max }, (_, i) => {
          const mask = i + 1;
          const checked = selected.includes(mask);
          return (
            <label key={mask} className="mc-check">
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && selected.length >= 6}
                onChange={() =>
                  onChange(
                    (checked
                      ? selected.filter((v) => v !== mask)
                      : [...selected, mask]
                    ).join(", "),
                  )
                }
              />
              {labCoverageLabel(mask)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Decisions({ form, update }: Edit) {
  const axes = [form, ...form.extra];
  const next = keys.find((k) => !axes.some((a) => a.lever === k));
  return (
    <section aria-label="Decision variables" className="ex-decisions">
      <strong>Decision variables</strong>
      {axes.map((a, i) => {
        const { lever, unit, values } = a;
        const change = (patch: Partial<Axis>) =>
          i === 0
            ? update({
                ...patch,
                ...(patch.lever === "current" && { extra: [] }),
              })
            : update({
                extra: form.extra.map((v, k) =>
                  k === i - 1 ? { ...v, ...patch } : v,
                ),
              });
        return (
          <div className="mc-main" key={i}>
            <label>
              {i ? "Decision " + (i + 1) : "What to test"}
              <select
                value={lever}
                onChange={(e) =>
                  change(starter(e.target.value as Axis["lever"]))
                }
              >
                {!i && (
                  <option value="current">Current plan vs baseline</option>
                )}
                {keys.map((k) => (
                  <option
                    key={k}
                    value={k}
                    disabled={k !== lever && axes.some((x) => x.lever === k)}
                  >
                    {labelFor(k)}
                  </option>
                ))}
              </select>
            </label>
            {lever === "labStaff" ? (
              <LabCoverageOptions
                values={values}
                onChange={(v) => change({ values: v })}
              />
            ) : (
              lever !== "current" && (
                <>
                  <label>
                    Values to test{i ? " · " + (i + 1) : ""}
                    <input
                      maxLength={70}
                      value={values}
                      onChange={(e) => change({ values: e.target.value })}
                    />
                  </label>
                  {isOption(lever) ? (
                    <span className="ex-limit">
                      {capacity[lever].min}–
                      {capacity[lever].max.toLocaleString("en-US")}{" "}
                      {capacity[lever].unit}
                    </span>
                  ) : (
                    <label>
                      Unit{i ? " · " + (i + 1) : ""}
                      <select
                        value={unit}
                        onChange={(e) =>
                          change({ unit: e.target.value as Axis["unit"] })
                        }
                      >
                        <option value="days">Days</option>
                        <option value="hours">Hours</option>
                      </select>
                    </label>
                  )}
                </>
              )
            )}
            {i > 0 ? (
              <button
                className="mc-light"
                aria-label={"Remove decision " + (i + 1)}
                onClick={() =>
                  update({ extra: form.extra.filter((_, k) => k !== i - 1) })
                }
              >
                <Trash2 size={16} />
              </button>
            ) : (
              <label>
                Trials per setting
                <input
                  type="number"
                  min={2}
                  max={MAX_TRIALS}
                  value={form.trials}
                  onChange={(e) => update({ trials: e.target.value })}
                />
              </label>
            )}
          </div>
        );
      })}
      {form.lever !== "current" && (
        <div className="mc-buttons">
          {next && axes.length < 3 && (
            <button
              className="mc-link"
              onClick={() => update({ extra: [...form.extra, starter(next)] })}
            >
              <Plus size={14} />
              Add decision
            </button>
          )}
          <span>
            Up to six values per decision. Separate numeric values with commas.
            Every combination runs against the same baseline.
          </span>
        </div>
      )}
    </section>
  );
}

function effective(r: Row, form: MonteForm) {
  const choice = form.choices[r.id];
  return choice === "fixed" || r.inactive ? undefined : (choice ?? r.value);
}

function status(r: Row, form: MonteForm) {
  const choice = form.choices[r.id];
  if (choice === "fixed") return "fixed";
  if (choice) return "override";
  return r.value || r.reference?.value ? "model" : "fixed";
}

function profile(d: Distribution, unit: string, categories?: string[]) {
  if (categories)
    return categories
      .map((name, i) => name + " " + d.params[i] + "%")
      .join(" · ");
  return (
    distributionLabel(d) +
    (["binomial", "bernoulli", "empirical"].includes(d.kind) ? "" : " " + unit)
  );
}

function sourceProfile(v?: Variable) {
  if (!v) return "No matching field";
  if (v.inactive) return "Inactive · " + v.inactive;
  const d = v.value;
  if (!d) return "Fixed · " + v.nominal + " " + v.unit;
  return [profile(d, v.unit, v.categories), originLabels[d.origin], d.note]
    .filter(Boolean)
    .join(" · ");
}

function inputType(row: Row) {
  const name = {
    time: "Duration",
    count: "Count",
    speed: "Speed",
    interval: "Interval",
    absence: "Absence",
    failure: "Failure",
    outcome: "Named results",
  }[row.domain];
  return name + " · " + row.unit;
}
export function VariableFields({
  rows,
  form,
  update,
  openSource,
}: Edit & { rows: Row[]; openSource?: (v: Variable) => void }) {
  const [scope, setScope] = useState("active");
  const [group, setGroup] = useState("");
  const [type, setType] = useState("");
  const [origin, setOrigin] = useState("");
  const [query, search] = useState("");
  const [amount, limit] = useState(8);
  const [picked, pick] = useState<string[]>([]);
  const active = (r: Row) =>
    !!effective(r, form) ||
    !!(
      r.reference?.value &&
      !r.reference.inactive &&
      form.choices[r.id] !== "fixed"
    );
  const count = rows.filter(active).length;
  const overrides = rows.filter((r) => status(r, form) === "override").length;
  const groups = Array.from(new Set(rows.map((r) => r.group))).sort();
  const types = Array.from(new Set(rows.map(inputType))).sort();
  const filtered = rows.filter(
    (r) =>
      (scope === "all" ||
        (scope === "active" && (active(r) || status(r, form) === "override")) ||
        (scope === "override" && status(r, form) === "override")) &&
      (!group || group === r.group) &&
      (!type || type === inputType(r)) &&
      (!origin || effective(r, form)?.origin === origin) &&
      [
        r.source,
        r.label,
        r.group,
        effective(r, form)?.note,
        r.value?.note,
        r.reference?.value?.note,
        ...(r.categories ?? []),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const selected = filtered.filter(
    (r) => picked.includes(r.id) && !r.inactive && !r.missing,
  );
  const first = selected[0];
  const bulk =
    first &&
    selected.every(
      (r) =>
        r.domain === first.domain &&
        r.unit === first.unit &&
        JSON.stringify(r.categories) === JSON.stringify(first.categories),
    );
  const missing = Object.keys(form.choices).filter(
    (k) => !rows.some((r) => r.id === k),
  );
  function apply(ids: string[], d?: Distribution | "fixed") {
    const choices = { ...form.choices };
    for (const id of ids) {
      if (d) choices[id] = d;
      else delete choices[id];
    }
    update({ choices, inputs: { ...form.inputs, ...fixedRanges } });
    pick([]);
  }
  const browse = () => {
    setScope("all");
    setType("");
    setOrigin("");
    setGroup("");
    search("");
    limit(8);
    pick([]);
  };
  return (
    <section className="ex-vars" aria-label="Uncertainty variables">
      <div className="ex-head">
        <strong>Uncertainty variables</strong>
        <span>
          {count} active · {overrides} overridden
        </span>
        <button
          className="mc-light"
          onClick={
            scope === "active"
              ? browse
              : () => {
                  browse();
                  setScope("active");
                }
          }
        >
          {scope === "active"
            ? "Browse inputs (" + rows.length + ")"
            : "Show active only"}
        </button>
      </div>
      {missing.length > 0 && (
        <button className="mc-link" onClick={() => apply(missing)}>
          Remove missing choices ({missing.length})
        </button>
      )}
      {hasRanges(form) ? (
        <p>
          Example ranges are on. Selecting individual variables replaces these
          ranges for both plans.
        </p>
      ) : (
        <p>
          Fixed uses the planned value on both sides. Model follows each plan.
          Overrides apply only to the alternative in this experiment.
        </p>
      )}
      {(scope !== "active" ||
        count > 6 ||
        group ||
        type ||
        query ||
        origin) && (
        <div className="ex-filters">
          <label>
            Search inputs
            <input
              type="search"
              value={query}
              placeholder="Machine, input or source note"
              onChange={(e) => {
                search(e.target.value);
                limit(8);
                pick([]);
              }}
            />
          </label>
          <label>
            Group
            <select
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                limit(8);
                pick([]);
              }}
            >
              <option value="">All groups</option>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            Input type
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                limit(8);
                pick([]);
              }}
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Origin
            <select
              aria-label="Filter by origin"
              value={origin}
              onChange={(e) => {
                setOrigin(e.target.value);
                limit(8);
                pick([]);
              }}
            >
              <option value="">All origins</option>
              {Object.entries(originLabels).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Show
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                limit(8);
                pick([]);
              }}
            >
              <option value="all">All inputs</option>
              <option value="active">Active</option>
              <option value="override">Overrides</option>
            </select>
          </label>
        </div>
      )}
      {scope !== "active" && filtered.length > 0 && (
        <div className="mc-buttons ex-bulk">
          <button
            className="mc-link"
            onClick={() =>
              pick(
                picked.length
                  ? []
                  : filtered
                      .filter((r) => !r.inactive && !r.missing)
                      .map((r) => r.id),
              )
            }
          >
            {picked.length ? "Clear selection" : "Select matching"}
          </button>
          <span>{filtered.length} matches</span>
        </div>
      )}
      {selected.length > 0 && (
        <div className="mc-buttons ex-bulk">
          <b>{selected.length} selected</b>
          <button
            className="mc-light"
            onClick={() =>
              apply(
                selected.map((r) => r.id),
                "fixed",
              )
            }
          >
            Fix selected
          </button>
          <button
            className="mc-light"
            onClick={() => apply(selected.map((r) => r.id))}
          >
            Restore defaults
          </button>
          {bulk ? (
            <DistributionEditor
              mode="override"
              label={
                "Shared override · " +
                selected.length +
                " inputs (" +
                first.unit +
                ")"
              }
              nominal={first.nominal}
              categories={first.categories}
              rate={
                selected.every((r) => r.rate === first.rate)
                  ? first.rate
                  : "Each input keeps its draw frequency"
              }
              value={
                first.categories
                  ? {
                      kind: "categorical",
                      origin: "assumption",
                      params: first.value!.params,
                    }
                  : undefined
              }
              unit={first.unit}
              domain={first.domain}
              onChange={(d) =>
                apply(
                  selected.map((r) => r.id),
                  d,
                )
              }
            />
          ) : (
            <span>
              Select matching types, units and outcomes to share a distribution.
            </span>
          )}
        </div>
      )}
      {!filtered.length && (
        <p>
          {scope === "active" && !count
            ? "Browse inputs to vary a specific operation, shift or delivery."
            : "No inputs match this selection."}
        </p>
      )}
      {filtered.slice(0, amount).map((r) => {
        const d = effective(r, form);
        const mode = status(r, form);
        const original = r.reference?.value;
        const sameSource =
          !r.missing &&
          !!r.reference &&
          r.reference.inactive === r.inactive &&
          (r.value !== undefined || r.reference.nominal === r.nominal) &&
          JSON.stringify(original) === JSON.stringify(r.value);
        const stale =
          (r.missing || r.inactive) &&
          form.choices[r.id] &&
          form.choices[r.id] !== "fixed";
        const full = r.label + " · " + r.source;
        const change = (value: string) =>
          apply(
            [r.id],
            value === "fixed"
              ? "fixed"
              : value === "override"
                ? (r.value ?? defaultDistribution(r.domain, r.nominal))
                : undefined,
          );
        return (
          <div className="ex-row" key={r.id} data-mode={mode}>
            <div className="ex-name">
              {!r.missing && !r.inactive && (
                <input
                  type="checkbox"
                  aria-label={"Select " + full}
                  checked={picked.includes(r.id)}
                  onChange={(e) =>
                    pick(
                      e.target.checked
                        ? [...picked, r.id]
                        : picked.filter((k) => k !== r.id),
                    )
                  }
                />
              )}
              <div>
                <b>{r.label}</b>
                {openSource && !r.missing ? (
                  <button
                    className="mc-link"
                    onClick={() => openSource(r)}
                    aria-label={"Open source · " + full}
                  >
                    {r.source} <ArrowUpRight size={13} />
                  </button>
                ) : (
                  <small>{r.source}</small>
                )}
              </div>
            </div>
            <div className="ex-effective">
              {d && <DistributionMini d={d} />}
              <div>
                <b>
                  {d
                    ? profile(d, r.unit, r.categories)
                    : r.missing
                      ? "Baseline only"
                      : (r.categories?.[r.nominal] ?? r.nominal + " " + r.unit)}
                </b>
                <small>
                  {r.inactive ??
                    (d
                      ? originLabels[d.origin] +
                        " · " +
                        (r.domain === "absence" && d.kind === "empirical"
                          ? "Per shift"
                          : r.categories && !form.inputs.processDraws
                            ? "Process seed held fixed"
                            : r.rate)
                      : r.categories
                        ? "Most likely result"
                        : r.rate)}
                </small>
                {d?.note && <small>{d.note}</small>}
                {mode === "override" && (
                  <small>
                    {sameSource ? "Model and baseline" : "Model"} ·{" "}
                    {sourceProfile(r)}
                  </small>
                )}
                {mode !== "fixed" && !sameSource && (
                  <small>Baseline · {sourceProfile(r.reference)}</small>
                )}
              </div>
            </div>
            <div className="ex-mode">
              {stale ? (
                <button className="mc-link" onClick={() => apply([r.id])}>
                  Clear override
                </button>
              ) : (
                <>
                  <select
                    aria-label={"Mode · " + full}
                    value={mode}
                    disabled={!!r.inactive && !r.reference?.value}
                    onChange={(e) => change(e.target.value)}
                  >
                    <option value="fixed">Fixed</option>
                    {((!r.missing && r.value) || original) && (
                      <option value="model">Model</option>
                    )}
                    {!r.inactive && !r.missing && (
                      <option value="override">Override</option>
                    )}
                  </select>
                  {!r.missing && !r.inactive && (
                    <DistributionEditor
                      mode="override"
                      label={full}
                      domain={r.domain}
                      categories={r.categories}
                      rate={r.rate}
                      unit={r.unit}
                      nominal={r.nominal}
                      value={d ?? r.value}
                      onChange={(v) => apply([r.id], v)}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
      {amount < filtered.length && (
        <button className="mc-link" onClick={() => limit(amount + 10)}>
          Show more · {filtered.length - amount} remaining
        </button>
      )}
      {!!Object.keys(form.choices).length && (
        <div className="mc-buttons">
          <button
            className="mc-link"
            onClick={() => apply(Object.keys(form.choices))}
          >
            Restore all model defaults
          </button>
        </div>
      )}
    </section>
  );
}
