"use client";
import { createContext, useContext, useState, useRef, useEffect } from "react";
import { useResearch } from "@/hooks/use-research";
import {
  parseFigure,
  figureCode,
  frequency,
  inRange,
  chartKinds,
  type ChartKind,
  type Figure,
  type PaperData,
} from "./paper";
import {
  X,
  Search,
  Check,
  ChartNoAxesCombined,
  ChartArea,
  ChartColumn,
} from "lucide-react";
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

type Series = PaperData["series"][number];
const colors = [
  "var(--primary)",
  "#e49b45",
  "#8285ee",
  "#d46496",
  "#49a2d9",
  "#88af42",
  "#cf6661",
  "#9e78ca",
  "#739db5",
  "#c6a431",
];
const names = {
  actual: "Reported",
  estimate: "Estimates",
  guidance: "Guidance",
  model: "Modeled",
};
type Source = keyof typeof names;
function source(key: string): Source {
  const label = key.split(":")[0];
  return label === "estimate" || label === "guidance" || label === "model"
    ? label
    : "actual";
}
function label(s: Series) {
  const kind = source(s.key);
  return kind === "actual" ? s.label : names[kind] + " · " + s.label;
}
export function PaperFigure({ raw }: { raw: string }) {
  const data = useContext(PaperContext),
    f = parseFigure(raw);
  const [open, setOpen] = useState(false);
  const [cursor, point] = useState<string>();
  if (!f)
    return (
      <span role="alert">
        Unsupported component. Edit the Markdown configuration.
      </span>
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
    .filter((day) => inRange(day, f))
    .sort()
    .slice(-(f.limit ?? 1300));
  if (!days.length)
    return (
      <p className="my-4 text-muted-foreground">
        No observations in this range.
      </p>
    );
  const visible = series.map((s) =>
    s.points.filter((p) => p.day >= days[0] && p.day <= days.at(-1)!),
  );
  const values = visible.flat().map((p) => +p.value);
  const type = f.type ?? (f.bars ? "bar" : "line");
  const lo = Math.min(...values, type === "line" ? Infinity : 0),
    hi = Math.max(...values, type === "line" ? -Infinity : 0);
  const t = (d: string) => Date.parse(d),
    span = t(days.at(-1)!) - t(days[0]);
  const x = (day: string) =>
    span ? 92 + (468 * (t(day) - t(days[0]))) / span : 326;
  const y = (v: number) =>
    hi === lo ? 115 : 195 - (164 * (v - lo)) / (hi - lo);
  const width = Math.min(24, 350 / days.length / series.length);
  const active = cursor && days.includes(cursor) ? cursor : null;
  const ticks = Array.from(
    new Set([
      lo,
      lo + (hi - lo) * 0.25,
      (lo + hi) / 2,
      hi - (hi - lo) * 0.25,
      hi,
    ]),
  );
  const dates =
    days.length > 4
      ? [days[0], days[Math.floor(days.length / 2)], days.at(-1)!]
      : [...new Set([days[0], days.at(-1)!])];
  return (
    <figure className="my-4 min-w-0 rounded-xl border bg-card/60 p-3 text-xs [overflow-wrap:anywhere] sm:p-4">
      <figcaption className="mb-2 text-base font-semibold">
        {f.title}{" "}
        <span className="ml-1 text-xs font-normal text-muted-foreground">
          {series[0].unit}
        </span>
      </figcaption>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {series.map((s, i) => (
          <span key={s.key}>
            <span style={{ color: colors[i] }}>● </span>
            {label(s)}
            {!visible[i].length ? " · No points in range" : ""}
          </span>
        ))}
      </div>
      <svg
        role="img"
        aria-label={f.title}
        viewBox="0 0 620 236"
        className="w-full text-[15px]"
        onPointerLeave={() => point(undefined)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const cx = ((e.clientX - rect.left) * 620) / rect.width;
          point(
            days.reduce((p, d) =>
              Math.abs(x(p) - cx) < Math.abs(x(d) - cx) ? p : d,
            ),
          );
        }}
      >
        {ticks.map((v) => (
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
          const dots = series[i].key.startsWith("fair:"),
            kind = source(series[i].key);
          const path = points
            .map((p) => x(p.day) + "," + y(+p.value))
            .join(" ");
          return (
            <g key={i} fill={colors[i]}>
              {!dots && type === "area" && points.length > 1 && (
                <polygon
                  points={
                    x(points[0].day) +
                    "," +
                    y(0) +
                    " " +
                    path +
                    " " +
                    x(points.at(-1)!.day) +
                    "," +
                    y(0)
                  }
                  opacity=".14"
                />
              )}
              {!dots && type !== "bar" && (
                <polyline
                  points={path}
                  fill="none"
                  stroke={colors[i]}
                  strokeDasharray={
                    kind === "actual"
                      ? undefined
                      : kind === "model"
                        ? "7 4"
                        : "3 4"
                  }
                  strokeWidth="2.5"
                />
              )}
              {points.map((p, j) => {
                const caption = (
                  <title>
                    {p.day + " · " + p.value + " " + series[i].unit}
                  </title>
                );
                return type === "bar" && !dots ? (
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
                    r={
                      dots || p.day === active
                        ? 6
                        : points.length > 40
                          ? 1.4
                          : 3.5
                    }
                  >
                    {caption}
                  </circle>
                );
              })}
            </g>
          );
        })}
        {active && (
          <path
            d={"M" + x(active) + " 24V200"}
            stroke="currentColor"
            strokeDasharray="3 4"
            opacity=".45"
          />
        )}
        {dates.map((day, i) => (
          <text
            key={day}
            x={i === 0 ? 78 : i === dates.length - 1 ? 590 : 324}
            y="222"
            textAnchor={
              i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle"
            }
            fill="currentColor"
          >
            {day}
          </text>
        ))}
      </svg>
      {active && (
        <div className="mb-2 rounded-lg bg-muted p-2 tabular-nums">
          {active}
          {visible.map((ps, i) =>
            ps
              .filter((p) => p.day === active)
              .map((p, j) => (
                <div key={j}>
                  {label(series[i])} ·{" "}
                  {Number(p.value).toLocaleString("en-US", {
                    maximumSignificantDigits: 10,
                  })}
                </div>
              )),
          )}
        </div>
      )}
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-muted-foreground">
          {data.ticker} · {data.revision_id ? "Archive" : "Known on"}{" "}
          {data.known_at.slice(0, 10)} · Values & sources
        </summary>
        {open && (
          <div className="max-h-56 overflow-auto">
            {visible.map((ps, i) => (
              <div key={i}>
                <strong>{label(series[i])}</strong>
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

type Tab = "Financials" | "Business units" | "Price & value";
const tabs: Tab[] = ["Financials", "Business units", "Price & value"];
const sources = Object.keys(names) as Source[];
const icons = { line: ChartNoAxesCombined, bar: ChartColumn, area: ChartArea };
const style =
  "flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted aria-pressed:bg-primary/15 aria-pressed:text-primary disabled:opacity-45";
function initialKeys(rows: Series[], group: string) {
  if (group === "price")
    return rows
      .filter((s) => s.key.startsWith("price:") || s.key.startsWith("fair:"))
      .slice(0, 2)
      .map((s) => s.key);
  const row =
    rows.find((s) => s.key.startsWith(group + ":REVENUE:")) ??
    rows.find((s) => frequency(s.key) === group);
  return row ? [row.key] : [];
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
  const first = initial ? frequency(initial.keys[0]) : "annual";
  const [group, pick] = useState(first),
    [keys, choose] = useState(initial?.keys ?? initialKeys(all, first));
  const [kind, panel] = useState<Source>(
    initial ? source(initial.keys[0]) : "actual",
  );
  const [title, rename] = useState(initial?.title ?? ""),
    [type, chart] = useState<ChartKind>(
      initial?.type ?? (initial?.bars ? "bar" : "line"),
    );
  const [query, filter] = useState("");
  const [from, start] = useState(initial?.from ?? ""),
    [to, end] = useState(initial?.to ?? "");
  const [limit, cap] = useState(initial?.limit);
  const tab: Tab =
    group === "price" ? tabs[2] : group === "segment" ? tabs[1] : tabs[0];
  const selected = keys.flatMap((key) => all.filter((s) => s.key === key));
  const unit = selected[0]?.unit;
  const options = all.filter((s) => frequency(s.key) === group);
  const shown = options.filter(
    (s) =>
      source(s.key) === kind &&
      (s.label + " " + s.unit)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const heading =
    title.trim() ||
    selected
      .map((s) => s.label.split(" · ")[0])
      .filter((s, i, rows) => rows.indexOf(s) === i)
      .join(" & ")
      .slice(0, 160);
  const f: Figure = {
    kind: "chart",
    keys,
    type,
    from: from || undefined,
    to: to || undefined,
    title: heading,
    limit,
  };
  const raw = figureCode(f);
  const warning =
    from && to && from > to
      ? "Choose an end date on or after the start date."
      : !keys.length
        ? "Choose at least one series."
        : keys.length !== selected.length
          ? "Remove unavailable series before updating."
          : selected.some((s) => s.unit !== unit)
            ? "Choose series with matching units."
            : selected.some((s) => !s.points.some((p) => inRange(p.day, f)))
              ? "A selected series has no data in this range. Adjust the dates or remove it."
              : "";
  function switchTo(next: string) {
    if (next === group) return;
    const defaults = initialKeys(all, next);
    pick(next);
    choose(defaults);
    panel(defaults.length ? source(defaults[0]) : "actual");
    filter("");
    rename("");
    start("");
    end("");
    cap(undefined);
  }
  function toggle(key: string) {
    choose(keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]);
  }
  return (
    <dialog
      ref={ref}
      aria-label="Chart builder"
      onCancel={close}
      className="m-auto max-h-[94dvh] w-[96vw] max-w-5xl overflow-y-auto rounded-2xl border bg-background text-sm text-foreground shadow-xl backdrop:bg-black/55"
    >
      <header className="flex items-center justify-between border-b px-5 py-3">
        <h2 className="text-lg font-semibold">
          {initial ? "Edit chart" : "Insert chart"}
        </h2>
        <button type="button" aria-label="Close chart builder" onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="flex gap-1 overflow-x-auto border-b p-2">
        {tabs.map((t, i) => (
          <button
            type="button"
            className={style}
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              if (tab !== t) switchTo(["annual", "segment", "price"][i]);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="grid gap-5 p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:p-5">
        <section className="min-w-0 space-y-3">
          {tab === tabs[0] && (
            <>
              <div className="flex rounded-xl border bg-card p-1">
                {["annual", "quarterly"].map((c) => (
                  <button
                    type="button"
                    key={c}
                    className={style + " flex-1 capitalize"}
                    aria-pressed={group === c}
                    onClick={() => switchTo(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {sources.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={style + " border"}
                    aria-pressed={kind === k}
                    onClick={() => {
                      panel(k);
                      filter("");
                    }}
                  >
                    {names[k]}{" "}
                    <span className="text-xs">
                      {options.filter((s) => source(s.key) === k).length}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          <label className="flex items-center gap-2 rounded-lg border bg-card px-3">
            <Search size={16} />
            <input
              aria-label="Find a metric"
              placeholder="Find a metric or source"
              className="min-w-0 flex-1 bg-transparent py-2.5"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          <div className="max-h-48 divide-y overflow-auto rounded-xl border md:max-h-72">
            {shown.map((s) => {
              const on = keys.includes(s.key),
                foreign = unit && unit !== s.unit;
              return (
                <button
                  type="button"
                  key={s.key}
                  aria-pressed={on}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-muted aria-pressed:bg-primary/5 disabled:opacity-50"
                  disabled={!on && (!!foreign || keys.length >= 10)}
                  onClick={() => toggle(s.key)}
                >
                  <span className="flex size-4 shrink-0 items-center justify-center rounded border">
                    {on && <Check size={14} className="text-primary" />}
                  </span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {s.label}
                    <span className="block text-xs text-muted-foreground">
                      {s.unit} · {s.points.length}{" "}
                      {s.points.length === 1 ? "point" : "points"}
                      {foreign ? " · Different unit" : ""}
                    </span>
                  </span>
                </button>
              );
            })}
            {!shown.length && (
              <p className="p-4 text-muted-foreground">
                {query
                  ? "No matching metrics."
                  : tab === tabs[0]
                    ? "No " +
                      group +
                      " " +
                      names[kind].toLowerCase() +
                      " data for this listing."
                    : "No verified data for this listing."}
              </p>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Compare up to 10 series in the same unit. Clear your selection to
            change units.
          </p>
        </section>
        <section className="min-w-0 space-y-3">
          <div className="flex items-center justify-between">
            <strong>Selected series · {keys.length}</strong>
            <button
              type="button"
              className="text-xs text-primary"
              onClick={() => choose([])}
            >
              Clear all
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {keys.map((key, i) => {
              const row = all.find((s) => s.key === key);
              const name = row ? label(row) : "Unavailable";
              return (
                <button
                  type="button"
                  key={key}
                  aria-label={"Remove " + name}
                  title={name}
                  onClick={() => toggle(key)}
                  className="flex max-w-full items-center gap-1.5 rounded-full border bg-card px-2.5 py-1.5 text-xs"
                >
                  <span style={{ color: colors[i] }}>●</span>
                  <span className="truncate">{name}</span>
                  <X size={13} className="shrink-0" />
                </button>
              );
            })}
          </div>
          <input
            aria-label="Figure title"
            className="w-full rounded-lg border bg-card p-2.5"
            placeholder={heading || "Chart title"}
            value={title}
            maxLength={160}
            onChange={(e) => rename(e.target.value)}
          />
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex rounded-lg border p-0.5">
              {chartKinds.map((k) => {
                const Icon = icons[k];
                return (
                  <button
                    key={k}
                    type="button"
                    className={style + " capitalize"}
                    aria-pressed={type === k}
                    onClick={() => chart(k)}
                  >
                    <Icon size={15} />
                    {k}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="py-2 text-xs text-primary"
              onClick={() => {
                start("");
                end("");
                cap(undefined);
              }}
            >
              All dates
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["From", "To"] as const).map((name, i) => (
              <label
                className="min-w-0 text-xs text-muted-foreground"
                key={name}
              >
                {name}
                <input
                  type="date"
                  className="mt-1 block w-full min-w-0 rounded-lg border bg-card p-2 text-sm text-foreground"
                  value={i ? to : from}
                  onChange={(e) => {
                    (i ? end : start)(e.target.value);
                    cap(undefined);
                  }}
                />
              </label>
            ))}
          </div>
          {limit && (
            <p className="text-xs">
              Last {limit} dates · Choose dates to replace this legacy range.
            </p>
          )}
          {warning && (
            <p role="status" className="text-sm text-muted-foreground">
              {warning}
            </p>
          )}
          {parseFigure(raw) && <PaperFigure raw={raw} />}
        </section>
      </div>
      <footer className="sticky bottom-0 flex justify-end gap-2 border-t bg-background px-5 py-3">
        <Button type="button" variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!!warning || !parseFigure(raw)}
          onClick={() => insert(raw)}
        >
          {initial ? "Update" : "Insert"}
        </Button>
      </footer>
    </dialog>
  );
}
