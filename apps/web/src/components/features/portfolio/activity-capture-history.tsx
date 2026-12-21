"use client";

import type { components } from "@portfolio/contracts";
import { MaskedValue } from "@/components/app/masked-value";
import { calendarDate, pct } from "./visitor/format";
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/app/page-section";
import { useResearch } from "@/hooks/use-research";
import { isActivityDraft } from "@/lib/activity-capture-contracts";
import { dateOnly, dateTime, quantity } from "@/lib/display";
import {
  isTransactionDetail,
  transactionKinds,
  type Transaction,
  type TransactionDetail,
  type TransactionAudit,
} from "@/lib/transaction-history";
import { CashEffect } from "./activity-capture-receipt";
import { TransactionEditor } from "./transaction-editor";
import { TransactionFields } from "./transaction-fields";
import { cn } from "@/lib/utils";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "./portfolio-table";
import { useTransactionHistory } from "./use-transaction-history";
import { usePortfolioSession } from "./portfolio-session";

function sourceLabel(row: Transaction) {
  if (row.source === "PARQET_EXPORT") return "Parqet export";
  if (row.source === "IMPORTED") return "Imported history";
  if (row.source === "LEDGER") return "Reconciled ledger";
  return isActivityDraft(row.draft) && row.draft.source_method === "MANUAL"
    ? "Manual entry"
    : "Broker screenshot";
}

function CorrectionHistory({
  title,
  audit,
  listing,
}: {
  title: string;
  audit: TransactionAudit;
  listing: Transaction["listing"];
}) {
  return (
    <details className="rounded-lg border bg-background px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">
        {title} · {audit.revisions.length}
      </summary>
      <div className="mt-3 space-y-3">
        {audit.revisions
          .slice()
          .reverse()
          .map((revision) => (
            <details key={revision.revision} className="border-t pt-2">
              <summary className="cursor-pointer text-sm">
                <strong>Revision {revision.revision}</strong> ·{" "}
                {dateTime(revision.recorded_at)}
                <span className="mt-1 block break-words text-muted-foreground">
                  {revision.reason}
                </span>
              </summary>
              <div className="mt-2">
                <TransactionFields draft={revision.draft} listing={listing} />
              </div>
            </details>
          ))}
        <details className="border-t pt-2">
          <summary className="cursor-pointer text-sm font-medium">
            Original transaction
          </summary>
          <div className="mt-2">
            <TransactionFields draft={audit.original} listing={listing} />
          </div>
        </details>
      </div>
    </details>
  );
}

function TransactionInspection({
  row,
  onSaved,
}: {
  row: Transaction;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState<TransactionDetail | null>(null);
  const [saved, setSaved] = useState(false);
  const receipt = useResearch(
    "portfolios/" + row.portfolio_id + "/transactions/" + row.id,
    isTransactionDetail,
  );
  const data = receipt.data;
  function refresh() {
    setEditing(null);
    receipt.retry();
  }
  if (receipt.error)
    return (
      <div className="space-y-2 p-4">
        <p role="alert" className="text-sm">
          Transaction details could not be loaded.
        </p>
        <Button variant="outline" size="sm" onClick={refresh}>
          Retry details
        </Button>
      </div>
    );
  if (!data)
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        Loading transaction…
      </p>
    );
  return (
    <div className="space-y-4 border-t bg-muted/25 px-4 py-4">
      {saved && (
        <p role="status" className="text-sm font-medium text-primary">
          Correction saved · Revision {data.revision}
        </p>
      )}
      {editing ? (
        <TransactionEditor
          key={editing.version_sha256}
          transaction={editing}
          onCancel={() => setEditing(null)}
          onReload={refresh}
          onSaved={() => {
            setSaved(true);
            refresh();
            onSaved();
          }}
        />
      ) : (
        <>
          <TransactionFields draft={data.draft} listing={data.listing} />
          {data.cash_effect !== null && data.draft.currency && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              Cash effect{" "}
              <CashEffect
                value={data.cash_effect}
                currency={data.draft.currency}
              />
            </p>
          )}
          {data.source_superseded ? (
            <p className="text-sm text-muted-foreground">
              Source superseded. This historical version is excluded from
              current performance.
            </p>
          ) : data.source === "LEDGER" ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Review a replacement ledger with the corrected booking and its
                matching balances.
              </p>
              <Button size="sm" variant="outline" asChild>
                <Link
                  href={
                    "/portfolio/ledger?portfolio=" +
                    row.portfolio_id +
                    "#ledger-candidates"
                  }
                >
                  Open ledger correction
                </Link>
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSaved(false);
                setEditing(data);
              }}
            >
              <Pencil aria-hidden="true" />
              Edit transaction
            </Button>
          )}
          {data.revisions.length > 0 && (
            <CorrectionHistory
              title="Correction history"
              audit={data}
              listing={data.listing}
            />
          )}
          {data.capture_history && (
            <CorrectionHistory
              title="Booking before reconciliation"
              audit={data.capture_history}
              listing={data.listing}
            />
          )}
        </>
      )}
    </div>
  );
}

