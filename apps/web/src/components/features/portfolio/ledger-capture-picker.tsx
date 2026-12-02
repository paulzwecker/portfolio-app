"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  isActivityHistory,
  type ActivityReceipt,
} from "@/lib/activity-capture-contracts";
import {
  hasCaptureInReview,
  hasDifferentSettlementCurrency,
  type SettledActivityDraft,
} from "./ledger-settled-activity";

const pageSize = 30;

export function LedgerCapturePicker({
  portfolioId,
  entries,
  disabled,
  onSelect,
}: {
  portfolioId: string;
  entries: readonly SettledActivityDraft[];
  disabled: boolean;
  onSelect: (receipt: ActivityReceipt) => void;
}) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const path = `portfolios/${portfolioId}/activity-captures${offset ? `?offset=${offset}` : ""}`;
  const history = useResearch(path, isActivityHistory, 0, open);
  const items = history.data?.items;
  const wrongPortfolio = items?.some(
    (receipt) => receipt.portfolio_id !== portfolioId,
  );
  const selected = items?.find((receipt) => receipt.id === selectedId);
  const page = (next: number) => {
    setSelectedId("");
    setOffset(next);
  };
  return (
    <details
      className="space-y-3 rounded-lg border p-3"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium">
        Add from saved transactions
      </summary>
      {open &&
        (wrongPortfolio || history.error ? (
          <div
            role="alert"
            className="flex items-center gap-2 text-sm text-warning"
          >
            Could not load this portfolio’s saved transactions.
            <Button type="button" variant="outline" onClick={history.retry}>
              Try again
            </Button>
          </div>
        ) : !items ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading transactions…
          </p>
        ) : (
          <>
            {items.length > 0 ? (
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 text-sm">
                  Approved transaction
                  <select
                    className="mt-1 block w-full min-w-0 rounded-md border bg-background px-3 py-2"
                    value={selectedId}
                    disabled={disabled}
                    onChange={(event) => setSelectedId(event.target.value)}
                  >
                    <option value="">Choose transaction</option>
                    {items.map((receipt) => {
                      const used = hasCaptureInReview(entries, receipt);
                      const { draft } = receipt;
                      return (
                        <option
                          key={receipt.id}
                          value={receipt.id}
                          disabled={
                            used || hasDifferentSettlementCurrency(receipt)
                          }
                        >
                          {draft.booking_date} · {draft.kind.toLowerCase()} ·{" "}
                          {receipt.cash_effect} {draft.currency}
                          {receipt.listing &&
                            ` · ${receipt.listing.ticker}`} ·{" "}
                          {draft.account_label}
                          {draft.broker_reference &&
                            ` · ${draft.broker_reference}`}
                          {used && " · In this review"}
                          {hasDifferentSettlementCurrency(receipt) &&
                            " · Needs listing-currency statement"}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    disabled ||
                    !selected ||
                    hasDifferentSettlementCurrency(selected) ||
                    hasCaptureInReview(entries, selected)
                  }
                  onClick={() => {
                    if (selected) {
                      onSelect(selected);
                      setSelectedId("");
                    }
                  }}
                >
                  Add to review
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {offset
                  ? "No older transactions."
                  : "No saved transactions yet."}
              </p>
            )}
            <div className="flex items-center gap-3 text-sm">
              <Link
                href={`/portfolio/activity?portfolio=${portfolioId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                Add a transaction in a new tab
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (offset > 0) page(0);
                  else history.retry();
                }}
              >
                Refresh receipts
              </Button>
            </div>
            {(offset > 0 || history.data?.has_more) && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={offset === 0}
                  onClick={() => page(offset - pageSize)}
                >
                  Newer
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!history.data?.has_more}
                  onClick={() => page(offset + pageSize)}
                >
                  Older
                </Button>
              </div>
            )}
          </>
        ))}
    </details>
  );
}
