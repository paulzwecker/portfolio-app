"use client";
import { createContext, useContext, useState, useRef, useEffect } from "react";
import { useResearch } from "@/hooks/use-research";
import { parseFigure, figureCode, type Figure, type PaperData } from "./paper";
import { Button } from "@/components/ui/button";
export const PaperContext = createContext<PaperData | undefined>(undefined);
export function isPaperData(value: unknown): value is PaperData {
  const d = value as PaperData;
  return (
    !!d &&
    typeof d.ticker === "string" &&
    typeof d.known_at === "string" &&
    Array.isArray(d.models) &&
    d.models.every(
      (m) =>
        m &&
        typeof m.id === "string" &&
        typeof m.revision === "string" &&
        typeof m.rationale === "string" &&
        typeof m.recorded === "string",
    ) &&
    Array.isArray(d.series) &&
    d.series.every(
      (s) =>
        s &&
        typeof s.key === "string" &&
        typeof s.label === "string" &&
        typeof s.unit === "string" &&
        Array.isArray(s.points) &&
        s.points.length > 0 &&
        s.points.every(
          (p) =>
            p &&
            Number.isFinite(Date.parse(p.day)) &&
            typeof p.value === "string" &&
            Number.isFinite(+p.value) &&
            typeof p.source === "string",
        ),
    )
  );
}
export function usePaperData(
  company: string,
  listing: string,
  revision?: string,
) {
  const result = useResearch(
    "companies/" +
      company +
      "/paper-data/" +
      listing +
      (revision ? "?revision_id=" + revision : ""),
    isPaperData,
    0,
    !!listing,
  );
  const d = result.data;
  return {
    ...result,
    data:
      d &&
      d.company_id === company &&
      d.listing_id === listing &&
      d.revision_id === (revision ?? null)
        ? d
        : undefined,
  };
}
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const colors = ["var(--primary)", "var(--warning)"];
export function PaperFigure({ raw }: { raw: string }) {
  const data = useContext(PaperContext),
    f = parseFigure(raw);
  const [open, setOpen] = useState(false);
  if (!f)
    return (
      <span role="alert">
        Invalid component. Edit the Markdown configuration.
      </span>
    );
  if (f.kind === "flow")
    return (
      <figure className="my-5 rounded-xl border p-4 text-center text-sm">
        <figcaption className="mb-3 font-semibold">{f.title}</figcaption>
        {f.steps.slice(0, 2).map((s, i) => (
          <div key={i}>
            <div className="mx-auto max-w-sm rounded-lg border bg-muted p-3">
              {s}
            </div>
            ↓
          </div>
        ))}
        <div className="grid grid-cols-2 gap-3">
          {f.steps.slice(2).map((s, i) => (
            <div key={i} className="rounded-lg border p-3">
              <strong className={i ? "text-warning" : "text-primary"}>
                {i ? "No" : "Yes"}
              </strong>
              <br />
              {s}
            </div>
          ))}
        </div>
      </figure>
    );
  const series = f.keys.flatMap(
    (key) => data?.series.filter((s) => s.key === key) ?? [],
  );
  if (
    !data ||
    series.length !== f.keys.length ||
    series.some((s) => s.unit !== series[0].unit)
  )
    return (
      <p className="my-3 rounded-lg border p-4 text-muted-foreground">
        {f.title} · No matching series for this listing and date.
      </p>
    );
  const days = [...new Set(series.flatMap((s) => s.points.map((p) => p.day)))]
    .sort()
    .slice(-(f.limit ?? 1300));
  const visible = series.map((s) => s.points.filter((p) => p.day >= days[0]));
  const values = visible.flat().map((p) => +p.value);
  const lo = Math.min(...values, f.bars ? 0 : Infinity),
    hi = Math.max(...values, f.bars ? 0 : -Infinity);
  const t = (d: string) => Date.parse(d),
    span = t(days.at(-1)!) - t(days[0]);
  const x = (day: string) =>
    span ? 88 + (480 * (t(day) - t(days[0]))) / span : 328;
  const y = (v: number) =>
    hi === lo ? 102 : 182 - (156 * (v - lo)) / (hi - lo);
  const width = Math.min(22, 340 / days.length / series.length);
  return (
    <figure className="my-6 rounded-xl border bg-card/60 p-3 text-xs sm:p-5">
      <figcaption className="mb-2 text-base font-semibold">
        {f.title}
      </figcaption>
      <div className="flex flex-wrap gap-3">
        {series.map((s, i) => (
          <span key={s.key} style={{ color: colors[i] }}>
            ● {s.label} · {s.unit}
            {!visible[i].length ? " · No points in range" : ""}
          </span>
        ))}
      </div>
      <svg
        role="img"
        aria-label={f.title}
        viewBox="0 0 620 228"
        className="w-full text-[15px]"
      >
        {Array.from(new Set([lo, (lo + hi) / 2, hi])).map((v) => (
          <g key={v}>
            <path
              d={"M72 " + y(v) + "H596"}
              stroke="currentColor"
              opacity=".14"
            />
            <text x="64" y={y(v) + 5} textAnchor="end" fill="currentColor">
              {compact.format(v)}
            </text>
          </g>
        ))}
        {visible.map((points, i) => {
          const dots = series[i].key.startsWith("fair:");
          return (
            <g key={i} fill={colors[i]}>
              {!dots && !f.bars && (
                <polyline
                  points={points
                    .map((p) => x(p.day) + "," + y(+p.value))
                    .join(" ")}
                  fill="none"
                  stroke={colors[i]}
                  strokeWidth="2.5"
                />
              )}
              {points.map((p, j) => {
                const caption = (
                  <title>
                    {p.day + " · " + p.value + " " + series[i].unit}
                  </title>
                );
                return f.bars && !dots ? (
                  <rect
                    key={j}
                    x={x(p.day) + width * (i - series.length / 2)}
                    y={Math.min(y(0), y(+p.value))}
                    width={width}
                    height={Math.abs(y(+p.value) - y(0))}
                  >
                    {caption}
                  </rect>
                ) : (
                  <circle
                    key={j}
                    cx={x(p.day)}
                    cy={y(+p.value)}
                    r={dots ? 6 : points.length > 40 ? 1.4 : 3.5}
                  >
                    {caption}
                  </circle>
                );
              })}
            </g>
          );
        })}
        {[...new Set([days[0], days.at(-1)!])].map((day, i) => (
          <text
            key={day}
            x={i ? 594 : 72}
            y="216"
            textAnchor={i ? "end" : "start"}
            fill="currentColor"
          >
            {day}
          </text>
        ))}
      </svg>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-muted-foreground">
          {data.ticker} · {data.revision_id ? "Archive" : "Data through"}{" "}
          {data.known_at.slice(0, 10)} · Values & sources
        </summary>
        {open && (
          <div className="max-h-56 overflow-auto">
            {visible.map((ps, i) => (
              <div key={i}>
                <strong>{series[i].label}</strong>
                {ps.toReversed().map((p, j) => (
                  <div key={j} className="border-t py-1">
                    {p.day} · {p.value} {series[i].unit} · {p.source}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </details>
    </figure>
  );
}
export function FigurePicker({
  insert,
  close,
  initial,
}: {
  insert: (raw: string) => void;
  close: () => void;
  initial?: Figure | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const data = useContext(PaperContext);
  const all = data?.series ?? [];
  const chart = initial?.kind === "chart" ? initial : null;
  const [kind, pick] = useState(
    initial?.kind === "flow"
      ? "flow"
      : (chart?.keys[0].split(":")[0] ?? "annual"),
  );
  const [key, choose] = useState(chart?.keys[0] ?? ""),
    [other, compare] = useState(chart?.keys[1] ?? "");
  const [title, rename] = useState(initial?.title ?? ""),
    [bars, toggle] = useState(!!chart?.bars),
    [limit, range] = useState(chart?.limit ?? 1300);
  const [steps, edit] = useState(
    initial?.kind === "flow" ? initial.steps : ["", "", "", ""],
  );
  const options = all.filter((s) => s.key.startsWith(kind + ":"));
  const first = options.find((s) => s.key === key) ?? options[0];
  const alternatives = all.filter(
    (s) =>
      s.key !== first?.key &&
      s.unit === first?.unit &&
      s.key.startsWith((kind === "price" ? "fair" : kind) + ":"),
  );
  const second =
    alternatives.find((s) => s.key === other) ??
    (!other && kind === "price" ? alternatives[0] : undefined);
  const heading =
    title.trim() ||
    (kind === "flow"
      ? "Decision path"
      : second
        ? first.label + " vs. " + second.label
        : (first?.label ?? ""));
  const raw = figureCode(
    kind === "flow"
      ? { kind, title: heading, steps }
      : {
          kind: "chart",
          title: heading,
          keys: [first?.key, second?.key].filter((k) => k !== undefined),
          bars,
          limit,
        },
  );
  return (
    <dialog
      ref={ref}
      onCancel={close}
      className="m-auto max-h-[90dvh] w-[94vw] max-w-xl space-y-3 overflow-auto rounded-xl border bg-background p-5 text-sm text-foreground backdrop:bg-black/50 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:bg-card [&_select]:p-2 [&_input]:rounded-lg [&_input]:border [&_input]:bg-card [&_input]:p-2"
    >
      <h3 className="text-lg font-semibold">
        {initial ? "Edit" : "Insert"} component
      </h3>
      <select
        aria-label="Component"
        value={kind}
        onChange={(e) => {
          pick(e.target.value);
          choose("");
          compare("");
          rename("");
          range(1300);
          toggle(false);
        }}
      >
        <option value="annual">Annual financials</option>
        <option value="segment">Operating KPIs & business units</option>
        <option value="price">Price & fair value</option>
        <option value="flow">Decision flow</option>
      </select>
      <input
        aria-label="Figure title"
        className="w-full"
        maxLength={160}
        placeholder={heading || "Figure title"}
        value={title}
        onChange={(e) => rename(e.target.value)}
      />
      {kind === "flow" ? (
        steps.map((s, i) => (
          <input
            key={i}
            className="w-full"
            placeholder={
              ["Observation", "Decision question", "If yes", "If no"][i]
            }
            value={s}
            maxLength={200}
            onChange={(e) =>
              edit(steps.map((v, j) => (i === j ? e.target.value : v)))
            }
          />
        ))
      ) : !first ? (
        <p>No verified series available for this selection.</p>
      ) : (
        <>
          <select
            aria-label="Data series"
            value={first.key}
            onChange={(e) => {
              choose(e.target.value);
              compare("");
            }}
          >
            {options.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label} · {s.unit}
              </option>
            ))}
          </select>
          <select
            aria-label="Compare with"
            value={second?.key ?? "none"}
            onChange={(e) => compare(e.target.value)}
          >
            <option value="none">No comparison</option>
            {alternatives.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <label>
            Last{" "}
            <input
              className="w-24"
              type="number"
              min={1}
              max={1300}
              value={limit}
              onChange={(e) => range(+e.target.value)}
            />{" "}
            dates
          </label>{" "}
          <label>
            <input
              type="checkbox"
              checked={bars}
              onChange={(e) => toggle(e.target.checked)}
            />{" "}
            Bars
          </label>
        </>
      )}
      {parseFigure(raw) && <PaperFigure raw={raw} />}
      <div className="flex gap-2">
        <Button
          type="button"
          disabled={!parseFigure(raw)}
          onClick={() => insert(raw)}
        >
          {initial ? "Update" : "Insert"}
        </Button>
        <Button type="button" variant="ghost" onClick={close}>
          Cancel
        </Button>
      </div>
    </dialog>
  );
}