const defaults = ["time", "type", "security", "volume", "fees", "taxes"];

function security(row: Transaction) {
  return row.listing?.ticker ?? ("isin" in row.draft ? row.draft.isin : null);
}

function cashAmount(amount: string, row: Transaction) {
  return row.draft.currency
    ? `${quantity(amount)} ${row.draft.currency}`
    : quantity(amount);
}

const bookingCurrency = (row: Transaction) => row.draft.currency ?? null;

const transactionColumns: TableColumn<Transaction>[] = [
  {
    id: "time",
    label: "Booking date",
    kind: "date",
    title:
      "Booking date and source time, when available. Filter by booking date.",
    read: (row) => row.draft.booking_date,
    sortValue: (row) =>
      `${row.draft.booking_date} ${row.effective_at ? new Date(row.effective_at).toISOString() : ""}`,
    display: (value) => dateOnly(value),
  },
  {
    id: "type",
    label: "Type",
    kind: "category",
    align: "left",
    read: (row) => transactionKinds[row.draft.kind],
  },
  {
    id: "security",
    label: "Security",
    kind: "text",
    align: "left",
    read: security,
    title: "Ticker for the booked listing, or the source ISIN if unresolved.",
  },
  {
    id: "volume",
    label: "Cash effect",
    kind: "number",
    title: "Signed net movement in the booking currency.",
    currency: bookingCurrency,
    read: (row) => (row.draft.currency ? row.cash_effect : null),
  },
  {
    id: "gross",
    label: "Gross amount",
    kind: "number",
    title: "Gross amount before fees and taxes, where recorded.",
    currency: bookingCurrency,
    read: ({ draft }) =>
      "gross_cash" in draft ? (draft.gross_cash ?? null) : null,
    display: cashAmount,
  },
  {
    id: "fees",
    label: "Fees",
    kind: "number",
    title: "Recorded fees in the booking currency.",
    currency: bookingCurrency,
    read: ({ draft }) =>
      draft.kind === "FEE"
        ? (draft.amount ?? null)
        : "fees" in draft
          ? (draft.fees ?? null)
          : null,
    display: cashAmount,
  },
  {
    id: "taxes",
    label: "Taxes",
    kind: "number",
    title: "Recorded taxes in the booking currency.",
    currency: bookingCurrency,
    read: ({ draft }) =>
      draft.kind === "TAX"
        ? (draft.amount ?? null)
        : "taxes" in draft
          ? (draft.taxes ?? null)
          : null,
    display: cashAmount,
  },
  {
    id: "currency",
    label: "Currency",
    kind: "category",
    read: ({ draft }) => draft.currency ?? null,
  },
];

type Month = components["schemas"]["VisitorActivity"];
type HistoryEntry = Transaction | Month;

