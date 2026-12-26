import { useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { filmPairTimes } from "./buffer-history";
import { clock, duration } from "./batch-engine";
import { rawPlanningSeries, type PlanningInput } from "./production-plan";
import {
  currentPlanning,
  ruleLimits,
  scheduleRules,
  validPlanningRules,
  type GapRule,
  type PlanningRules,
  type RuleTarget,
} from "./planning-rules";
import {
  isSale,
  WEEK,
  type ProductionRoute,
  type WeekLot,
  type WeekPlan,
} from "./week-model";
import "./planning-rules-panel.css";

const transitions = {
  film: "Mixer → Film line",
  tape: "Film line → Tape line",
  slit: "Tape line → Slitter",
  cadence: "Order → Next order",
};
type Step = keyof typeof transitions;
const stages = ["film", "tape", "slit"] as const;

function GapField({
  stage,
  rule,
  update,
  reset,
  inherited,
}: {
  stage: Step;
  rule: GapRule;
  update: (next: GapRule) => void;
  reset?: () => void;
  inherited?: boolean;
}) {
  const title = transitions[stage];
  const { unit, value } = rule;
  const max = ruleLimits[unit];
  const invalid = !Number.isInteger(value) || value < 0 || value > max;
  const captions = {
    film: "From resin release",
    tape: "After both films are released",
    slit: "0 = as available",
    cadence: "Start to start on each machine · 0 = off",
  };
  return (
    <div className="pr-field">
      <div>
        <strong>{title}</strong>
        <small>
          {unit === "weeks" && stage !== "slit"
            ? stage === "film"
              ? "From the mixing week"
              : "From the later film week"
            : captions[stage]}
        </small>
      </div>
      <div className="pr-entry">
        <input
          aria-label={title + " gap"}
          type="number"
          step={1}
          required
          min={0}
          max={max}
          inputMode="numeric"
          aria-invalid={invalid}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => update({ unit, value: e.target.valueAsNumber })}
        />
        <select
          aria-label={title + " unit"}
          value={unit}
          onChange={(e) =>
            update({ value, unit: e.target.value as GapRule["unit"] })
          }
        >
          {stage !== "cadence" && <option value="weeks">Plan weeks</option>}
          <option value="days">Days</option>
          <option value="hours">Hours</option>
        </select>
      </div>
      {reset &&
        (inherited ? (
          <small>Plant default</small>
        ) : (
          <button
            type="button"
            className="pp-link"
            aria-label={"Reset " + title}
            onClick={reset}
          >
            Use plant default
          </button>
        ))}
      {invalid && (
        <small className="pp-shortage">
          Enter a whole number from 0 to {max}.
        </small>
      )}
    </div>
  );
}

function changes(previous: RuleTarget[], next: RuleTarget[]) {
  const index = (targets: RuleTarget[]) =>
    new Map(
      targets
        .filter((t) => t.source !== "manual")
        .map((t) => [JSON.stringify([t.week, t.orderId, t.batch, t.step]), t]),
    );
  const before = index(previous),
    after = index(next);
  const rows = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key),
      b = after.get(key);
    if (a?.at === b?.at) continue;
    const target = b ?? a;
    if (!target) continue;
    const start = (t?: RuleTarget) =>
      t ? clock((t.week - 1) * WEEK + t.at) : "Automatic";
    rows.push({ key, target, from: start(a), to: start(b) });
  }
  return rows;
}

export function RuleConflicts({ conflicts }: { conflicts: string[] }) {
  if (!conflicts.length) return null;
  return (
    <details className="pr-conflicts">
      <summary>
        {conflicts.length} planning{" "}
        {conflicts.length === 1 ? "conflict" : "conflicts"} · Review
      </summary>
      <div>
        {conflicts.map((item, i) => (
          <p key={i}>{item}</p>
        ))}
      </div>
    </details>
  );
}

function withRules(plan: WeekPlan, rules?: PlanningRules) {
  const next = { ...plan };
  if (rules) next.rules = rules;
  else delete next.rules;
  return next;
}

function preview(input: PlanningInput) {
  const { site, options } = input;
  return scheduleRules(site, rawPlanningSeries(input), options);
}

