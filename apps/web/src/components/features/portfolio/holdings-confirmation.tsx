"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { HoldingSnapshot, Overview } from "@/lib/domain-contracts";
import { isRecord, isSnapshotRead } from "@/lib/domain-contracts";
import { date, quantity } from "@/lib/display";
import { LedgerListingSearch } from "./ledger-listing-search";
import type { LedgerListingSearchItem } from "./ledger-listings";

const decimalInput = /^\d{1,18}(?:\.\d{1,10})?$/;
const editValue = (value: string | null) =>
  value?.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1") ?? "";
const exactInput = (value: string | undefined) =>
  (value ?? "").trim().replace(",", ".");

export function HoldingsConfirmation({
  overview,
  onSaved,
  id,
}: {
  overview: Overview;
  onSaved: (snapshot: HoldingSnapshot) => void;
  id?: string;
}) {
  const snapshot = overview.snapshot;
  const [positionQuantities, setPositionQuantities] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      (snapshot?.positions ?? []).map((position) => [
        position.listing_id,
        editValue(position.quantity),
      ]),
    ),
  );
  const [cashBalances, setCashBalances] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (snapshot?.cash_positions ?? []).map((cash) => [
        cash.currency,
        editValue(cash.balance),
      ]),
    ),
  );
  const [addedListings, setAddedListings] = useState<LedgerListingSearchItem[]>(
    [],
  );
  const [showListingSearch, setShowListingSearch] = useState(false);
  const [newCurrency, setNewCurrency] = useState("");
  const [reason, setReason] = useState(
    "Investor confirmation of current positions and cash.",
  );
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (overview.holdings_authority?.source === "ACCEPTED_LEDGER") {
    return (
      <Card id={id} className="mb-7 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">
            <h3>Ledger-owned holdings</h3>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            Your ledger has supplied holdings since{" "}
            {overview.holdings_authority.cutover_at
              ? date(overview.holdings_authority.cutover_at)
              : "an unavailable date"}
            . Review settled transactions and ending balances before updating
            holdings.
          </p>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium">
              Publication details
            </summary>
            <p className="mt-2 break-all">
              Publication {overview.holdings_authority.publication_id}
            </p>
            <p className="break-all text-xs text-muted-foreground">
              Original opening snapshot{" "}
              {overview.holdings_authority.opening_snapshot_id}
            </p>
          </details>
          <Link
            className="inline-flex min-h-10 items-center underline"
            href="/portfolio/ledger"
          >
            Review ledger history
          </Link>
        </CardContent>
      </Card>
    );
  }
  if (!snapshot || snapshot.completeness !== "COMPLETE") {
    return (
      <Card className="mb-7 shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Holdings confirmation</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            A complete holdings snapshot is required before this workflow can
            reconfirm positions. The current snapshot remains unchanged.
          </p>
        </CardContent>
      </Card>
    );
  }
  const completeSnapshot = snapshot;

  const details = [
    ...overview.companies.flatMap((company) => company.positions),
    ...overview.standalone_positions,
    ...addedListings,
  ];
  const positions = [
    ...completeSnapshot.positions,
    ...addedListings.map((item) => ({
      listing_id: item.listing_id,
      quantity: null,
    })),
  ];
  const cashPositions = Object.keys(cashBalances).map((currency) => ({
    currency,
    balance:
      completeSnapshot.cash_positions.find((row) => row.currency === currency)
        ?.balance ?? null,
  }));
  const invalidValues =
    positions.some(
      (position) =>
        !decimalInput.test(exactInput(positionQuantities[position.listing_id])),
    ) ||
    cashPositions.some(
      (cash) => !decimalInput.test(exactInput(cashBalances[cash.currency])),
    );

  function changed() {
    setConfirmed(false);
    setError("");
  }

  async function appendSnapshot() {
    if (!confirmed || invalidValues || !reason.trim()) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/research/portfolios/${encodeURIComponent(overview.portfolio.id)}/holding-confirmations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expected_snapshot_id: completeSnapshot.id,
            reason: reason.trim(),
            positions: positions.map((position) => ({
              listing_id: position.listing_id,
              quantity: exactInput(positionQuantities[position.listing_id]),
            })),
            cash_positions: cashPositions.map((cash) => ({
              currency: cash.currency,
              balance: exactInput(cashBalances[cash.currency]),
            })),
          }),
        },
      );
      const result: unknown = await response.json();
      if (
        !response.ok &&
        isRecord(result) &&
        (response.status < 500 || result.code === "OWNER_ACCESS_UNAVAILABLE") &&
        typeof result.detail === "string"
      ) {
        setError(result.detail);
        return;
      }
      if (
        !response.ok ||
        !isSnapshotRead(result) ||
        result.portfolio_id !== overview.portfolio.id
      ) {
        throw new Error("Unverified confirmation");
      }
      onSaved(result);
    } catch {
      setError(
        "Could not verify the save. Your edits are still here. Retry the same confirmation to check its receipt.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <details id={id} className="rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-semibold">Confirm holdings</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            As of {date(snapshot.effective_at)} · {snapshot.positions.length}{" "}
            positions · {snapshot.cash_positions.length} cash currencies
          </span>
        </span>
        <Badge
          variant={
            overview.holdings_freshness === "FRESH" ? "default" : "secondary"
          }
        >
          {overview.holdings_freshness === "FRESH"
            ? "Current confirmation"
            : "Confirmation needed"}
        </Badge>
      </summary>
      <fieldset disabled={pending} className="min-w-0 border-t p-4 sm:p-5">
        <p className="mb-4 max-w-4xl text-xs leading-5 text-muted-foreground">
          Confirm the quantity of each security and the cash balance in each
          currency. Enter 0 for a position you have closed. Saving records a
          new, dated confirmation.
        </p>
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Security positions
          </h3>
          {positions.map((position) => {
            const detail = details.find(
              (item) => item.listing_id === position.listing_id,
            );
            const label = detail
              ? `${detail.security_name} · ${detail.ticker} (${detail.venue}) · ${detail.currency ?? "Currency unknown"}`
              : `Unresolved listing ${position.listing_id}`;
            return (
              <div
                key={position.listing_id}
                className="grid gap-2 rounded-md border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(150px,220px)] sm:items-center"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{label}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {position.quantity === null
                      ? "New position"
                      : `Recorded ${quantity(position.quantity)} shares`}
                  </span>
                  {position.quantity === null && (
                    <button
                      type="button"
                      className="mt-1 text-xs underline"
                      onClick={() => {
                        setAddedListings((listings) =>
                          listings.filter(
                            (row) => row.listing_id !== position.listing_id,
                          ),
                        );
                        changed();
                      }}
                    >
                      Remove new position
                    </button>
                  )}
                </span>
                <span>
                  <span className="sr-only">Quantity for {label}</span>
                  <input
                    aria-label={`Quantity for ${detail?.ticker ?? position.listing_id}`}
                    inputMode="decimal"
                    value={positionQuantities[position.listing_id] ?? ""}
                    onChange={(event) => {
                      setPositionQuantities((current) => ({
                        ...current,
                        [position.listing_id]: event.target.value,
                      }));
                      changed();
                    }}
                    className="h-10 w-full rounded-md border bg-background px-3 text-right tabular-nums"
                  />
                </span>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            aria-expanded={showListingSearch}
            onClick={() => setShowListingSearch(!showListingSearch)}
          >
            {showListingSearch ? "Close listing search" : "Add position"}
          </Button>
          {showListingSearch && (
            <LedgerListingSearch
              portfolioId={overview.portfolio.id}
              disabled={pending}
              onSelect={(item) => {
                if (
                  positions.some((row) => row.listing_id === item.listing_id)
                ) {
                  setError("This listing already has a quantity field.");
                  return;
                }
                setAddedListings((rows) => [...rows, item]);
                setPositionQuantities((rows) => ({
                  ...rows,
                  [item.listing_id]: "",
                }));
                setShowListingSearch(false);
                changed();
              }}
            />
          )}
        </div>

        <div className="mt-5 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Cash balances
          </h3>
          {cashPositions.map((cash) => (
            <div
              key={cash.currency}
              className="grid gap-2 rounded-md border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(150px,220px)] sm:items-center"
            >
              <span>
                <span className="block font-medium">{cash.currency} cash</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {cash.balance === null
                    ? "New balance"
                    : `Recorded ${quantity(cash.balance)} ${cash.currency}`}
                </span>
                {cash.balance === null && (
                  <button
                    type="button"
                    className="mt-1 text-xs underline"
                    onClick={() => {
                      setCashBalances((current) => {
                        const next = { ...current };
                        delete next[cash.currency];
                        return next;
                      });
                      changed();
                    }}
                  >
                    Remove new currency
                  </button>
                )}
              </span>
              <span>
                <span className="sr-only">Cash balance in {cash.currency}</span>
                <input
                  aria-label={`Cash balance in ${cash.currency}`}
                  inputMode="decimal"
                  value={cashBalances[cash.currency] ?? ""}
                  onChange={(event) => {
                    setCashBalances((current) => ({
                      ...current,
                      [cash.currency]: event.target.value,
                    }));
                    changed();
                  }}
                  className="h-10 w-full rounded-md border bg-background px-3 text-right tabular-nums"
                />
              </span>
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              New cash currency
              <input
                value={newCurrency}
                placeholder="EUR"
                maxLength={3}
                className="mt-1 block h-10 w-24 rounded-md border bg-background px-3"
                onChange={(event) =>
                  setNewCurrency(event.target.value.toUpperCase())
                }
              />
            </label>
            <Button
              type="button"
              variant="outline"
              disabled={
                !/^[A-Z]{3}$/.test(newCurrency) || newCurrency in cashBalances
              }
              onClick={() => {
                setCashBalances((current) => ({
                  ...current,
                  [newCurrency]: "",
                }));
                setNewCurrency("");
                changed();
              }}
            >
              Add currency
            </Button>
          </div>
        </div>

        <label className="mt-5 block text-xs font-medium">
          Confirmation reason
          <input
            value={reason}
            maxLength={1000}
            onChange={(event) => {
              setReason(event.target.value);
              changed();
            }}
            className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
          />
        </label>
        <label className="mt-4 flex items-start gap-2 text-xs leading-5">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          <span>
            I have reviewed these share quantities and currency balances and
            confirm they represent the portfolio as of now.
          </span>
        </label>
        {invalidValues && (
          <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
            Enter a non-negative number with up to 10 decimal places. Use a
            comma or a point for decimals and leave out thousands separators.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {error}
          </p>
        )}
        <Button
          type="button"
          className="mt-4 w-full sm:w-auto"
          onClick={appendSnapshot}
          disabled={pending || !confirmed || invalidValues || !reason.trim()}
        >
          {pending ? "Saving confirmation…" : "Append confirmed snapshot"}
        </Button>
      </fieldset>
    </details>
  );
}