// The same columns render sanitized monthly groups. There is deliberately no
// security identifier, day, receipt or amount associated with a public row.
const columns: TableColumn<HistoryEntry>[] = transactionColumns.map((c) => ({
  id: c.id,
  label: c.label,
  kind: c.kind,
  title: c.title,
  align: c.align,
  read: (row) =>
    "draft" in row
      ? c.read(row)
      : c.id === "time"
        ? row.month
        : c.id === "type"
          ? transactionKinds[row.kind]
          : null,
  sortValue: c.sortValue
    ? (row) => ("draft" in row ? c.sortValue!(row) : row.month)
    : undefined,
  currency: c.currency
    ? (row) => ("draft" in row ? c.currency!(row) : null)
    : undefined,
  display: c.display
    ? (val, row) =>
        "draft" in row ? c.display!(val, row) : calendarDate(row.month, true)
    : undefined,
}));
const monthlyColumns: TableColumn<HistoryEntry>[] = [
  ...columns.map((c) =>
    c.id === "time"
      ? { ...c, kind: "text" as const, label: "Month", title: "Booking month" }
      : c,
  ),
  {
    id: "share",
    label: "Share of bookings",
    kind: "number",
    read: (row) => ("month" in row ? row.share : null),
    display: (val) => pct(val),
  },
];

