"use client";

import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  activityKinds,
  exactDecimal,
  isActivityPreview,
  isActivityReceipt,
  type ActivityDraft,
  type ActivityPreview,
  type ActivityReceipt,
} from "@/lib/activity-capture-contracts";
import { useResearch } from "@/hooks/use-research";
import { isPortfolioLedgerAnchor, isRecord } from "@/lib/domain-contracts";
import type { LedgerListing } from "@/lib/ledger-listing-contracts";
import { dateOnly, quantity } from "@/lib/display";
import type { BrokerActivityDraft } from "./broker-activity-parser";
import { LedgerListingSearch } from "./ledger-listing-search";
import { CashEffect, ReceiptRow } from "./activity-capture-history";

const fieldClass =
  "mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-ring";
function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block min-w-0 text-sm font-medium">
      {label}
      <input className={fieldClass} autoComplete="off" {...props} />
    </label>
  );
}
function MoneyField({
  label,
  value,
  onChange,
  required = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <Field
      label={label}
      inputMode="decimal"
      pattern="[0-9]+([.,][0-9]+)?"
      title="Use a decimal amount without thousands separators"
      required={required}
      maxLength={29}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
function ListingChoice({
  portfolioId,
  hint,
  listing,
  onChange,
}: {
  portfolioId: string;
  hint: string;
  listing: LedgerListing | null;
  onChange: (listing: LedgerListing | null) => void;
}) {
  const anchor = useResearch(
    `portfolios/${portfolioId}/ledger/anchor`,
    isPortfolioLedgerAnchor,
  );
  const options = [...(anchor.data?.listings ?? [])];
  if (listing && !options.some((row) => row.listing_id === listing.listing_id))
    options.push(listing);
  options.sort(
    (a, b) =>
      a.ticker.localeCompare(b.ticker) || a.venue.localeCompare(b.venue),
  );
  return (
    <div className="space-y-2 sm:col-span-2">
      <label className="block text-sm font-medium">
        Listing
        <select
          required
          className={fieldClass}
          value={listing?.listing_id || ""}
          onChange={(e) =>
            onChange(
              options.find((row) => row.listing_id === e.target.value) || null,
            )
          }
        >
          <option value="">Select a listing</option>
          {options.map((row) => (
            <option value={row.listing_id} key={row.listing_id}>
              {row.ticker} · {row.venue} · {row.currency}
            </option>
          ))}
        </select>
      </label>
      {hint && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground">
            On the screenshot · {hint}
          </p>
          {!listing &&
            options
              .filter(
                (item) =>
                  item.ticker.toUpperCase() === hint.trim().toUpperCase(),
              )
              .map((item) => (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  key={item.listing_id}
                  onClick={() => onChange(item)}
                >
                  Use {item.ticker} · {item.venue} · {item.currency}
                </Button>
              ))}
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium text-primary">
          Find another listing
        </summary>
        <LedgerListingSearch
          portfolioId={portfolioId}
          disabled={false}
          onSelect={onChange}
        />
      </details>
    </div>
  );
}
const decimal = (v: string) => v.trim().replace(",", ".");
async function activityRequest(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      isRecord(data) && typeof data.detail === "string"
        ? data.detail
        : "Activity could not be verified. Check recent activity before retrying.",
    );
  return data;
}
export function ActivityCaptureReview({
  portfolioId,
  hash,
  initial,
  confidence,
  accounts,
  onLock,
  onSaved,
}: {
  portfolioId: string;
  hash: string;
  initial: BrokerActivityDraft;
  confidence: number | null;
  accounts: string[];
  onLock: (state: boolean) => void;
  onSaved: (receipt: ActivityReceipt, existing: boolean) => void;
}) {
  const [values, setValues] = useState(initial);
  const [listing, setListing] = useState<LedgerListing | null>(null);
  const [netOnly, setNetOnly] = useState(
    Boolean(
      initial.amount && !(initial.grossCash && initial.fees && initial.taxes),
    ),
  );
  const [preview, setPreview] = useState<ActivityPreview | null>(null);
  const [ack, setAck] = useState(false);
  const matching = useResearch(
    `portfolios/${portfolioId}/activity-captures/${preview?.possible_duplicate_id}`,
    isActivityReceipt,
    0,
    Boolean(preview?.possible_duplicate_id),
  );
  const [netDirection, setNetDirection] = useState<"" | "DEBIT" | "CREDIT">(
    initial.netDirection,
  );

  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const endpoint = `/api/research/portfolios/${portfolioId}/activity-captures`;
  const trade = values.kind === "BUY" || values.kind === "SELL";
  const security = trade || values.kind === "DIVIDEND";
  const netDividend = values.kind === "DIVIDEND" && netOnly;
  const predictedNet = security && !netDividend ? decimal(values.amount) : "";
  const direction =
    netDirection || (values.kind === "BUY" ? "DEBIT" : "CREDIT");
  const mismatch =
    preview &&
    predictedNet &&
    (exactDecimal(predictedNet) !==
      exactDecimal(preview.cash_effect.replace(/^-/, "")) ||
      (exactDecimal(predictedNet) !== "0" &&
        (direction === "DEBIT") !== preview.cash_effect.startsWith("-")));
  const change = <K extends keyof BrokerActivityDraft>(
    key: K,
    value: BrokerActivityDraft[K],
  ) => {
    setValues((old) => ({ ...old, [key]: value }));
    setError("");
  };
  async function getPreview(event: FormEvent) {
    event.preventDefault();
    if (pending || !values.kind) return;
    if (
      trade &&
      listing &&
      listing.currency !== values.currency.trim().toUpperCase()
    ) {
      setError(
        "Trade cash and charges must be in the listing currency. Use a confirmation with that breakdown.",
      );
      return;
    }
    const draft: ActivityDraft = {
      source_sha256: hash,
      account_label: values.accountLabel.trim(),
      broker_reference: values.sourceRecordId.trim() || null,
      kind: values.kind,
      booking_date: values.activityDate,
      currency: values.currency.trim().toUpperCase(),
      ...(security
        ? {
            listing_id: listing?.listing_id,
            ...(netDividend
              ? { net_cash: decimal(values.amount) }
              : {
                  gross_cash: decimal(values.grossCash),
                  fees: decimal(values.fees),
                  taxes: decimal(values.taxes),
                }),
          }
        : { amount: decimal(values.amount) }),
      ...(trade
        ? {
            quantity: decimal(values.quantity),
            trade_date: values.tradeDate || null,
            settlement_date: values.settlementDate || null,
          }
        : {}),
    };
    setPending(true);
    onLock(true);
    setError("");
    setAck(false);
    try {
      const result = await activityRequest(endpoint + "/preview", draft);
      if (!isActivityPreview(result))
        throw new Error("The import preview could not be verified.");
      setPreview(result);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The preview could not be loaded.",
      );
    } finally {
      setPending(false);
      onLock(false);
    }
  }
  async function approve() {
    if (
      !preview ||
      pending ||
      mismatch ||
      (preview.possible_duplicate_id && (!matching.data || !ack))
    )
      return;
    setPending(true);
    onLock(true);
    setError("");
    try {
      const result = preview.existing_id
        ? await activityRequest(endpoint + "/" + preview.existing_id)
        : await activityRequest(endpoint, {
            draft: preview.draft,
            expected_review_sha256: preview.review_sha256,
            ...(preview.possible_duplicate_id
              ? { acknowledged_duplicate_id: preview.possible_duplicate_id }
              : {}),
          });
      if (
        !isActivityReceipt(result) ||
        result.portfolio_id !== portfolioId ||
        (preview.existing_id
          ? result.id !== preview.existing_id
          : result.review_sha256 !== preview.review_sha256)
      )
        throw new Error(
          "The receipt could not be verified. Check recent activity before retrying.",
        );
      onSaved(result, Boolean(preview.existing_id));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The receipt could not be verified.",
      );
    } finally {
      setPending(false);
      onLock(false);
    }
  }
  if (preview)
    return (
      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-lg font-semibold">
          {preview.existing_id ? "Already imported" : "Review import"}
        </h2>
        <div>
          <p className="text-sm text-muted-foreground">
            {activityKinds[preview.draft.kind]}
            {preview.listing && " · " + preview.listing.ticker}
          </p>
          <p className="text-2xl">
            <CashEffect
              value={preview.cash_effect}
              currency={preview.draft.currency}
            />
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Net cash movement
            {preview.quantity_effect
              ? " · " + quantity(preview.quantity_effect) + " shares"
              : ""}
          </p>
        </div>
        <dl className="grid gap-3 border-y py-3 text-sm sm:grid-cols-2">
          {[
            ["Broker account", preview.draft.account_label],
            ["Booking date", dateOnly(preview.draft.booking_date)],
            ["Broker reference", preview.draft.broker_reference],
            [
              "Listing",
              preview.listing &&
                [
                  preview.listing.ticker,
                  preview.listing.venue,
                  preview.listing.currency,
                ].join(" · "),
            ],
            ["Gross amount", preview.draft.gross_cash],
            ["Fees", preview.draft.fees],
            ["Taxes", preview.draft.taxes],
            [
              "Dividend basis",
              netDividend ? "Net credit only · breakdown unavailable" : null,
            ],
            ["Trade date", preview.draft.trade_date],
            ["Settlement date", preview.draft.settlement_date],
          ].map(([label, value]) =>
            value ? (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
        {mismatch ? (
          <p role="alert" className="text-sm text-warning">
            The expected net {direction.toLowerCase()} ({predictedNet}{" "}
            {preview.draft.currency}) differs from the calculated cash movement.
            Check the original and edit the fields.
          </p>
        ) : preview.existing_id ? (
          <p className="text-sm text-muted-foreground">
            A matching screenshot or broker reference is already on file.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Approval saves this settled booking for ledger reconciliation.
          </p>
        )}
        {preview.possible_duplicate_id && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Similar saved booking</h3>
            {matching.data ? (
              <div className="rounded-lg border">
                <ReceiptRow receipt={matching.data} />
              </div>
            ) : matching.error ? (
              <Button size="sm" variant="outline" onClick={matching.retry}>
                Retry matching receipt
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Checking receipt…</p>
            )}
          </div>
        )}
        {preview.possible_duplicate_id && (
          <label className="flex items-start gap-2 rounded-lg border border-warning/40 p-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={ack}
              disabled={!matching.data}
              onChange={(e) => setAck(e.target.checked)}
            />
            An identical booking is on file. I verified this is a separate
            transaction.
          </label>
        )}
        {error && (
          <p className="text-sm text-warning" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={
              pending ||
              Boolean(mismatch) ||
              Boolean(preview.possible_duplicate_id && (!matching.data || !ack))
            }
            onClick={() => void approve()}
          >
            <Check aria-hidden="true" />
            {pending
              ? "Checking…"
              : preview.existing_id
                ? "View saved receipt"
                : "Approve import"}
          </Button>
          <Button
            disabled={pending}
            variant="outline"
            onClick={() => {
              setPreview(null);
              setError("");
            }}
          >
            <ArrowLeft aria-hidden="true" />
            Edit fields
          </Button>
        </div>
      </Card>
    );
  return (
    <Card className="p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Transaction details</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {confidence === null
          ? "Text recognition was unavailable. Enter the fields from the image."
          : confidence < 70
            ? "Some text was hard to read. Check each field against the image."
            : "Check the extracted fields against the image."}
      </p>
      {initial.warnings.length > 0 && (
        <details className="mt-3 rounded-lg bg-muted p-2 text-sm">
          <summary className="cursor-pointer font-medium">
            Recognition notes ({initial.warnings.length})
          </summary>
          <ul className="list-disc space-y-1 px-5 pt-2">
            {initial.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      <form className="mt-4" onSubmit={(event) => void getPreview(event)}>
        <fieldset
          disabled={pending}
          className="grid min-w-0 gap-4 sm:grid-cols-2"
        >
          <label className="block text-sm font-medium">
            Activity type
            <select
              className={fieldClass}
              required
              value={values.kind}
              onChange={(e) =>
                change("kind", e.target.value as BrokerActivityDraft["kind"])
              }
            >
              <option value="">Choose activity</option>
              {Object.entries(activityKinds).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Booking date"
            required
            type="date"
            value={values.activityDate}
            onChange={(e) => change("activityDate", e.target.value)}
          />
          <Field
            label="Broker account"
            required
            list="broker-account-options"
            maxLength={120}
            value={values.accountLabel}
            placeholder="Account nickname"
            onChange={(e) => change("accountLabel", e.target.value)}
          />
          <datalist id="broker-account-options">
            {accounts.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <Field
            label="Currency"
            required
            maxLength={3}
            pattern="[A-Z]{3}"
            placeholder="EUR"
            value={values.currency}
            onChange={(e) => change("currency", e.target.value.toUpperCase())}
          />
          {security && (
            <ListingChoice
              portfolioId={portfolioId}
              hint={values.securityHint}
              listing={listing}
              onChange={setListing}
            />
          )}
          {trade && (
            <MoneyField
              label="Quantity"
              value={values.quantity}
              onChange={(v) => change("quantity", v)}
            />
          )}
          {values.kind === "DIVIDEND" && (
            <label className="sm:col-span-2 text-sm font-medium">
              Dividend basis
              <select
                className={fieldClass}
                value={netOnly ? "net" : "gross"}
                onChange={(e) => setNetOnly(e.target.value === "net")}
              >
                <option value="gross">Gross amount, fees and taxes</option>
                <option value="net">Net credit only</option>
              </select>
            </label>
          )}
          {values.kind &&
            (!security || netDividend ? (
              <MoneyField
                label={netDividend ? "Net credit" : "Cash amount"}
                value={values.amount}
                onChange={(v) => change("amount", v)}
              />
            ) : (
              <>
                <MoneyField
                  label="Gross cash amount"
                  value={values.grossCash}
                  onChange={(v) => change("grossCash", v)}
                />
                <MoneyField
                  label="Fees"
                  value={values.fees}
                  onChange={(v) => change("fees", v)}
                />
                <MoneyField
                  label="Taxes"
                  value={values.taxes}
                  onChange={(v) => change("taxes", v)}
                />
                <MoneyField
                  label="Net cash on confirmation (optional)"
                  required={false}
                  value={values.amount}
                  onChange={(v) => change("amount", v)}
                />
                {values.amount && (
                  <label className="text-sm font-medium">
                    Net cash direction
                    <select
                      className={fieldClass}
                      value={direction}
                      onChange={(e) =>
                        setNetDirection(e.target.value as "DEBIT" | "CREDIT")
                      }
                    >
                      <option value="DEBIT">Debit · cash paid</option>
                      <option value="CREDIT">Credit · cash received</option>
                    </select>
                  </label>
                )}
                <p className="sm:col-span-2 text-xs text-muted-foreground">
                  Enter cash amounts in {values.currency || "one currency"}.
                  Enter zero only for confirmed zero charges.
                </p>
              </>
            ))}
          <Field
            label="Broker reference (optional)"
            maxLength={120}
            value={values.sourceRecordId}
            onChange={(e) => change("sourceRecordId", e.target.value)}
          />
          {trade && (
            <details
              className="sm:col-span-2"
              open={
                values.tradeDate || values.settlementDate ? true : undefined
              }
            >
              <summary className="cursor-pointer text-sm font-medium">
                Trade and settlement dates
              </summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <Field
                  type="date"
                  label="Trade date (optional)"
                  value={values.tradeDate}
                  onChange={(e) => change("tradeDate", e.target.value)}
                />
                <Field
                  type="date"
                  label="Settlement date (optional)"
                  value={values.settlementDate}
                  onChange={(e) => change("settlementDate", e.target.value)}
                />
              </div>
            </details>
          )}
          {error && (
            <p role="alert" className="sm:col-span-2 text-sm text-warning">
              {error}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit">
              {pending ? "Checking…" : "Preview import"}
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
