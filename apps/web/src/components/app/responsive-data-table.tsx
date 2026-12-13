import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ResponsiveColumn<T> = {
  id: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
  mobileClassName?: string;
};

export function ResponsiveDataTable<T>({
  caption,
  columns,
  rows,
  getRowKey,
  getRowProps,
  className,
  mobileSummary,
  mobileDetailsLabel = "Row details",
}: {
  caption: string;
  columns: ResponsiveColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  getRowProps?: (row: T) => HTMLAttributes<HTMLElement>;
  className?: string;
  mobileSummary?: readonly string[];
  mobileDetailsLabel?: string;
}) {
  const primary = columns[0];
  const secondary = columns.slice(1);
  const summary = mobileSummary
    ? secondary.filter((column) => mobileSummary.includes(column.id))
    : secondary;
  const details = mobileSummary
    ? secondary.filter((column) => !mobileSummary.includes(column.id))
    : [];

  function mobileField(column: ResponsiveColumn<T>, row: T) {
    return (
      <div key={column.id} className={cn("min-w-0", column.mobileClassName)}>
        <dt className="break-words text-xs leading-5 text-muted-foreground">
          {column.header}
        </dt>
        <dd className="min-w-0 break-words font-medium tabular-nums">
          {column.render(row)}
        </dd>
      </div>
    );
  }

  return (
    <div className={cn("@container/table min-w-0", className)}>
      <div className="hidden overflow-x-auto rounded-xl border bg-card @min-[44rem]/table:block">
        <table className="w-full table-fixed text-left text-sm tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b bg-muted/70 text-xs text-muted-foreground">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={cn("px-3.5 py-3 font-semibold", column.className)}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr
                key={getRowKey(row)}
                {...getRowProps?.(row)}
                className="align-middle transition-colors hover:bg-muted/45 focus-within:bg-muted/45"
              >
                {columns.map((column) => (
                  <td
                    key={column.id}
                    className={cn(
                      "break-words px-3.5 py-3.5",
                      column.className,
                    )}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        className="divide-y overflow-hidden rounded-xl border bg-card empty:hidden @min-[44rem]/table:hidden"
        aria-label={`${caption}, mobile view`}
      >
        {rows.map((row) => (
          <div
            key={getRowKey(row)}
            {...getRowProps?.(row)}
            className="space-y-2 px-4 py-3.5"
          >
            <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {primary && (
                <div className="col-span-2 min-w-0">
                  <dt className="sr-only">{primary.header}</dt>
                  <dd className="break-words font-semibold">
                    {primary.render(row)}
                  </dd>
                </div>
              )}
              {summary.map((column) => mobileField(column, row))}
            </dl>
            {details.length > 0 && (
              <details>
                <summary className="cursor-pointer py-1 text-xs font-medium text-primary">
                  {mobileDetailsLabel}
                </summary>
                <dl className="mt-1 grid grid-cols-2 gap-3 border-t pt-2 text-sm">
                  {details.map((column) => mobileField(column, row))}
                </dl>
              </details>
            )}
          </div>
        ))}
      </div>
      {rows.length === 0 && (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          No rows available for {caption.toLowerCase()}.
        </p>
      )}
    </div>
  );
}