function TransactionRow({
  row,
  columns,
  expanded,
  onToggle,
  onSaved,
}: {
  row: HistoryEntry;
  columns: TableColumn<HistoryEntry>[];
  expanded: boolean;
  onToggle: () => void;
  onSaved: () => void;
}) {
  const identity = "draft" in row ? security(row) : null;
  const title =
    transactionKinds["draft" in row ? row.draft.kind : row.kind] +
    (identity ? ` · ${identity}` : "");
  const bookingDate =
    "draft" in row
      ? dateOnly(row.draft.booking_date)
      : calendarDate(row.month, true);
  const detailsId = "draft" in row ? `transaction-${row.id}` : undefined;
  return (
    <>
      <tr className={cn("hover:bg-muted/20", expanded && "bg-muted/25")}>
        <th
          scope="row"
          className="sticky left-0 z-[1] w-28 min-w-28 border-b bg-card p-0 text-left @min-[42rem]/portfolio-table:w-40"
        >
          {"draft" in row ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={detailsId}
              aria-label={`Inspect ${title}, ${bookingDate}`}
              onClick={onToggle}
              className="flex min-h-14 w-full items-center gap-2 whitespace-nowrap px-2.5 py-2 text-left hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring @min-[42rem]/portfolio-table:px-3"
            >
              <ChevronDown
                className={cn(
                  "size-3.5 shrink-0 text-muted-foreground transition-transform",
                  expanded && "rotate-180",
                )}
                aria-hidden="true"
              />
              <span className="text-sm font-semibold tabular-nums">
                {bookingDate}
                {row.effective_at && (
                  <time
                    dateTime={row.effective_at}
                    title={dateTime(row.effective_at)}
                    className="block text-xs font-normal text-muted-foreground"
                  >
                    {new Date(row.effective_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZoneName: "short",
                    })}
                  </time>
                )}
              </span>
            </button>
          ) : (
            <span className="block p-3">{bookingDate}</span>
          )}
        </th>
        {columns.slice(1).map((column) => {
          const value = column.read(row);
          return (
            <td
              key={column.id}
              className={cn(
                "relative border-b px-2.5 py-2 text-sm whitespace-nowrap tabular-nums @min-[42rem]/portfolio-table:px-3",
                column.align === "left" ? "text-left" : "text-right",
                value === null && "text-muted-foreground",
                column.id === "volume" && "font-semibold",
              )}
            >
              {!("draft" in row) && value === null ? (
                <MaskedValue label="Private transaction detail" />
              ) : value === null ? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">Unavailable</span>
                </>
              ) : column.id === "volume" &&
                "draft" in row &&
                row.draft.currency ? (
                <CashEffect value={value} currency={row.draft.currency} />
              ) : (
                (column.display?.(value, row) ?? value)
              )}
              {column.id === "type" && "draft" in row && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {sourceLabel(row)}
                  {row.source_superseded
                    ? " · Superseded"
                    : row.revision
                      ? " · Corrected"
                      : ""}
                </span>
              )}
            </td>
          );
        })}
      </tr>
      {"draft" in row && (
        <tr id={detailsId} hidden={!expanded}>
          <td colSpan={columns.length} className="border-b bg-muted/20 p-0">
            <div className="sticky left-0 w-[100cqw] max-w-full">
              {expanded && (
                <TransactionInspection row={row} onSaved={onSaved} />
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export function ActivityHistoryPanel({
  portfolioId,
  shared,
}: {
  portfolioId: string;
  shared?: components["schemas"]["VisitorTransactions"];
}) {
  return shared ? (
    <HistoryTable
      portfolioId={portfolioId}
      history={{ rows: shared.items }}
      grouped
    />
  ) : (
    <AccountHistory portfolioId={portfolioId} />
  );
}
function AccountHistory({ portfolioId }: { portfolioId: string }) {
  const history = useTransactionHistory(portfolioId);
  return <HistoryTable portfolioId={portfolioId} history={history} />;
}
function HistoryTable({
  portfolioId,
  history,
  grouped,
}: {
  portfolioId: string;
  history: { rows?: HistoryEntry[]; error?: string; retry?: () => void };
  grouped?: boolean;
}) {
  const [active, setActive] = usePortfolioSession<string | null>(
    `portfolio:transaction-detail:${portfolioId}`,
    null,
  );

  const controls = usePortfolioTable(
    `portfolio:transaction-columns:${portfolioId}`,
    grouped ? ["time", "type", "share", "volume", "fees", "taxes"] : defaults,
    "time",
  );

  return (
    <PageSection
      id="portfolio-transactions"
      title="Transaction history"
      description={
        grouped
          ? "Share of each month’s bookings by activity type. Each booking counts equally."
          : history.rows
            ? `${history.rows.length} ${history.rows.length === 1 ? "transaction" : "transactions"}`
            : undefined
      }
    >
      {history.error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm">
          <span role="alert">{history.error}</span>
          <Button variant="outline" size="sm" onClick={history.retry}>
            Retry history
          </Button>
        </div>
      ) : !history.rows ? (
        <p
          role="status"
          className="rounded-xl border bg-card p-4 text-sm text-muted-foreground"
        >
          Loading the complete history so search and filters include older
          transactions…
        </p>
      ) : (
        <PortfolioTable
          controls={controls}
          columns={grouped ? monthlyColumns : columns}
          rows={history.rows}
          pinned="time"
          groups={[["Transaction", undefined]]}
          searchLabel="Find a transaction"
          searchValues={(row) =>
            "month" in row
              ? [row.month, transactionKinds[row.kind]]
              : [
                  security(row),
                  row.listing?.venue,
                  transactionKinds[row.draft.kind],
                  row.draft.currency,
                  row.draft.booking_date,
                  sourceLabel(row),
                ]
          }
          tableLabel="Portfolio transaction history"
          paginationLabel="transactions"
          noMatches="No matching transactions."
          empty="No transactions recorded."
          renderRow={(row, columns) => (
            <TransactionRow
              key={"draft" in row ? row.id : row.month + row.kind}
              row={row}
              columns={columns}
              expanded={"draft" in row && active === row.id}
              onToggle={() =>
                "draft" in row && setActive(active === row.id ? null : row.id)
              }
              onSaved={() =>
                window.dispatchEvent(new Event("portfolio:data-refreshed"))
              }
            />
          )}
        />
      )}
    </PageSection>
  );
}
