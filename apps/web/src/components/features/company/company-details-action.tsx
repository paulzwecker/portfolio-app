"use client";

import { MarkdownDocument } from "@/components/editor/markdown-document";
import { DecisionEditor } from "@/components/editor/writing-dialog";
import { useState, type ReactNode } from "react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { DataFreshnessIndicator } from "@/components/app/data-freshness-indicator";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import {
  lifecycleStates,
  type CompanyDetail,
  type Lifecycle,
  type ListingMarketData,
} from "@/lib/domain-contracts";
import { date, marketDate, quantity, statusLabel } from "@/lib/display";
import { formatPrice } from "./company-formatters";

export function CompanyDetailsAction({
  detail,
  market,
  marketLoading,
  lifecycleChanged,
  refreshAction,
}: {
  detail: CompanyDetail;
  market?: ListingMarketData;
  marketLoading: boolean;
  lifecycleChanged: () => void;
  refreshAction: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const quote = market?.latest;
  const native =
    quote?.split_adjusted_close == null && quote?.native_close != null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="min-h-9 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
        onClick={() => {
          setHasOpened(true);
          setOpen(true);
        }}
      >
        Company details
      </button>
      <DetailDrawer open={open} onOpenChange={setOpen} title="Company details">
        {hasOpened && (
          <div className="space-y-5 divide-y">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Data &amp; refresh</h3>
              {market ? (
                <DataFreshnessIndicator
                  state={
                    native
                      ? (market.native_freshness ?? "NO_DATA")
                      : market.freshness
                  }
                  observedAt={quote?.observed_at}
                  source={quote?.provider}
                  detail={
                    quote
                      ? `${marketDate(quote.market_date)} · ${statusLabel(quote.data_quality)}${native ? " · Unadjusted native close" : ""}${quote.provider === "EODHD_DEMO" ? " · Indicative test-drive data" : ""}`
                      : "No quote for this listing"
                  }
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {marketLoading
                    ? "Loading quote context…"
                    : "Quote unavailable for this listing."}
                </p>
              )}
              {refreshAction}
            </section>
            <section className="space-y-2 pt-4">
              <h3 className="text-sm font-semibold">Identity &amp; listings</h3>
              <p className="text-xs text-muted-foreground">
                Reporting currency ·{" "}
                {detail.company.reporting_currency ?? "Unknown"}
              </p>
              {detail.securities.length === 0 ? (
                <p className="border-t pt-3 text-sm text-muted-foreground">
                  No securities have been recorded.
                </p>
              ) : (
                <ul className="space-y-3 border-t pt-3">
                  {detail.securities.map((security) => {
                    const listings = detail.listings.filter(
                      (listing) => listing.security_id === security.id,
                    );
                    return (
                      <li key={security.id} className="min-w-0">
                        <p className="break-words text-sm font-medium">
                          {security.name}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {security.security_type.replaceAll("_", " ")} · Class{" "}
                          {security.share_class ?? "not specified"}
                        </p>
                        {security.underlying_security_id && (
                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            Underlying:{" "}
                            {detail.securities.find(
                              (item) =>
                                item.id === security.underlying_security_id,
                            )?.name ?? "Unspecified"}
                            ; share conversion ratio not recorded.
                          </p>
                        )}
                        {listings.length > 0 ? (
                          <ul className="mt-2 space-y-1">
                            {listings.map((listing) => (
                              <li
                                key={listing.id}
                                className="flex flex-wrap justify-between gap-x-3 gap-y-1 rounded-md bg-secondary/50 px-3 py-2 text-xs"
                              >
                                <span className="font-medium">
                                  {listing.ticker} · {listing.venue}
                                </span>
                                <span className="text-muted-foreground">
                                  {listing.currency ?? "Currency unknown"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-2 text-xs text-muted-foreground">
                            No listing recorded for this security.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            <section className="space-y-2 pt-4">
              <h3 className="text-sm font-semibold">Investment lifecycle</h3>
              <p className="text-xs text-muted-foreground">
                {detail.company.lifecycle
                  ? statusLabel(detail.company.lifecycle)
                  : "Unassigned"}
              </p>
              <LifecycleEditor detail={detail} changed={lifecycleChanged} />
              {detail.lifecycle_history.length > 0 && (
                <div className="pt-3">
                  <h4 className="text-sm font-medium">Lifecycle history</h4>
                  <ol className="mt-4 space-y-4">
                    {detail.lifecycle_history.map((event) => (
                      <li key={event.id} className="border-l-2 pl-3">
                        <p className="text-sm font-medium">
                          {event.previous_state ?? "Unassigned"} →{" "}
                          {event.new_state}
                        </p>
                        <MarkdownDocument value={event.reason} />
                        <p className="mt-2 text-xs text-muted-foreground">
                          Effective {date(event.effective_at)} · Recorded{" "}
                          {date(event.recorded_at)} · {event.actor}
                        </p>
                        {event.source && (
                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            Source: {event.source}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </section>
            <section className="space-y-2 pt-4">
              <h3 className="text-sm font-semibold">Holding evidence</h3>
              <p className="text-xs text-muted-foreground">
                Snapshot ·{" "}
                {detail.holding_snapshot?.completeness ?? "No snapshot"}
              </p>
              {detail.positions.length > 0 ? (
                <ul className="mt-4 space-y-3 border-t pt-3">
                  {detail.positions.map((position) => (
                    <li key={position.listing_id} className="min-w-0 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>
                          {position.ticker} · {position.venue}
                        </strong>
                        <StatusIndicator status={position.price_freshness} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {quantity(position.quantity)} shares ·{" "}
                        {position.currency ?? "Currency unknown"}
                        {position.price_date
                          ? ` · Price ${date(position.price_date)}`
                          : " · No dated price"}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Native value:{" "}
                        {position.native_market_value === null
                          ? "Unavailable"
                          : formatPrice(
                              position.native_market_value,
                              position.price_currency,
                            )}{" "}
                        · Portfolio value:{" "}
                        {position.base_market_value === null
                          ? position.valuation_status === "FX_UNAVAILABLE"
                            ? "FX unavailable"
                            : "Unavailable"
                          : formatPrice(
                              position.base_market_value,
                              detail.portfolio?.base_currency ?? null,
                            )}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">
                  {detail.holding_snapshot?.completeness === "COMPLETE"
                    ? "No holding in the complete snapshot."
                    : "No holding observed; data may be incomplete."}
                </p>
              )}
              {detail.positions.length > 0 &&
                detail.positions.some(
                  (position) => position.base_market_value === null,
                ) && (
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    Portfolio-currency value is incomplete where a usable price
                    or dated FX observation is missing.
                  </p>
                )}
            </section>
          </div>
        )}
      </DetailDrawer>
    </>
  );
}

function LifecycleEditor({
  detail,
  changed,
}: {
  detail: CompanyDetail;
  changed: () => void;
}) {
  const [state, setState] = useState<Lifecycle>(
    detail.company.lifecycle ?? "CANDIDATE",
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-5 space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const response = await fetch(
            `/api/research/companies/${detail.company.id}/lifecycle-transitions`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: AbortSignal.timeout(10000),
              body: JSON.stringify({
                new_state: state,
                expected_event_id: detail.company.lifecycle_event_id,
                actor: "LOCAL_USER",
                reason: reason.trim(),
                effective_at: new Date().toISOString(),
              }),
            },
          );
          if (!response.ok)
            throw new Error(
              response.status === 409
                ? "Lifecycle changed or is already selected. Reload before retrying."
                : "The change could not be saved. Check the services and try again.",
            );
          setReason("");
          changed();
        } catch (failure) {
          setError(
            failure instanceof Error && failure.message.startsWith("Lifecycle")
              ? failure.message
              : "The change could not be saved. Check the services and try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block text-xs font-medium">
        New lifecycle
        <select
          disabled={busy}
          value={state}
          onChange={(e) => setState(e.target.value as Lifecycle)}
          className="mt-2 block h-10 w-full rounded-md border bg-card px-2 text-sm"
        >
          {lifecycleStates.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-medium">
        Decision reason
        <textarea
          disabled={busy}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          maxLength={1000}
          rows={3}
          className="mt-2 block w-full rounded-md border bg-card p-2 text-sm"
        />
      </label>
      <DecisionEditor
        company={detail.company.id}
        scope={JSON.stringify([
          "lifecycle",
          detail.company.lifecycle_event_id,
          state,
        ])}
        context={
          "Lifecycle transition from " +
          (detail.company.lifecycle ?? "unassigned") +
          " to " +
          state
        }
        note={reason}
        limit={1000}
        disabled={busy}
        apply={setReason}
      />

      {error && (
        <div role="alert" className="space-y-2 text-xs text-destructive">
          <p>{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={changed}>
            Reload company
          </Button>
        </div>
      )}
      <Button
        size="sm"
        disabled={busy || !reason.trim() || state === detail.company.lifecycle}
      >
        {busy ? "Saving…" : "Record lifecycle decision"}
      </Button>
    </form>
  );
}
