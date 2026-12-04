"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, History, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import { isActivityDraft } from "@/lib/activity-capture-contracts";
import { dateOnly, dateTime, quantity } from "@/lib/display";
import {
  isTransactionDetail,
  isTransactionPage,
  transactionKinds,
  type Transaction,
  type TransactionDetail,
  type TransactionAudit,
} from "@/lib/transaction-history";
import { CashEffect } from "./activity-capture-receipt";
import { TransactionEditor } from "./transaction-editor";
import { TransactionFields } from "./transaction-fields";
export { ReceiptRow, CashEffect } from "./activity-capture-receipt";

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
          {data.source_superseded ? (
            <p className="text-sm text-muted-foreground">
              Source superseded. This historical version is excluded from
              current performance.
            </p>
          ) : data.source === "PARQET_EXPORT" ? (
            <p className="text-sm text-muted-foreground">
              Read-only export row. A new full Parqet export can replace this
              booking.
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

export function ActivityHistoryPanel({ portfolioId }: { portfolioId: string }) {
  const section = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState(0);
  const [kind, setKind] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const limit = 10;
  const history = useResearch(
    "portfolios/" +
      portfolioId +
      "/transactions?limit=" +
      limit +
      "&offset=" +
      offset +
      (kind ? "&kind=" + kind : ""),
    isTransactionPage,
  );
  const firstScroll = useRef(false);
  useEffect(() => {
    if (
      !firstScroll.current &&
      window.location.hash === "#transaction-history" &&
      section.current
    ) {
      section.current.scrollIntoView({ block: "start" });
      firstScroll.current = true;
    }
  }, [history.data]);
  function page(value: number) {
    setActive(null);
    setOffset(value);
  }
  return (
    <section
      ref={section}
      id="transaction-history"
      aria-labelledby="transaction-history-heading"
      className="scroll-mt-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="transaction-history-heading"
          className="flex items-center gap-2 text-xl font-semibold tracking-tight"
        >
          <History
            className="size-5 text-muted-foreground"
            aria-hidden="true"
          />
          Transaction history
        </h2>
        <select
          aria-label="Filter by transaction type"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            page(0);
          }}
          className="min-h-10 rounded-lg border bg-background px-3 py-1 text-sm"
        >
          <option value="">All types</option>
          {Object.entries(transactionKinds).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <Card className="overflow-hidden">
        {history.error ? (
          <div className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <span role="alert">Transaction history could not be loaded.</span>
            <Button variant="outline" size="sm" onClick={history.retry}>
              Retry history
            </Button>
          </div>
        ) : !history.data ? (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Loading transactions…
          </p>
        ) : history.data.items.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            {kind
              ? "No transactions of this type on this page."
              : "No transactions on this page."}
          </p>
        ) : (
          <ul className="divide-y">
            {history.data.items.map((row) => {
              const identity =
                row.listing?.ticker ??
                ("isin" in row.draft ? row.draft.isin : null);
              const title =
                transactionKinds[row.draft.kind] +
                (identity ? " · " + identity : "");
              const expanded = active === row.id;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    className="flex w-full min-w-0 items-center gap-2 px-4 py-3 text-left hover:bg-muted/40 focus-visible:outline-ring"
                    aria-expanded={expanded}
                    aria-controls={
                      expanded ? "transaction-" + row.id : undefined
                    }
                    aria-label={
                      "Inspect " +
                      title +
                      ", " +
                      dateOnly(row.draft.booking_date)
                    }
                    onClick={() => setActive(expanded ? null : row.id)}
                  >
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm">
                        {title}
                      </strong>
                      <span className="block text-xs text-muted-foreground">
                        {dateOnly(row.draft.booking_date)} · {sourceLabel(row)}
                        {row.source_superseded
                          ? " · Source superseded"
                          : row.revision > 0
                            ? " · Corrected"
                            : ""}
                      </span>
                    </span>
                    {row.draft.kind === "CASH_TRANSFER" && row.draft.amount ? (
                      <strong className="text-sm tabular-nums">
                        {quantity(row.draft.amount)} {row.draft.currency}
                      </strong>
                    ) : row.draft.kind === "SECURITY_TRANSFER" &&
                      row.draft.quantity ? (
                      <strong className="text-sm tabular-nums">
                        {quantity(row.draft.quantity)} shares
                      </strong>
                    ) : row.cash_effect !== null && row.draft.currency ? (
                      <CashEffect
                        value={row.cash_effect}
                        currency={row.draft.currency}
                      />
                    ) : row.draft.kind === "SPLIT" && row.draft.amount ? (
                      <strong className="text-sm">
                        {quantity(row.draft.amount)} : 1
                      </strong>
                    ) : row.quantity_effect !== null ? (
                      <strong className="text-sm">
                        {quantity(row.quantity_effect)} shares
                      </strong>
                    ) : null}
                    <ChevronRight
                      className={
                        "size-4 shrink-0 text-muted-foreground" +
                        (expanded ? " rotate-90" : "")
                      }
                      aria-hidden="true"
                    />
                  </button>
                  {expanded && (
                    <div id={"transaction-" + row.id}>
                      <TransactionInspection
                        row={row}
                        onSaved={() =>
                          window.dispatchEvent(
                            new Event("portfolio:data-refreshed"),
                          )
                        }
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {(offset > 0 || history.data?.has_more) && (
        <nav
          aria-label="Transaction pages"
          className="flex items-center justify-end gap-2"
        >
          <span className="mr-auto text-xs text-muted-foreground">
            Page {offset / limit + 1}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() => page(offset - limit)}
          >
            Newer
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!history.data?.has_more}
            onClick={() => page(offset + limit)}
          >
            Older
          </Button>
        </nav>
      )}
    </section>
  );
}