export function RulesPanel({
  input,
  routes,
  close,
  save,
}: {
  input: PlanningInput;
  routes: ProductionRoute[];
  close: () => void;
  save: (plan: WeekPlan) => void;
}) {
  const { plan } = input;
  const [draft, setDraft] = useState<PlanningRules>(
    plan.rules ?? currentPlanning,
  );
  const [product, chooseProduct] = useState("");
  const [remove, disable] = useState(false);
  const products = new Map(
    routes
      .filter((r) => !isSale(r))
      .map((r) => [r.upper.product.id, r.upper.product.name]),
  );
  const overrides = draft.overrides ?? {};
  for (const id of Object.keys(overrides))
    if (!products.has(id)) products.set(id, id + " · unavailable route");
  const valid = remove || validPlanningRules(draft);
  const active = useMemo(() => preview(input), [input]);
  const next = useMemo(() => {
    if (!valid) return;
    const proposed = withRules(input.plan, remove ? undefined : draft);
    const result = preview({ ...input, plan: proposed });
    const rows = changes(active.targets, result.targets);
    const last = result.targets.reduce(
      (w, t) => (t.week === 1 ? Math.max(w, 1 + Math.floor(t.at / WEEK)) : w),
      1,
    );
    return {
      proposed,
      rows,
      last,
      conflicts: result.conflicts,
      warmWait:
        !input.options.rollBuffers &&
        result.targets.some(
          (t) => t.step.startsWith("T") && t.at > t.predecessor,
        ),
      outside: result.targets.some((t) => t.at >= 52 * WEEK),
    };
  }, [active, input, draft, remove, valid]);
  const changed =
    remove || JSON.stringify(draft) !== JSON.stringify(plan.rules);
  function edit(stage: (typeof stages)[number], value?: GapRule) {
    if (!product) {
      if (value) setDraft({ ...draft, [stage]: value });
      return;
    }
    const updated = { ...overrides };
    const local = { ...updated[product] };
    if (value) local[stage] = value;
    else delete local[stage];
    if (Object.keys(local).length) updated[product] = local;
    else delete updated[product];
    const rules: PlanningRules = { ...draft, overrides: updated };
    if (!Object.keys(updated).length) delete rules.overrides;
    setDraft(rules);
  }
  return (
    <form
      className="pp-card pr-panel"
      aria-label="Planning rules"
      onSubmit={(e) => {
        e.preventDefault();
        if (next && !next.outside && changed && !plan.frozen)
          save(next.proposed);
      }}
    >
      <div className="pp-heading">
        <h3>
          <SlidersHorizontal size={17} /> Planning rules
        </h3>
        {!remove && (
          <label>
            Scope
            <select
              aria-label="Rule scope"
              value={product}
              onChange={(e) => chooseProduct(e.target.value)}
            >
              <option value="">Plant defaults</option>
              {[...products].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                  {overrides[id] ? " · custom" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {remove ? (
        <p className="pp-note">
          Remove the plant rules and all product exceptions? Manual starts and
          customer dates stay in place.
        </p>
      ) : (
        <>
          <p className="pp-caption">
            {product
              ? "Change one gap to override the plant default for this product. "
              : "Plant defaults apply to existing and future orders. "}
            Plan weeks start Monday at 06:00. Hours and days count from planned
            release. Delays use up this buffer. Actual releases and material
            availability still gate production.
          </p>
          <div className="pr-grid">
            {stages.map((stage) => (
              <GapField
                key={stage}
                stage={stage}
                rule={overrides[product]?.[stage] ?? draft[stage]}
                inherited={!overrides[product]?.[stage]}
                reset={product ? () => edit(stage) : undefined}
                update={(value) => edit(stage, value)}
              />
            ))}
            {!product && (
              <GapField
                stage="cadence"
                rule={draft.cadence}
                update={(cadence) => setDraft({ ...draft, cadence })}
              />
            )}
          </div>
          {!product && (
            <div className="pr-standard">
              <button
                type="button"
                className="pp-link"
                onClick={() => setDraft({ ...draft, ...currentPlanning })}
              >
                Use current plant practice
              </button>
              <small>
                Resin → film next week → tape the week after · Slit as available
              </small>
              {!!Object.keys(overrides).length && (
                <small>
                  {Object.keys(overrides).length} custom products kept
                </small>
              )}
            </div>
          )}
        </>
      )}
      {next ? (
        <div className="pr-preview">
          <div role="status">
            <strong>
              {next.rows.length}{" "}
              {next.rows.length === 1 ? "start changes" : "starts change"}
            </strong>
            <span>Manual starts and due dates stay fixed.</span>
            {next.last > input.weeks && (
              <span>Week 1 targets reach week {next.last}.</span>
            )}
          </div>
          {next.warmWait && (
            <p className="pp-shortage">
              Waiting rolls stay outside cold storage. Check “Freeze waiting
              rolls” under Flow settings to avoid exceeding outtime.
            </p>
          )}
          {!!next.rows.length && (
            <details>
              <summary>
                Preview {next.rows.length > 12 ? "first 12 " : ""}changes
              </summary>
              <div>
                {next.rows.slice(0, 12).map(({ key, target: t, from, to }) => (
                  <p key={key}>
                    <b>
                      W{t.week} · {t.orderId}-{t.batch} · {t.assetId} · {t.step}
                    </b>{" "}
                    {from} → {to}
                  </p>
                ))}
              </div>
            </details>
          )}
          {next.outside && (
            <p role="alert">
              Shorten the gaps to keep every order within 52 weeks of its
              release week.
            </p>
          )}
          <RuleConflicts conflicts={next.conflicts} />
        </div>
      ) : (
        <p role="alert">
          Check the gaps in the plant defaults and product exceptions.
        </p>
      )}
      <div className="pr-actions">
        <button
          className="pp-button pp-cta"
          disabled={!next || next.outside || !changed || !!plan.frozen}
        >
          {remove ? "Confirm removal" : "Apply rules"}
        </button>
        <button type="button" className="pp-button" onClick={close}>
          Cancel
        </button>
        {plan.rules && (
          <button
            type="button"
            className="pp-link"
            onClick={() => disable(!remove)}
          >
            {remove ? "Keep rules" : "Remove rules"}
          </button>
        )}
      </div>
    </form>
  );
}

export function RuleBuffer({
  target,
  lot,
}: {
  target: RuleTarget;
  lot: WeekLot;
}) {
  const step = target.step;
  if (step === "mix") return null;
  const { release, available } =
    (step.endsWith("-S")
      ? lot.items.find((item) => item.id === lot.id + "-" + step.slice(0, -2))
      : step.startsWith("T")
        ? filmPairTimes(lot, step)
        : { release: lot.labEnd, available: lot.ready }) ?? {};

  const at = (target.week - 1) * WEEK + target.at;
  const margin = (n?: number) =>
    n === undefined ? "Pending" : n < 0 ? duration(-n) + " late" : duration(n);
  return (
    <div className="pr-buffer" aria-label="Buffer before target" role="group">
      <span>
        Planned buffer <b>{margin(target.at - target.predecessor)}</b>
      </span>
      <span>
        After release{" "}
        <b>{margin(release === undefined ? undefined : at - release)}</b>
      </span>
      <span>
        At line{" "}
        <b>{margin(available === undefined ? undefined : at - available)}</b>
      </span>
    </div>
  );
}
