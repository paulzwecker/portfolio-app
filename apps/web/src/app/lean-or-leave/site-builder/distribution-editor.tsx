import { memo, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChartSpline } from "lucide-react";
import {
  defaultDistribution,
  distributionIssue,
  distributionLabel,
  drawDistribution,
  kindLabels,
  kindsFor,
  noteLimit,
  observationLimit,
  originLabels,
  parameterLabels,
  type Distribution,
  type Domain,
} from "./distribution";
import "./distribution.css";

type Props = {
  label: string;
  domain: Domain;
  nominal: number;
  unit: string;
  value?: Distribution;
  inherited?: Distribution;
  resetLabel?: string;
  onChange: (d: Distribution | undefined) => void;
  mode?: "model" | "override";
  compact?: boolean;
  sourceField?: string;
  sourceHint?: string;
  categories?: string[];
  rate?: string;
};

const description: Record<Distribution["kind"], string> = {
  triangular: "Use the shortest, most likely and longest values.",
  normal: "Symmetric spread around the mean. Negative draws become zero.",
  skew: "Positive shape extends the right tail, negative the left. Location is the center at shape 0. Negative draws become zero.",
  lognormal:
    "Positive values with a longer right tail. Nine out of ten draws fall below P90.",
  uniform: "All values in this range are equally likely.",
  weibull:
    "Shape below 1 gives a declining hazard. Above 1, the hazard grows over time.",
  exponential:
    "Use the mean time between independent events with a constant rate.",
  categorical:
    "One result per attempt. Enter the chance of each result. Fixed uses the most likely result, with ties going to the first.",
  empirical:
    "Paste observations separated by commas, spaces or new lines. Use a decimal point. Repeated values carry more weight.",
  poisson: "Draw whole counts, capped at 30 stops per roll.",
  binomial:
    "Each scheduled person has this chance of being absent for their entire shift.",
  bernoulli:
    "A failed dispatch delays the sample by the additional time below.",
};

const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumSignificantDigits: 5 });

// Sampling the same stream as the detailed editor also works for skewed
// and censored values, where the shape at zero can be significant.
function histogram(d: Distribution, bins: number) {
  const xs = (
    d.kind === "empirical"
      ? d.params.slice()
      : Array.from({ length: 512 }, (_, i) =>
          drawDistribution(d, i + 1, "preview"),
        )
  ).sort((a, b) => a - b);
  const min = xs[0],
    max = xs[xs.length - 1];
  const discrete = xs.every(Number.isInteger) && max - min < bins;
  const bars = Array<number>(
    discrete ? max - min + 1 : max === min ? 1 : bins,
  ).fill(0);
  for (const x of xs) {
    const index = discrete
      ? x - min
      : max === min
        ? 0
        : Math.min(
            bars.length - 1,
            Math.floor(((x - min) / (max - min)) * bars.length),
          );
    bars[index]++;
  }
  return { xs, bars };
}

function Bars({
  bars,
  mini,
  title,
}: {
  bars: number[];
  mini?: boolean;
  title: string;
}) {
  const peak = Math.max(...bars);
  return (
    <svg
      className={mini ? "ft-dist-mini" : undefined}
      viewBox={"0 0 " + bars.length * 10 + " 60"}
      preserveAspectRatio="none"
      role="img"
      aria-label={title}
    >
      {bars.map((n, i) => {
        const height = (58 * n) / peak;
        return (
          <rect
            key={i}
            x={i * 10 + (bars.length === 1 ? 4 : 0.6)}
            y={60 - height}
            width={bars.length === 1 ? 2 : 8.8}
            height={height}
          />
        );
      })}
    </svg>
  );
}

export const DistributionMini = memo(function DistributionMini({
  d,
}: {
  d: Distribution;
}) {
  const bars =
    d.kind === "categorical"
      ? d.params
      : d.kind === "bernoulli" || d.kind === "binomial"
        ? [100 - d.params[0], d.params[0]]
        : histogram(d, 12).bars;
  return <Bars bars={bars} mini title={distributionLabel(d)} />;
});

