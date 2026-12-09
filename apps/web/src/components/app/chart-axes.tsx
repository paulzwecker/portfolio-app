import { dateOnly } from "@/lib/display";

export function chartBounds(values: number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? Math.abs(max) * 0.1 || 1 : (max - min) * 0.12;
  return { low: min - pad, high: max + pad };
}

/** Calendar endpoints are UTC so a market date remains the same in every time zone. */
export function ChartAxes({
  width,
  height,
  left,
  right,
  top,
  bottom,
  low,
  high,
  start,
  end,
  unit,
  percent = false,
  periodTicks,
}: {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  low: number;
  high: number;
  start: number;
  end: number;
  unit: string;
  percent?: boolean;
  periodTicks?: { time: number; label: string; alignedAt?: number }[];
}) {
  const sameDate =
    dateOnly(new Date(start).toISOString()) ===
    dateOnly(new Date(end).toISOString());
  const magnitude = Math.max(Math.abs(high), Math.abs(low));
  const compact = magnitude >= 10000;
  const scale = compact
    ? 1000 ** Math.min(4, Math.floor(Math.log10(magnitude) / 3))
    : 1;
  const axis = new Intl.NumberFormat("en", {
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: Math.min(
      8,
      Math.max(1, 2 - Math.floor(Math.log10((high - low) / scale))),
    ),
  });
  const spanDays = (end - start) / 86400000;
  const intervals = Math.max(
    1,
    Math.min(4, Math.floor((width - left - right) / 112), Math.floor(spanDays)),
  );
  return (
    <g className="fill-muted-foreground text-[11px] tabular-nums">
      <text x={left} y={14} className="font-medium">
        {unit}
      </text>
      {[0, 1, 2, 3].map((index) => {
        const fraction = index / 3;
        const y = top + (height - top - bottom) * fraction;
        return (
          <g key={index}>
            <line
              x1={left}
              x2={width - right}
              y1={y}
              y2={y}
              className="stroke-border"
              strokeDasharray={index === 3 ? undefined : "3 5"}
            />
            <text x={left - 8} y={y + 4} textAnchor="end">
              {axis.format(high - fraction * (high - low))}
              {percent ? "%" : ""}
            </text>
          </g>
        );
      })}
      {periodTicks ? (
        periodTicks.map(({ time, label, alignedAt }, index) => (
          <text
            key={time}
            x={
              alignedAt ??
              left +
                (sameDate ? 0.5 : (time - start) / (end - start)) *
                  (width - left - right)
            }
            y={height - 8}
            textAnchor={
              alignedAt !== undefined || periodTicks.length === 1
                ? "middle"
                : index === 0
                  ? "start"
                  : index === periodTicks.length - 1
                    ? "end"
                    : "middle"
            }
          >
            {label}
          </text>
        ))
      ) : (
        <>
          <text
            x={sameDate ? (left + width - right) / 2 : left}
            y={height - 8}
            textAnchor={sameDate ? "middle" : "start"}
          >
            {dateOnly(new Date(start).toISOString())}
          </text>
          {!sameDate &&
            Array.from({ length: intervals - 1 }, (_, i) => {
              const fraction = (i + 1) / intervals;
              const x = left + (width - left - right) * fraction;
              const time = new Date(start + (end - start) * fraction);
              return (
                <g key={i}>
                  <line
                    x1={x}
                    x2={x}
                    y1={height - bottom}
                    y2={height - bottom + 4}
                    className="stroke-border"
                  />
                  <text x={x} y={height - 8} textAnchor="middle">
                    {time.toLocaleDateString("en", {
                      month: "short",
                      ...(spanDays > 365
                        ? { year: "2-digit" }
                        : { day: "numeric" }),
                      timeZone: "UTC",
                    })}
                  </text>
                </g>
              );
            })}
          {!sameDate && (
            <text x={width - right} y={height - 8} textAnchor="end">
              {dateOnly(new Date(end).toISOString())}
            </text>
          )}
        </>
      )}
    </g>
  );
}
