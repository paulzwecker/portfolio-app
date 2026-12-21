type Metric = { label: string; value: string; note: string };

export function Metrics({ items }: { items: Metric[] }) {
  return (
    <dl className="sm:grid sm:grid-cols-3 sm:gap-3 max-sm:divide-y max-sm:rounded-xl max-sm:border max-sm:bg-card max-sm:px-3">
      {items.map(({ label, value, note }) => (
        <div
          key={label}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2 sm:grid-cols-1 sm:content-start sm:gap-1.5 sm:rounded-xl sm:border sm:bg-card sm:p-4"
        >
          <dt className="text-xs font-medium sm:text-sm sm:tracking-tight sm:text-muted-foreground">
            {label}
          </dt>
          <dd className="font-semibold tabular-nums max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 sm:text-2xl sm:tracking-tight wrap-anywhere">
            {value}
          </dd>
          <dd className="text-xs text-muted-foreground wrap-anywhere sm:leading-5">
            {note}
          </dd>
        </div>
      ))}
    </dl>
  );
}