function Preview({
  d,
  unit,
  categories,
}: {
  d: Distribution;
  unit: string;
  categories?: string[];
}) {
  if (d.kind === "categorical")
    return (
      <div className="ft-dist-plot">
        {d.params.map((p, i) => (
          <div key={i}>
            <span>{categories?.[i]}</span>
            <b>{fmt(p)}%</b>
            <svg
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect width="100" height="8" fill="var(--line)" />
              <rect width={p} height="8" />
            </svg>
          </div>
        ))}
      </div>
    );
  if (d.kind === "bernoulli" || d.kind === "binomial") {
    const [chance, delay] = d.params;
    const absent = d.kind === "binomial";
    return (
      <div className="ft-dist-plot">
        <div>
          <span>
            {absent ? "Present" : "No failure"} · {fmt(100 - chance)}%
          </span>
          <b>
            {absent ? "Absent" : "+" + delay + " min"} · {fmt(chance)}%
          </b>
        </div>
        <svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
          <rect width="100" height="8" fill="var(--line)" />
          <rect x={100 - chance} width={chance} height="8" />
        </svg>
      </div>
    );
  }
  // Use the engine itself, including non-negative physical limits. Keep
  // observed frequencies exact when the editor contains measured samples.
  const observed = d.kind === "empirical";
  const { xs, bars } = histogram(d, 24);
  function quantile(q: number) {
    return fmt(xs[Math.ceil(xs.length * q) - 1]);
  }
  const title = observed ? xs.length + " observations" : "512 example draws";
  return (
    <div className="ft-dist-plot">
      <div>
        <span>{title}</span>
        <b>
          Median {quantile(0.5)} {unit}
        </b>
      </div>
      <Bars
        bars={bars}
        title={
          "Frequency from " +
          fmt(xs[0]) +
          " to " +
          fmt(xs[xs.length - 1]) +
          " " +
          unit
        }
      />
      <div>
        <span>
          P10 · {quantile(0.1)} {unit}
        </span>
        <span>
          P90 · {quantile(0.9)} {unit}
        </span>
      </div>
    </div>
  );
}

function fields(d: Distribution) {
  return d.kind === "empirical" ? [d.params.join(", ")] : d.params.map(String);
}

