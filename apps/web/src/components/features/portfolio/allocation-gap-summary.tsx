import { formatPercent } from "@/lib/display";
import {
  allocationKind,
  allocationLabels,
  formatGap,
  type AllocationWeights,
  type AllocationFilter,
} from "./allocation-review";

export function GapFilter({
  value,
  onChange,
}: {
  value: AllocationFilter;
  onChange: (next: AllocationFilter) => void;
}) {
  return (
    <label className="grid gap-1 text-xs font-medium">
      Allocation signal
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as AllocationFilter)}
        className="min-h-10 rounded-md border bg-card px-2 text-sm"
      >
        <option value="all">All signals</option>
        {Object.entries(allocationLabels).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AllocationGapSummary({
  weights,
}: {
  weights: AllocationWeights;
}) {
  const kind = allocationKind(weights);
  const known = kind !== "no-target" && kind !== "unavailable";
  const style =
    kind === "add"
      ? "bg-primary/10 text-primary"
      : kind === "exit" || kind === "trim"
        ? "bg-warning/10 text-warning"
        : "bg-muted text-muted-foreground";
  return (
    <div
      className="min-w-0 space-y-1.5 text-sm"
      title={`Exact current weight ${weights.actual ?? "unavailable"}. Target ${weights.target ?? "unavailable"}. Gap ${weights.gap ?? "unavailable"}.`}
    >
      <span
        className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${style}`}
      >
        {allocationLabels[kind]}
      </span>
      <p className="text-xs text-muted-foreground tabular-nums">
        Current {formatPercent(weights.actual, 2, "Unavailable")} · Target{" "}
        {formatPercent(weights.target, 2, "No target")}
      </p>
      {known && (
        <p className="text-xs font-medium tabular-nums">
          Gap {formatGap(weights.gap)}
        </p>
      )}
    </div>
  );
}
