import { dateOnly, dateTime } from "@/lib/display";

type Snapshot = {
  id: string;
  date: string;
  values: { label: string; value: string }[];
};

/** A single valuation date can contain separate revisions with different values. */
export function ModelHistorySnapshot({ snapshots }: { snapshots: Snapshot[] }) {
  return (
    <div aria-label="Dated model comparison" className="space-y-4">
      {snapshots.map((snapshot) => (
        <div key={snapshot.id}>
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            {snapshots.length === 1
              ? dateOnly(snapshot.date)
              : dateTime(snapshot.date)}
          </p>
          <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-flow-col sm:auto-cols-fr">
            {snapshot.values.map(({ label, value }) => (
              <div
                key={label}
                className="flex min-w-0 items-baseline justify-between gap-3 bg-muted/60 px-3 py-3 sm:block"
              >
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums sm:mt-1">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