function Editor({
  label,
  domain,
  nominal,
  unit,
  value,
  inherited,
  resetLabel,
  sourceHint,
  onChange,
  mode,
  close,
  categories,
  rate,
}: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const initial = value ?? inherited ?? defaultDistribution(domain, nominal);
  const [kind, pick] = useState(initial.kind);
  const [values, set] = useState(() => fields(initial));
  const [origin, source] = useState(initial.origin);
  const [reset, revised] = useState(false);
  const [note, annotate] = useState(initial.note ?? "");
  const override = mode === "override";
  const binary = kind === "binomial" || kind === "bernoulli";
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  function revise(next: string[]) {
    if (!reset && initial.origin !== "assumption") {
      revised(true);
      if (origin === initial.origin) {
        source("assumption");
        if (note === initial.note) annotate("");
      }
    }
    set(next);
  }
  function choose(next: Distribution["kind"]) {
    const defaults =
      value?.kind === next ? value : defaultDistribution(domain, nominal, next);
    revise(fields(defaults));
    pick(next);
  }
  const params =
    kind === "empirical"
      ? values[0]
          .trim()
          .split(/[\s,;]+/)
          .filter(Boolean)
          .map(Number)
      : values.map((v) => (v.trim() ? Number(v) : NaN));
  const d: Distribution = {
    kind,
    params,
    origin,
    ...(note.trim() && { note: note.trim() }),
  };
  const issue = distributionIssue(d, domain);
  const kinds = kindsFor[domain];
  const remove = override ? "Use model" : (resetLabel ?? "Remove distribution");
  function finish(next?: Distribution) {
    close();
    onChange(next);
  }
  return (
    <dialog
      ref={dialog}
      className="ft-dist"
      aria-labelledby={title}
      onClick={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!issue) finish(d);
        }}
      >
        <header>
          <small>
            {override ? "Experiment only" : "Model default"}
            {domain === "absence"
              ? kind === "empirical"
                ? " · Per shift"
                : " · Per person and shift"
              : rate && " · " + rate}
            {!binary &&
              !categories &&
              " · Fixed value " + fmt(nominal) + " " + unit}
          </small>
          <h2 id={title}>{label}</h2>
          {sourceHint && <p>{sourceHint}</p>}
        </header>
        <div className="ft-dist-pair">
          <label>
            Distribution type
            <select
              aria-label="Distribution type"
              disabled={kinds.length === 1}
              value={kind}
              onChange={(e) => choose(e.target.value as Distribution["kind"])}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {kindLabels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Origin
            <select
              aria-label="Origin"
              value={origin}
              onChange={(e) => source(e.target.value as Distribution["origin"])}
            >
              {Object.entries(originLabels).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {reset && origin === "assumption" && (
          <p role="status">
            Edited parameters start as an assumption. Select the corresponding
            origin to confirm new evidence.
          </p>
        )}
        <p>
          {domain === "absence" && kind === "empirical"
            ? "Enter historical absence percentages separated by spaces or commas. A shift draws one rate. Each team randomly selects the nearest whole number of people who follow that rate. On a personal profile the rate sets that person’s chance of absence."
            : description[kind]}
        </p>
        <div className="ft-dist-fields">
          {(categories ?? parameterLabels[kind]).map((name, i) => {
            const suffix =
              !categories && name === "Shape"
                ? ""
                : binary
                  ? i
                    ? "min"
                    : "%"
                  : unit;
            return (
              <label key={i + name}>
                {name}
                {suffix && " · " + suffix}
                {kind === "empirical" ? (
                  <textarea
                    aria-label={name}
                    rows={3}
                    value={values[0]}
                    maxLength={observationLimit * 24}
                    onChange={(e) => revise([e.target.value])}
                  />
                ) : (
                  <input
                    aria-label={name}
                    type="number"
                    step="any"
                    value={values[i]}
                    onChange={(e) =>
                      revise(
                        values.map((v, j) => (i === j ? e.target.value : v)),
                      )
                    }
                  />
                )}
              </label>
            );
          })}
        </div>
        {issue ? (
          <p role="alert">{issue}</p>
        ) : (
          <Preview d={d} unit={unit} categories={categories} />
        )}
        {!issue && !binary && !categories && domain !== "absence" && (
          <p>Preview of inputs before operational limits and rounding.</p>
        )}
        <label>
          Source note · optional
          <input
            aria-label="Source note"
            placeholder="e.g. Shift log, May 2026 · 85 samples"
            maxLength={noteLimit}
            value={note}
            onChange={(e) => annotate(e.target.value)}
          />
        </label>
        <footer>
          {value && (override || !categories) && (
            <button
              type="button"
              className="ft-dist-remove"
              onClick={() => finish()}
            >
              {remove}
            </button>
          )}
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="ft-dist-save" disabled={!!issue}>
            {override ? "Apply override" : "Save distribution"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export function DistributionEditor(props: Props) {
  const { label, value, compact, mode } = props;
  const [host, mount] = useState<Element | null>(null);
  return (
    <>
      <button
        type="button"
        className="ft-dist-trigger"
        data-source-field={props.sourceField}
        data-set={!!value}
        data-compact={!!compact}
        aria-label={"Distribution · " + label}
        aria-haspopup="dialog"
        title={
          value
            ? distributionLabel(value) + " · " + originLabels[value.origin]
            : (props.sourceHint ?? "Set distribution")
        }
        onClick={(event) => {
          event.stopPropagation();
          mount(event.currentTarget.closest(".sb") ?? document.body);
        }}
      >
        <ChartSpline size={16} aria-hidden="true" />
        {!compact &&
          (mode === "override"
            ? "Edit"
            : value
              ? kindLabels[value.kind]
              : "Distribution")}
      </button>
      {host &&
        createPortal(<Editor {...props} close={() => mount(null)} />, host)}
    </>
  );
}
