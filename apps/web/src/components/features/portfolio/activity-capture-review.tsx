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
import {
  isTransactionDetail,
  transactionKinds,
} from "@/lib/transaction-history";
import { useResearch } from "@/hooks/use-research";
import {
  isPortfolioLedgerAnchor,
  isRecord,
  type Overview,
} from "@/lib/domain-contracts";
import type { LedgerListing } from "@/lib/ledger-listing-contracts";
import { dateOnly, quantity } from "@/lib/display";
import type { BrokerActivityDraft } from "./broker-activity-parser";
import { tradeInputs, transactionFields } from "./manual-activity";
import { preparedFields, type PreparedBooking } from "./prepared-bookings";
import { LedgerListingSearch } from "./ledger-listing-search";
import { CashEffect, ReceiptRow } from "./activity-capture-receipt";
import {
  readPortfolioSession,
  usePortfolioSession,
  writePortfolioSession,
} from "./portfolio-session";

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
  calculated = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  calculated?: boolean;
}) {
  return (
    <Field
      label={label}
      inputMode="decimal"
      pattern="([0-9]+([.,][0-9]+)?|[.,][0-9]+)"
      title="Use a decimal amount without thousands separators"
      required={required}
      readOnly={calculated}
      aria-description={
        calculated ? "Calculated from the other two fields" : undefined
      }
      maxLength={29}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
function ListingChoice({
  portfolioId,
  available,
  hint,
  listing,
  onChange,
}: {
  portfolioId: string;
  available: LedgerListing[];
  hint: string;
  listing: LedgerListing | null;
  onChange: (listing: LedgerListing | null) => void;
}) {
  const options = [...available];
  if (listing && !options.some((row) => row.listing_id === listing.listing_id))
    options.push(listing);
  options.sort(
    (a, b) =>
      a.ticker.localeCompare(b.ticker) || a.venue.localeCompare(b.venue),
  );
  return (
    <div className="space-y-2 min-[375px]:col-span-2">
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
const decimal = (v: string) => v.trim().replace(",", ".").replace(/^\./, "0.");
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
  confidence = null,
  prepared,
  baseCurrency,
  overview,
  onLock,
  onSaved,
  edit,
}: {
  portfolioId: string;
  hash?: string;
  initial?: BrokerActivityDraft;
  confidence?: number | null;
  prepared?: { booking: PreparedBooking; sourceId: string };
  baseCurrency?: string;
  overview?: Overview;
  onLock?: (state: boolean) => void;
  onSaved?: (receipt: ActivityReceipt, existing: boolean) => void;
  edit?: {
    receipt: Pick<ActivityReceipt, "id" | "draft" | "listing">;
    preview: (draft: ActivityDraft) => Promise<ActivityPreview>;
    approve: (
      preview: ActivityPreview,
      acknowledgedDuplicateId?: string,
    ) => Promise<void>;
    onSaved: () => void;
    onCancel: () => void;
  };
}) {
  const manual =
    !initial && (!edit || edit.receipt.draft.source_method === "MANUAL");
  const [includedInSnapshot, setIncludedInSnapshot] = useState<string | null>(
    null,
  );
  const draftKey =
    manual && !edit && !prepared
      ? `portfolio:manual-booking:${portfolioId}`
      : null;
  const [form, setForm] = usePortfolioSession(draftKey, () => {
    const values =
      initial ??
      (prepared
        ? preparedFields(prepared.booking)
        : transactionFields(edit?.receipt.draft, baseCurrency));
    return {
      values,
      selectedListing: edit?.receipt.listing as
        LedgerListing | null | undefined,
      netOnly:
        (manual &&
          !edit &&
          (!prepared || prepared.booking.net_cash !== undefined)) ||
        Boolean(
          values.amount && !(values.grossCash && values.fees && values.taxes),
        ),
      unitPrice: prepared?.booking.unit_price ?? "",
      sourceSha: hash ?? edit?.receipt.draft.source_sha256,
    };
  });
  const { values, selectedListing, netOnly, unitPrice } = form;
  function changeForm<K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  const showSourceFields = !manual;
  const security =
    values.kind === "BUY" ||
    values.kind === "SELL" ||
    values.kind === "DIVIDEND";
  const anchor = useResearch(
    `portfolios/${portfolioId}/ledger/anchor`,
    isPortfolioLedgerAnchor,
    0,
    security,
  );
  const snapshot =
    overview?.snapshot?.completeness === "COMPLETE"
      ? overview.snapshot
      : anchor.data?.snapshot;
  const snapshotDay = snapshot?.effective_at.slice(0, 10);
  const sameDayConfirmation = Boolean(
    !edit && snapshot && values.activityDate === snapshotDay,
  );
  const listing =
    selectedListing === undefined
      ? (anchor.data?.listings.find(
          (row) => row.listing_id === prepared?.booking.listing_id,
        ) ?? null)
      : selectedListing;
  const [settlementConfirmed, setSettlementConfirmed] = useState(
    edit?.receipt.draft.settlement_currency_confirmed === true,
  );
  const balanceCurrencies =
    overview?.cash_valuations.map((row) => row.currency) ??
    anchor.data?.snapshot.cash_positions.map((row) => row.currency) ??
    [];
  const currencies = Array.from(
    new Set([
      ...balanceCurrencies,
      ...(balanceCurrencies.length === 0 && baseCurrency ? [baseCurrency] : []),
      ...((initial || edit || prepared) && values.currency
        ? [values.currency]
        : []),
    ]),
  );
  const currency = currencies.includes(values.currency)
    ? values.currency
    : initial || prepared || edit
      ? ""
      : (currencies[0] ?? "");
  const [preview, setPreview] = useState<ActivityPreview | null>(null);
  const [ack, setAck] = useState(false);
  const matching = useResearch(
    `portfolios/${portfolioId}/activity-captures/${preview?.possible_duplicate_id}`,
    isActivityReceipt,
    0,
    Boolean(
      preview?.possible_duplicate_id && !preview.possible_duplicate_origin,
    ),
  );
  const historical = useResearch(
    `portfolios/${portfolioId}/transactions/${preview?.possible_duplicate_id}`,
    isTransactionDetail,
    0,
    Boolean(preview?.possible_duplicate_origin),
  );
  const origin = preview?.possible_duplicate_origin;
  const historicalSources =
    origin &&
    {
      ACCEPTED_LEDGER: ["LEDGER"],
      BROKER_HISTORY: ["IMPORTED", "PARQET_EXPORT"],
      AMENDED_CAPTURE: ["CAPTURE"],
    }[origin];
  const matchedHistory =
    historical.data &&
    historical.data.id === preview?.possible_duplicate_id &&
    historical.data.portfolio_id === portfolioId &&
    historicalSources?.includes(historical.data.source)
      ? historical.data
      : null;
  const matchedReceipt =
    matching.data &&
    matching.data.id === preview?.possible_duplicate_id &&
    matching.data.portfolio_id === portfolioId
      ? matching.data
      : null;
  const [netDirection, setNetDirection] = useState<"" | "DEBIT" | "CREDIT">(
    values.netDirection,
  );

  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const endpoint = `/api/research/portfolios/${portfolioId}/activity-captures`;
  const trade = values.kind === "BUY" || values.kind === "SELL";
  const separateCurrency = Boolean(
    trade && listing && currency && listing.currency !== currency,
  );
  const calculatedTrade = tradeInputs(
    values.quantity,
    values.grossCash,
    unitPrice,
    currency,
  );
  const grossCash = decimal(
    trade && !showSourceFields ? calculatedTrade.gross : values.grossCash,
  );
  const hasMatch = Boolean(origin ? matchedHistory : matchedReceipt);
  const duplicateConfirmed =
    !preview?.possible_duplicate_id || (ack && hasMatch);
  const netDividend = values.kind === "DIVIDEND" && netOnly;
  const predictedNet =
    !manual && security && !netDividend ? decimal(values.amount) : "";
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
    setForm((current) => ({
      ...current,
      values: { ...current.values, [key]: value },
    }));
    setError("");
  };
  async function getPreview(event: FormEvent) {
    event.preventDefault();
    if (pending || !values.kind) return;
    if (showSourceFields && separateCurrency && !settlementConfirmed) {
      setError(
        "Confirm the settlement currency and amounts shown on your broker’s booking.",
      );
      return;
    }
    if (trade && !showSourceFields && !calculatedTrade.calculated) {
      setError(
        "Enter two positive values for quantity, gross amount or price per share.",
      );
      return;
    }
    setPending(true);
    onLock?.(true);
    setError("");
    setAck(false);
    try {
      let sourceSha = form.sourceSha;
      if (!sourceSha) {
        const token = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(prepared?.sourceId ?? crypto.randomUUID()),
        );
        sourceSha = Array.from(new Uint8Array(token), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        changeForm("sourceSha", sourceSha);
      }
      const snapshotId = edit
        ? edit.receipt.draft.balance_snapshot_id
        : snapshot &&
            snapshotDay &&
            values.activityDate >= snapshotDay &&
            !(sameDayConfirmation && includedInSnapshot === snapshot.id)
          ? snapshot.id
          : undefined;
      const draft: ActivityDraft = {
        source_sha256: sourceSha,
        ...(edit
          ? { source_method: edit.receipt.draft.source_method ?? "SCREENSHOT" }
          : manual
            ? { source_method: "MANUAL" }
            : {}),
        account_label: values.accountLabel.trim() || `${currency} cash`,
        ...(snapshotId ? { balance_snapshot_id: snapshotId } : {}),
        broker_reference: values.sourceRecordId.trim() || null,
        kind: values.kind,
        booking_date: values.activityDate,
        currency,
        ...(security
          ? {
              listing_id: listing?.listing_id,
              ...(netDividend
                ? { net_cash: decimal(values.amount) }
                : {
                    gross_cash: grossCash,
                    fees: decimal(values.fees),
                    taxes: decimal(values.taxes),
                  }),
            }
          : { amount: decimal(values.amount) }),
        ...(trade
          ? {
              quantity: decimal(
                showSourceFields ? values.quantity : calculatedTrade.quantity,
              ),
              ...(separateCurrency
                ? { settlement_currency_confirmed: true }
                : {}),
              trade_date: values.tradeDate || null,
              settlement_date: values.settlementDate || null,
            }
          : {}),
      };
      const result = edit
        ? await edit.preview(draft)
        : await activityRequest(endpoint + "/preview", draft);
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
      onLock?.(false);
    }
  }
  async function approve() {
    if (!preview || pending || mismatch || !duplicateConfirmed) return;
    setPending(true);
    onLock?.(true);
    setError("");
    const submittedDraft = draftKey ? readPortfolioSession(draftKey) : null;
    try {
      if (edit) {
        await edit.approve(preview, preview.possible_duplicate_id ?? undefined);
        edit.onSaved();
        return;
      }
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
      if (draftKey && readPortfolioSession(draftKey) === submittedDraft)
        writePortfolioSession(draftKey, null);
      onSaved?.(result, Boolean(preview.existing_id));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The receipt could not be verified.",
      );
    } finally {
      setPending(false);
      onLock?.(false);
    }
  }
  if (preview)
    return (
      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-lg font-semibold">
          {preview.existing_id
            ? "Already saved"
            : edit
              ? "Review correction"
              : manual
                ? "Review transaction"
                : "Review import"}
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
            {preview.cash_effect.startsWith("-")
              ? "Debited from"
              : /^0(?:\.0+)?$/.test(preview.cash_effect)
                ? "No movement in"
                : "Credited to"}{" "}
            {preview.draft.currency} cash
            {preview.quantity_effect
              ? " · " + quantity(preview.quantity_effect) + " shares"
              : ""}
          </p>
        </div>
        <dl className="grid gap-3 border-y py-3 text-sm sm:grid-cols-2">
          {[
            [
              "Broker account",
              showSourceFields ? preview.draft.account_label : null,
            ],
            ["Booking date", dateOnly(preview.draft.booking_date)],
            [
              "Broker reference",
              showSourceFields ? preview.draft.broker_reference : null,
            ],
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
            [
              "Settlement currency",
              showSourceFields && preview.draft.settlement_currency_confirmed
                ? preview.draft.currency + " · broker confirmed"
                : null,
            ],
            ["Fees", preview.draft.fees],
            ["Taxes", preview.draft.taxes],
            [
              "Dividend basis",
              netDividend ? "Net credit only · breakdown unavailable" : null,
            ],
            ["Trade date", showSourceFields ? preview.draft.trade_date : null],
            [
              "Settlement date",
              showSourceFields ? preview.draft.settlement_date : null,
            ],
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
            This transaction is already on file. Open its receipt to inspect it.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {edit
              ? "The original booking stays in history."
              : "Save this settled booking for ledger reconciliation."}
          </p>
        )}
        {preview.possible_duplicate_id && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Similar saved booking</h3>
            {origin && matchedHistory ? (
              <div className="space-y-1 rounded-lg border p-3 text-sm">
                <p className="font-medium">
                  {
                    {
                      ACCEPTED_LEDGER: "Matching booked transaction",
                      BROKER_HISTORY:
                        matchedHistory.source === "PARQET_EXPORT"
                          ? "Matching Parqet export booking"
                          : "Matching imported broker history",
                      AMENDED_CAPTURE: "Matching corrected transaction",
                    }[origin]
                  }
                </p>
                <p className="text-muted-foreground">
                  {dateOnly(matchedHistory.draft.booking_date)} ·{" "}
                  {transactionKinds[matchedHistory.draft.kind]}
                  {matchedHistory.listing &&
                    " · " +
                      matchedHistory.listing.ticker +
                      " · " +
                      matchedHistory.listing.venue}
                </p>
                <p>
                  {matchedHistory.cash_effect != null &&
                    matchedHistory.draft.currency && (
                      <CashEffect
                        value={matchedHistory.cash_effect}
                        currency={matchedHistory.draft.currency}
                      />
                    )}
                  {matchedHistory.quantity_effect != null &&
                    " · " +
                      quantity(matchedHistory.quantity_effect) +
                      " shares"}
                </p>
              </div>
            ) : matchedReceipt ? (
              <div className="rounded-lg border">
                <ReceiptRow receipt={matchedReceipt} />
              </div>
            ) : historical.error ||
              matching.error ||
              historical.data ||
              matching.data ? (
              <Button
                size="sm"
                variant="outline"
                onClick={origin ? historical.retry : matching.retry}
              >
                Retry matching transaction
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground" role="status">
                Checking matching transaction…
              </p>
            )}
          </div>
        )}
        {preview.possible_duplicate_id && (
          <label className="flex items-start gap-2 rounded-lg border border-warning/40 p-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={ack}
              disabled={!hasMatch}
              onChange={(e) => setAck(e.target.checked)}
            />
            I checked the matching transaction and confirmed this is a separate
            booking.
          </label>
        )}
        {error && (
          <p className="text-sm text-warning" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending || Boolean(mismatch) || !duplicateConfirmed}
            onClick={() => void approve()}
          >
            <Check aria-hidden="true" />
            {pending
              ? "Checking…"
              : preview.existing_id
                ? "View saved receipt"
                : edit
                  ? "Save correction"
                  : manual
                    ? "Save transaction"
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
      <h2 className="text-lg font-semibold">
        {edit ? "Correct transaction" : "Transaction details"}
      </h2>
      {initial && (
        <p className="mt-1 text-sm text-muted-foreground">
          {confidence === null
            ? "Text recognition was unavailable. Enter the fields from the image."
            : confidence < 70
              ? "Some text was hard to read. Check each field against the image."
              : "Check the extracted fields against the image."}
        </p>
      )}
      {initial && initial.warnings.length > 0 && (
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
          className="grid min-w-0 gap-x-3 gap-y-3 min-[375px]:grid-cols-2"
        >
          <label className="block text-sm font-medium">
            Activity type
            <select
              className={fieldClass}
              required
              value={values.kind}
              onChange={(e) => {
                const kind = e.target.value as BrokerActivityDraft["kind"];
                setSettlementConfirmed(false);
                if (!manual || edit) return change("kind", kind);
                setForm((current) => ({
                  ...current,
                  values: {
                    ...current.values,
                    kind,
                    amount: "",
                    grossCash: "",
                    quantity: "",
                    fees: "0",
                    taxes: "0",
                    tradeDate: "",
                    settlementDate: "",
                  },
                  unitPrice: "",
                }));
                setError("");
              }}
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
          {showSourceFields && (
            <Field
              label="Broker account"
              required
              maxLength={120}
              value={values.accountLabel}
              placeholder="Account nickname"
              onChange={(e) => change("accountLabel", e.target.value)}
            />
          )}
          <label className="block min-w-0 text-sm font-medium">
            Cash currency
            <select
              aria-label="Cash currency"
              className={fieldClass}
              required
              value={currency}
              onChange={(e) => {
                setSettlementConfirmed(false);
                change("currency", e.target.value);
              }}
            >
              {!currency && <option value="">Select cash currency</option>}
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          {security && (
            <ListingChoice
              portfolioId={portfolioId}
              available={anchor.data?.listings ?? []}
              hint={values.securityHint}
              listing={listing}
              onChange={(item) => {
                changeForm("selectedListing", item);
                setSettlementConfirmed(false);
              }}
            />
          )}
          {showSourceFields && separateCurrency && listing && (
            <label className="flex items-start gap-2 rounded-lg border border-warning/40 px-3 py-2 text-sm min-[375px]:col-span-2">
              <input
                type="checkbox"
                className="mt-1"
                required
                checked={settlementConfirmed}
                onChange={(e) => setSettlementConfirmed(e.target.checked)}
              />
              <span>
                {listing.ticker} is quoted in {listing.currency}. I confirm the
                broker booked this trade in {values.currency}, including its
                price, fees and taxes.
              </span>
            </label>
          )}
          {trade && (
            <>
              <MoneyField
                label="Quantity"
                value={
                  showSourceFields ? values.quantity : calculatedTrade.quantity
                }
                onChange={(v) => change("quantity", v)}
                required={showSourceFields}
                calculated={
                  !showSourceFields && calculatedTrade.calculated === "quantity"
                }
              />
              {!showSourceFields && (
                <>
                  <MoneyField
                    label={`Gross trade amount · ${currency}`}
                    value={calculatedTrade.gross}
                    onChange={(v) => change("grossCash", v)}
                    required={false}
                    calculated={calculatedTrade.calculated === "gross"}
                  />
                  <MoneyField
                    label={`Price per share · ${currency}`}
                    value={calculatedTrade.price}
                    onChange={(value) => changeForm("unitPrice", value)}
                    required={false}
                    calculated={calculatedTrade.calculated === "price"}
                  />
                  <p className="min-[375px]:col-span-2 text-xs text-muted-foreground">
                    {calculatedTrade.calculated
                      ? `${{ quantity: "Quantity", gross: "Gross amount", price: "Price per share" }[calculatedTrade.calculated]} is calculated. Clear one entered value to use a different pair.`
                      : "Enter any two trade amounts. The third is calculated."}
                    {separateCurrency && listing
                      ? ` Enter amounts in ${currency}. The listing is quoted in ${listing.currency}.`
                      : ""}
                  </p>
                </>
              )}
            </>
          )}
          {values.kind === "DIVIDEND" && (
            <label className="min-[375px]:col-span-2 text-sm font-medium">
              Dividend basis
              <select
                className={fieldClass}
                value={netOnly ? "net" : "gross"}
                onChange={(e) =>
                  changeForm("netOnly", e.target.value === "net")
                }
              >
                <option value="gross">Gross amount, fees and taxes</option>
                <option value="net">Net credit only</option>
              </select>
            </label>
          )}
          {values.kind &&
            (!security || netDividend ? (
              <div>
                <MoneyField
                  label={netDividend ? "Net credit" : "Cash amount"}
                  value={values.amount}
                  onChange={(v) => change("amount", v)}
                />
                {(values.kind === "DEPOSIT" ||
                  values.kind === "WITHDRAWAL") && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {values.kind === "DEPOSIT"
                      ? "Cash into this account."
                      : "Cash out of this account."}
                  </p>
                )}
              </div>
            ) : (
              <>
                {(!trade || showSourceFields) && (
                  <MoneyField
                    label={
                      trade
                        ? `Gross cash amount · ${currency}`
                        : "Gross cash amount"
                    }
                    value={values.grossCash}
                    onChange={(v) => change("grossCash", v)}
                  />
                )}
                <details
                  open={manual ? undefined : true}
                  className="min-[375px]:col-span-2 rounded-lg border px-3 py-2"
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    Fees and taxes
                    {manual && values.fees === "0" && values.taxes === "0"
                      ? " · 0"
                      : ""}
                  </summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
                    {!manual && (
                      <MoneyField
                        label="Net cash on confirmation (optional)"
                        required={false}
                        value={values.amount}
                        onChange={(v) => change("amount", v)}
                      />
                    )}
                    {!manual && values.amount && (
                      <label className="text-sm font-medium">
                        Net cash direction
                        <select
                          className={fieldClass}
                          value={direction}
                          onChange={(e) =>
                            setNetDirection(
                              e.target.value as "DEBIT" | "CREDIT",
                            )
                          }
                        >
                          <option value="DEBIT">Debit · cash paid</option>
                          <option value="CREDIT">Credit · cash received</option>
                        </select>
                      </label>
                    )}
                    {!manual && (
                      <p className="min-[375px]:col-span-2 text-xs text-muted-foreground">
                        Enter cash amounts in{" "}
                        {values.currency || "one currency"}. Enter zero only for
                        confirmed zero charges.
                      </p>
                    )}
                  </div>
                </details>
              </>
            ))}
          {showSourceFields && (
            <Field
              label="Broker reference (optional)"
              maxLength={120}
              value={values.sourceRecordId}
              onChange={(e) => change("sourceRecordId", e.target.value)}
            />
          )}
          {showSourceFields && trade && (
            <details
              className="min-[375px]:col-span-2"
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
          {sameDayConfirmation && snapshot && (
            <label className="flex items-start gap-2 text-sm min-[375px]:col-span-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={includedInSnapshot === snapshot.id}
                onChange={(event) =>
                  setIncludedInSnapshot(
                    event.target.checked ? snapshot.id : null,
                  )
                }
              />
              Already included in my {dateOnly(values.activityDate)} balance
              confirmation
            </label>
          )}
          {error && (
            <p
              role="alert"
              className="min-[375px]:col-span-2 text-sm text-warning"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 min-[375px]:col-span-2">
            <Button type="submit">
              {pending
                ? "Checking…"
                : edit
                  ? "Review changes"
                  : manual
                    ? "Review transaction"
                    : "Preview import"}
              <ArrowRight aria-hidden="true" />
            </Button>
            {edit && (
              <Button type="button" variant="outline" onClick={edit.onCancel}>
                Cancel
              </Button>
            )}
            {draftKey &&
              (form.sourceSha ||
                values.amount ||
                values.quantity ||
                values.grossCash ||
                unitPrice ||
                selectedListing) && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    writePortfolioSession(draftKey, null);
                    setIncludedInSnapshot(null);
                    setError("");
                  }}
                >
                  Discard draft
                </Button>
              )}
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
