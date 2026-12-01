"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { type ActivityReceipt } from "@/lib/activity-capture-contracts";
import type { PortfolioLedgerAnchor } from "@/lib/domain-contracts";
import type { LedgerReviewFile } from "./portfolio-ledger-data";
import { restoreOpeningReview } from "./ledger-opening-draft";
import { LedgerCaptureFields } from "./ledger-capture-fields";
import { LedgerCapturePicker } from "./ledger-capture-picker";
import { LedgerListingSearch } from "./ledger-listing-search";
import { ledgerAvailableListings, type LedgerListing } from "./ledger-listings";
import {
  buildSettledActivityReview,
  draftFromApprovedCapture,
  type SettledActivityDraft,
} from "./ledger-settled-activity";

const field =
  "mt-1 block w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm";

export function LedgerSettledActivityBuilder({
  anchor,
  portfolioId,
  base,
  disabled,
  initialCutoff = "",
  initialEntries = [],
  initialListings = [],
  onChange,
  onReview,
  onClose,
}: {
  anchor: PortfolioLedgerAnchor;
  portfolioId: string;
  base: LedgerReviewFile;
  disabled: boolean;
  initialCutoff?: string;
  initialEntries?: SettledActivityDraft[];
  initialListings?: readonly LedgerListing[];
  onChange: () => void;
  onReview: (
    file: LedgerReviewFile,
    listings: readonly LedgerListing[],
  ) => Promise<void>;
  onClose: () => void;
}) {
  const [accounts] = useState(() =>
    restoreOpeningReview(anchor, base.text).filter(
      (account) => account.kind === "BROKERAGE",
    ),
  );
  const [cutoff, setCutoff] = useState(initialCutoff);
  const [extraListings, setExtraListings] =
    useState<readonly LedgerListing[]>(initialListings);
  const [demoLabels, setDemoLabels] = useState<Record<string, boolean>>({});
  const listings = ledgerAvailableListings(anchor, extraListings);
  const [entries, setEntries] =
    useState<SettledActivityDraft[]>(initialEntries);
  const [error, setError] = useState<string | null>(null);
  const changed = () => {
    onChange();
    setError(null);
  };
  const update = (id: string, patch: Partial<SettledActivityDraft>) => {
    changed();
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );
  };

  const addReceipt = (receipt: ActivityReceipt) => {
    try {
      const draft = draftFromApprovedCapture(receipt, entries);
      const nextListings = receipt.listing
        ? ledgerAvailableListings(anchor, [...extraListings, receipt.listing])
        : extraListings;
      changed();
      setExtraListings(nextListings);
      setEntries([...entries, draft]);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not add the transaction.",
      );
    }
  };

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        Enter settled purchases, sales, dividends, deposits, withdrawals, fees,
        taxes or internal transfers from your records. Trades, dividends and
        security transfers require an exact listing from the verified anchor or
        a reviewed search result. Dividend currency is the received cash
        currency and can differ from the listing currency; no conversion is
        inferred. Enter timestamps with seconds and a UTC offset, for example
        2026-01-15T10:30:00+01:00. The sequence determines ordering when booking
        times match. The API checks the complete reconstruction.
      </p>
      <p className="text-xs text-muted-foreground">
        Discard this activity draft before changing the opening or loading
        another file.
      </p>
      {accounts.length === 0 && (
        <p className="text-sm text-warning">
          Activity requires an evidenced brokerage account in the opening
          review.
        </p>
      )}
      {accounts.length === 1 && (
        <p className="text-sm text-muted-foreground">
          Internal transfers require two evidenced brokerage accounts in the
          opening review.
        </p>
      )}
      {accounts.length > 0 && (
        <LedgerCapturePicker
          portfolioId={portfolioId}
          entries={entries}
          disabled={disabled || entries.length >= 1000}
          onSelect={addReceipt}
        />
      )}
      <LedgerListingSearch
        portfolioId={portfolioId}
        disabled={disabled}
        onSelect={(item) => {
          try {
            const next = ledgerAvailableListings(anchor, [
              ...extraListings,
              item,
            ]);
            changed();
            setExtraListings(next);
            setDemoLabels((current) => ({
              ...current,
              [item.listing_id]: item.is_demo,
            }));
          } catch (failure) {
            setError(
              failure instanceof Error
                ? failure.message
                : "Listing identity could not be verified.",
            );
          }
        }}
      />
      {listings.filter(
        (item) =>
          !anchor.listings.some((row) => row.listing_id === item.listing_id),
      ).length > 0 && (
        <div
          className="space-y-1 text-xs text-muted-foreground"
          aria-label="Additional selected listings"
        >
          {listings
            .filter(
              (item) =>
                !anchor.listings.some(
                  (row) => row.listing_id === item.listing_id,
                ),
            )
            .map((item) => (
              <p key={item.listing_id} className="break-all">
                Selected: {item.ticker} · {item.venue} · {item.currency} ·{" "}
                {item.security_type} · {item.listing_id} ·{" "}
                {demoLabels[item.listing_id] === undefined
                  ? "Demo status unavailable in preview; search to recheck"
                  : demoLabels[item.listing_id]
                    ? "Demo data at lookup"
                    : "Not demo at lookup"}
              </p>
            ))}
          <p>
            Demo status is display-only and is not bound to the review hash.
          </p>
        </div>
      )}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          try {
            void onReview(
              buildSettledActivityReview(
                anchor,
                base,
                cutoff,
                entries,
                extraListings,
              ),
              extraListings,
            );
          } catch (failure) {
            setError(
              failure instanceof Error
                ? failure.message
                : "Check the activity records.",
            );
          }
        }}
      >
        <fieldset disabled={disabled} className="min-w-0 space-y-4">
          <legend className="sr-only">Settled activity</legend>
          <label className="block text-sm">
            Review cutoff timestamp
            <input
              className={field}
              value={cutoff}
              placeholder="2026-01-31T23:59:59+01:00"
              onChange={(event) => {
                changed();
                setCutoff(event.target.value);
              }}
            />
          </label>
          {entries.map((entry, index) => (
            <fieldset
              key={entry.id}
              className="min-w-0 space-y-4 rounded-lg border p-4"
            >
              <legend className="px-1 text-sm font-semibold">
                Activity record {index + 1}
              </legend>
              {entry.approvedCapture && (
                <p className="text-sm text-muted-foreground">
                  Saved transaction · {entry.approvedCapture.account_label}
                  {entry.approvedCapture.broker_reference &&
                    ` · ${entry.approvedCapture.broker_reference}`}
                  . Match the account and add the booking time with its UTC
                  offset.
                </p>
              )}
              {entry.kind === "DIVIDEND" && !entry.approvedCapture && (
                <p className="text-xs text-muted-foreground">
                  Enter the evidenced gross receipt, fees and withholding in the
                  received cash currency. Fees plus withholding cannot exceed
                  gross cash. Do not enter the same withholding again as a
                  separate tax.
                </p>
              )}
              {entry.kind === "CASH_TRANSFER" && (
                <p className="text-xs text-muted-foreground">
                  Enter both independently evidenced legs. Accounts must differ;
                  currency, amount and booking instant must match. Transfers are
                  not deposits or withdrawals. FX and unmatched legs require a
                  different review.
                </p>
              )}
              {entry.kind === "SECURITY_TRANSFER" && (
                <p className="text-xs text-muted-foreground">
                  Enter both independently evidenced legs. Accounts must differ;
                  exact listing, quantity and booking instant must match. This
                  quantity-only review does not track acquisition basis or
                  gains. Retain lot evidence privately. ADR conversions,
                  in-transit and external transfers require a different review.
                </p>
              )}
              <div className="grid gap-4 md:grid-cols-2">
                <label className="text-sm">
                  Account
                  <select
                    className={field}
                    value={entry.accountId}
                    onChange={(event) =>
                      update(entry.id, { accountId: event.target.value })
                    }
                  >
                    <option value="">Choose account</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name} · {account.brokerName} · {account.id}
                      </option>
                    ))}
                  </select>
                  {entry.accountId && (
                    <span className="mt-1 block break-all text-xs text-muted-foreground">
                      Account ID {entry.accountId}
                    </span>
                  )}
                </label>
                {!entry.approvedCapture && (
                  <label className="text-sm">
                    Type
                    <select
                      className={field}
                      disabled={entry.kind !== ""}
                      value={entry.kind}
                      onChange={(event) =>
                        update(entry.id, {
                          kind: event.target
                            .value as SettledActivityDraft["kind"],
                        })
                      }
                    >
                      <option value="">Choose type</option>
                      <option value="BUY">Purchase</option>
                      <option value="SELL">Sale</option>
                      <option value="DIVIDEND">Dividend</option>
                      <option
                        value="CASH_TRANSFER"
                        disabled={accounts.length < 2}
                      >
                        Internal cash transfer
                      </option>
                      <option
                        value="SECURITY_TRANSFER"
                        disabled={accounts.length < 2}
                      >
                        Internal security transfer
                      </option>
                      <option value="DEPOSIT">Deposit</option>
                      <option value="WITHDRAWAL">Withdrawal</option>
                      <option value="FEE">Fee</option>
                      <option value="TAX">Tax</option>
                    </select>
                  </label>
                )}
                <label className="text-sm">
                  Booking timestamp
                  <input
                    className={field}
                    value={entry.effectiveAt}
                    placeholder="2026-01-15T10:30:00+01:00"
                    onChange={(event) =>
                      update(entry.id, { effectiveAt: event.target.value })
                    }
                  />
                </label>
                <label className="text-sm">
                  Sequence
                  <input
                    className={field}
                    inputMode="numeric"
                    value={entry.sequence}
                    onChange={(event) =>
                      update(entry.id, { sequence: event.target.value })
                    }
                  />
                </label>
                {!entry.approvedCapture &&
                  entry.kind &&
                  entry.kind !== "SECURITY_TRANSFER" && (
                    <label className="text-sm">
                      {entry.kind === "DIVIDEND"
                        ? "Received cash currency"
                        : "Currency"}
                      <input
                        className={field}
                        maxLength={3}
                        value={entry.currency}
                        onChange={(event) =>
                          update(entry.id, { currency: event.target.value })
                        }
                      />
                    </label>
                  )}
                {entry.approvedCapture ? (
                  <LedgerCaptureFields
                    entry={entry}
                    source={entry.approvedCapture}
                    ticker={
                      listings.find(
                        (item) => item.listing_id === entry.listingId,
                      )?.ticker
                    }
                    update={(patch) => update(entry.id, patch)}
                  />
                ) : entry.kind === "BUY" ||
                  entry.kind === "SELL" ||
                  entry.kind === "DIVIDEND" ||
                  entry.kind === "SECURITY_TRANSFER" ? (
                  <>
                    <label className="text-sm">
                      Listing
                      <select
                        className={field}
                        value={entry.listingId ?? ""}
                        onChange={(event) =>
                          update(entry.id, { listingId: event.target.value })
                        }
                      >
                        <option value="">Choose verified listing</option>
                        {listings.map((listing) => (
                          <option
                            key={listing.listing_id}
                            value={listing.listing_id}
                          >
                            {listing.ticker} · {listing.venue} ·{" "}
                            {listing.currency} · {listing.listing_id}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(
                      (entry.kind === "SECURITY_TRANSFER"
                        ? [["Quantity", "quantity"]]
                        : entry.kind === "DIVIDEND"
                          ? [
                              ["Gross dividend cash", "grossCash"],
                              ["Fees", "fees"],
                              ["Taxes withheld", "taxes"],
                            ]
                          : [
                              ["Quantity", "quantity"],
                              ["Gross settlement cash", "grossCash"],
                              ["Fees", "fees"],
                              ["Taxes", "taxes"],
                              ["Trade date", "tradeDate"],
                              ["Settlement date", "settlementDate"],
                            ]) as ReadonlyArray<
                        readonly [
                          string,
                          (
                            | "quantity"
                            | "grossCash"
                            | "fees"
                            | "taxes"
                            | "tradeDate"
                            | "settlementDate"
                          ),
                        ]
                      >
                    ).map(([label, key]) => (
                      <label className="text-sm" key={key}>
                        {label}
                        <input
                          className={field}
                          inputMode={
                            key.endsWith("Date") ? undefined : "decimal"
                          }
                          placeholder={
                            key.endsWith("Date") ? "YYYY-MM-DD" : undefined
                          }
                          value={entry[key] ?? ""}
                          onChange={(event) =>
                            update(entry.id, { [key]: event.target.value })
                          }
                        />
                      </label>
                    ))}
                  </>
                ) : entry.kind ? (
                  <label className="text-sm">
                    Amount
                    <input
                      className={field}
                      inputMode="decimal"
                      value={entry.amount}
                      onChange={(event) =>
                        update(entry.id, { amount: event.target.value })
                      }
                    />
                  </label>
                ) : null}
                {!entry.approvedCapture && (
                  <>
                    <label className="text-sm">
                      Source document SHA-256
                      <input
                        className={`${field} font-mono text-xs`}
                        maxLength={64}
                        value={entry.sourceSha256}
                        onChange={(event) =>
                          update(entry.id, { sourceSha256: event.target.value })
                        }
                      />
                    </label>
                    <label className="text-sm">
                      Source record reference
                      <input
                        className={field}
                        maxLength={200}
                        value={entry.sourceRecordId}
                        onChange={(event) =>
                          update(entry.id, {
                            sourceRecordId: event.target.value,
                          })
                        }
                      />
                    </label>
                  </>
                )}
                {(entry.kind === "CASH_TRANSFER" ||
                  entry.kind === "SECURITY_TRANSFER") && (
                  <>
                    <label className="text-sm">
                      Destination account
                      <select
                        className={field}
                        value={entry.destinationAccountId ?? ""}
                        onChange={(event) =>
                          update(entry.id, {
                            destinationAccountId: event.target.value,
                          })
                        }
                      >
                        <option value="">Choose destination account</option>
                        {accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name} · {account.brokerName} · {account.id}
                          </option>
                        ))}
                      </select>
                      {entry.destinationAccountId && (
                        <span className="mt-1 block break-all text-xs text-muted-foreground">
                          Destination account ID {entry.destinationAccountId}
                        </span>
                      )}
                    </label>
                    {entry.kind === "SECURITY_TRANSFER" && (
                      <label className="text-sm">
                        Destination listing
                        <select
                          className={field}
                          value={entry.destinationListingId ?? ""}
                          onChange={(event) =>
                            update(entry.id, {
                              destinationListingId: event.target.value,
                            })
                          }
                        >
                          <option value="">Choose destination listing</option>
                          {listings.map((listing) => (
                            <option
                              key={listing.listing_id}
                              value={listing.listing_id}
                            >
                              {listing.ticker} · {listing.venue} ·{" "}
                              {listing.currency} · {listing.listing_id}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {(
                      [
                        ...(entry.kind === "SECURITY_TRANSFER"
                          ? ([
                              ["Destination quantity", "destinationQuantity"],
                            ] as const)
                          : ([
                              ["Destination currency", "destinationCurrency"],
                              ["Destination amount", "destinationAmount"],
                            ] as const)),
                        [
                          "Destination booking timestamp",
                          "destinationEffectiveAt",
                        ],
                        [
                          "Destination source document SHA-256",
                          "destinationSourceSha256",
                        ],
                        [
                          "Destination source record reference",
                          "destinationSourceRecordId",
                        ],
                      ] as const
                    ).map(([label, key]) => (
                      <label className="text-sm" key={key}>
                        {label}
                        <input
                          className={field}
                          inputMode={
                            key === "destinationAmount" ||
                            key === "destinationQuantity"
                              ? "decimal"
                              : undefined
                          }
                          value={entry[key] ?? ""}
                          onChange={(event) =>
                            update(entry.id, { [key]: event.target.value })
                          }
                        />
                      </label>
                    ))}
                  </>
                )}
              </div>
              {entry.kind === "SECURITY_TRANSFER" && (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={entry.basisUnavailable === true}
                    onChange={(event) =>
                      update(entry.id, {
                        basisUnavailable: event.target.checked,
                      })
                    }
                  />
                  I understand acquisition basis and gains are unavailable in
                  this transfer review.
                </label>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  changed();
                  setEntries((current) =>
                    current.filter((item) => item.id !== entry.id),
                  );
                }}
              >
                Remove activity record {index + 1}
              </Button>
            </fieldset>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={accounts.length === 0 || entries.length >= 1000}
            onClick={() => {
              changed();
              setEntries((current) => [
                ...current,
                {
                  id: crypto.randomUUID(),
                  accountId: "",
                  kind: "",
                  sequence: "",
                  effectiveAt: "",
                  currency: "",
                  amount: "",
                  sourceSha256: "",
                  sourceRecordId: "",
                },
              ]);
            }}
          >
            Add activity record
          </Button>
          <p className="text-xs text-muted-foreground">
            Use exact decimals in the recorded currency. Enter zero explicitly
            for no fees or taxes. Keep each source record distinct. To change a
            selected type, remove the record and add it again.
          </p>
          {error && (
            <p role="alert" className="text-sm text-warning">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={entries.length === 0}>
              Review activity
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Discard activity
            </Button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
