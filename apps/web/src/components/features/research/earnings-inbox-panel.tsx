"use client";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { ReviewWorkspace } from "./review-workspace";
import { GrowthSensitivity } from "./valuation-comparison";
import { ReleaseCheckPanel } from "./release-check-panel";
import { EarningsPublicationForm } from "./earnings-publication-form";
import Link from "next/link";
import { useState } from "react";
import { PendingOrError } from "@/components/app/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import { dateTime } from "@/lib/display";
import { isPortfolios } from "@/lib/domain-contracts";
import { isEarningsInbox, type EarningsInbox } from "@/lib/earnings-inbox";

export function EarningsInboxPanel({
  portfolioId,
  listingId,
  draftId,
}: {
  portfolioId?: string;
  listingId?: string;
  draftId?: string;
}) {
  const portfolios = useResearch("portfolios", isPortfolios);
  const [review, setReview] = useState<EarningsInbox["rows"][number]>();
  const [selected, setSelected] = useState(portfolioId ?? "");
  const [focusListing, setFocusListing] = useState(listingId);
  const [focusDraft, setFocusDraft] = useState(draftId);
  const id = selected
    ? (portfolios.data?.find((portfolio) => portfolio.id === selected)?.id ??
      "")
    : (portfolios.data?.[0]?.id ?? "");
  const inbox = useResearch(
    `portfolios/${id}/earnings-inbox`,
    isEarningsInbox,
    0,
    Boolean(id),
  );
  const earningsPage = useListPage(
    (inbox.data?.rows ?? [])
      .filter(
        (row) => row.url && (!focusListing || row.listing_id === focusListing),
      )
      .sort((a, b) =>
        focusListing
          ? Number(!!b.historical_booking_review) -
            Number(!!a.historical_booking_review)
          : 0,
      ),
    id + ":" + (focusListing ?? ""),
    4,
  );
  if (!portfolios.data)
    return <PendingOrError error={portfolios.error} retry={portfolios.retry} />;
  if (!portfolios.data.length) return <p>No portfolio available.</p>;
  const data = inbox.data;
  const replay = data?.booking_replay;
  const holding =
    replay && focusListing
      ? data?.rows.find(
          (r) =>
            r.company_id === replay.company_id && r.listing_id === focusListing,
        )
      : undefined;
  const prior = data?.rows.find(
    (r) =>
      r.listing_id === focusListing &&
      r.historical_booking_review &&
      r.assessment_id,
  );
  if (review)
    return (
      <ReviewWorkspace
        portfolio={id}
        row={review}
        close={() => {
          setReview(undefined);
          inbox.retry();
        }}
      />
    );
  return (
    <section
      id="earnings-inbox"
      aria-label="Portfolio earnings inbox"
      className="scroll-mt-20 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Earnings inbox</h2>
        {(portfolios.data.length > 1 || !id) && (
          <select
            aria-label="Portfolio"
            value={id}
            onChange={(e) => {
              setSelected(e.target.value);
              setFocusListing(undefined);
              setFocusDraft(undefined);
            }}
          >
            {!id && (
              <option value="" disabled>
                Choose a portfolio
              </option>
            )}
            {portfolios.data.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {!id ? (
        <p>Select a portfolio to open its earnings inbox.</p>
      ) : !data ? (
        <PendingOrError error={inbox.error} retry={inbox.retry} />
      ) : !data.snapshot_id ? (
        <p>No complete holdings snapshot is available.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {data.listing_count} held listings · {data.modeled_count} with an
            accepted model · Holdings as of {data.effective_at?.slice(0, 10)}
          </p>
          {replay && holding && !focusDraft && (
            <BookingComparison replay={replay} listing={holding.listing_id} />
          )}
          {prior && !focusDraft && replay?.state === "REVIEW" && (
            <section
              aria-label="Recorded review"
              className="space-y-2 rounded-xl border bg-card p-4 text-sm"
            >
              <strong>
                Recorded review · {prior.outcome.replaceAll("_", " ")}
              </strong>
              <p>{prior.comparison}</p>
              {prior.reviewed_revision_id &&
                prior.reviewed_revision_id !== prior.current_revision_id && (
                  <p>Earlier model revision · Recheck before use</p>
                )}
              <p>
                {prior.retention
                  ? "Assumptions unchanged · Next check · " +
                    prior.retention.next_check
                  : prior.reopen_trigger}
              </p>
              <a
                className="underline"
                href={"#assessment-" + prior.assessment_id}
              >
                Open assessment →
              </a>
            </section>
          )}
          {holding?.current_revision_id &&
            !focusDraft &&
            replay?.state === "REVIEW" && (
              <GrowthSensitivity
                key={holding.current_revision_id + data.snapshot_id}
                snapshot={data.snapshot_id}
                revision={holding.current_revision_id}
                number={holding.proposal_id ? null : holding.revision_number}
                portfolio={id}
                listing={holding.listing_id}
              />
            )}
          {focusListing && (
            <p className="flex flex-wrap gap-2 text-sm text-muted-foreground">
              {data.rows.find((row) => row.listing_id === focusListing)
                ?.listing ?? "Selected listing"}
              <button
                type="button"
                className="font-medium text-primary underline"
                onClick={() => {
                  setFocusListing(undefined);
                  setFocusDraft(undefined);
                }}
              >
                Show all holdings
              </button>
            </p>
          )}
          {!data.listing_count && <p>No positive holdings in this snapshot.</p>}
          {data.listing_count > 0 && !data.rows.some((r) => r.url) && (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No earnings publications recorded for these holdings yet.
            </p>
          )}
          {focusListing && !focusDraft && earningsPage.total === 0 && (
            <p className="text-sm text-muted-foreground">
              No recorded earnings publications for the selected listing.
            </p>
          )}
          {!focusDraft &&
            earningsPage.items.map((r, i) => (
              <Card
                id={
                  r.assessment_id ? "assessment-" + r.assessment_id : undefined
                }
                key={[r.listing_id, r.url, r.proposal_id, i].join("/")}
              >
                <CardContent className="space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="font-semibold">{r.company}</h3>
                    <span className="text-xs text-muted-foreground">
                      {r.listing}
                    </span>
                    <Badge variant="outline">
                      {r.assessment_id && r.outcome === "RETAIN" && !r.retention
                        ? "Research recommendation"
                        : r.outcome.replaceAll("_", " ")}
                    </Badge>
                  </div>
                  <p>
                    <a
                      className="underline"
                      href={r.url!}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {r.title}
                    </a>{" "}
                    <span className="block text-xs text-muted-foreground">
                      {[r.period, r.published_at?.slice(0, 10)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </p>
                  {r.passage && (
                    <blockquote className="border-l-2 pl-3 text-sm">
                      {r.passage}
                    </blockquote>
                  )}
                  {r.comparison && <p>{r.comparison}</p>}
                  {r.rationale && <p className="text-sm">{r.rationale}</p>}
                  {r.impact_bps != null ? (
                    <p className="rounded-md bg-muted/60 px-3 py-2 text-sm font-medium tabular-nums">
                      {r.return_label ?? "Enterprise IRR"}{" "}
                      {(Number(r.irr_before) * 100).toFixed(2)}% →{" "}
                      {(Number(r.irr_after) * 100).toFixed(2)}% (
                      {Number(r.impact_bps).toFixed(2)} bp)
                      {r.crosses_hurdle &&
                        (r.return_label === "Shareholder IRR"
                          ? " · Crosses 15% equity hurdle"
                          : " · Crosses 15% enterprise return")}
                      {r.comparison_price_date &&
                        ` · Price as of ${r.comparison_price_date}`}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {r.revision_number == null
                        ? "No accepted model for this listing"
                        : r.proposal_id
                          ? `Comparable IRR unavailable · ${r.price_status ?? "Preview required"}`
                          : r.assessment_id &&
                              r.outcome === "RETAIN" &&
                              !r.retention
                            ? "Research suggests keeping the assumption"
                            : r.outcome === "RETAIN" || r.outcome === "KEEP"
                              ? "Accepted assumption retained"
                              : "No valuation comparison recorded"}
                    </p>
                  )}
                  {r.retention ? (
                    <section
                      aria-label="Investor decision"
                      className="space-y-1 rounded-lg border bg-muted/20 p-3 text-sm [overflow-wrap:anywhere]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">Assumptions unchanged</Badge>
                        <span className="text-xs text-muted-foreground">
                          Investor · r{r.revision_number} · v
                          {r.retention.version} ·{" "}
                          {dateTime(r.retention.recorded_at)}
                        </span>
                      </div>
                      <p>{r.retention.reasoning}</p>
                      <p>
                        <strong>Next check</strong> · {r.retention.next_check}
                      </p>
                    </section>
                  ) : (
                    r.reopen_trigger && (
                      <p className="text-sm text-muted-foreground">
                        Review again · {r.reopen_trigger}
                        {r.reopen_on ? ` · ${r.reopen_on}` : ""}
                      </p>
                    )
                  )}
                  {r.decision_note && (
                    <p className="text-sm">Reviewer note · {r.decision_note}</p>
                  )}
                  {r.assessment_id &&
                    (r.assumption_review_available ??
                      r.release_check_available) && (
                      <button
                        className="mr-4 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
                        onClick={() => setReview(r)}
                      >
                        Discuss assumptions
                      </button>
                    )}
                  <Link
                    className="text-sm underline"
                    href={`/portfolio/company/${r.company_id}?view=valuation&listing=${r.listing_id}${r.model_id ? `&model=${r.model_id}&desk=reviews` : ""}${r.proposal_id ? `&proposal=${r.proposal_id}#model-proposals-title` : ""}`}
                  >
                    {r.proposal_id ? "Open proposal" : "Open valuation"}
                  </Link>
                </CardContent>
              </Card>
            ))}
          {!focusDraft && (
            <ListPagination list={earningsPage} label="earnings reports" />
          )}
          {!focusListing && data.rows.some((r) => !r.url) && (
            <section className="rounded-md border p-3">
              <h3 className="font-semibold text-sm">
                Holdings without a recorded earnings publication (
                {data.rows.filter((r) => !r.url).length})
              </h3>
              <ul className="mt-2 divide-y">
                {data.rows
                  .filter((r) => !r.url)
                  .map((r) => (
                    <li
                      className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                      key={r.listing_id}
                    >
                      {r.company_id ? (
                        <Link
                          href={`/portfolio/company/${r.company_id}?view=valuation&listing=${r.listing_id}`}
                        >
                          {r.company} · {r.listing}
                        </Link>
                      ) : (
                        <span>{r.listing}</span>
                      )}
                      <span>
                        {r.revision_number
                          ? `Model revision ${r.revision_number}`
                          : "No accepted model"}
                      </span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
          <section
            id="issuer-release-drafts"
            className="scroll-mt-20 rounded-xl border bg-card p-4"
          >
            <h3 className="text-sm font-semibold">
              Check or record an earnings release
            </h3>
            <div className="mt-4 space-y-4">
              <ReleaseCheckPanel
                key={id + data.snapshot_id + "-releases"}
                portfolio={id}
                snapshot={data.snapshot_id}
                rows={
                  focusListing
                    ? data.rows.filter((row) => row.listing_id === focusListing)
                    : data.rows
                }
                focusDraftId={focusDraft}
                refresh={inbox.retry}
              />
              <EarningsPublicationForm
                key={id + data.snapshot_id}
                portfolio={id}
                snapshot={data.snapshot_id}
                refresh={inbox.retry}
              />
            </div>
          </section>
        </>
      )}
    </section>
  );
}

function BookingComparison({
  replay,
  listing,
}: {
  replay: NonNullable<EarningsInbox["booking_replay"]>;
  listing: string;
}) {
  const gap = replay.gap_tenths;
  return (
    <section
      aria-label="Booking historical replay"
      className="space-y-3 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Booking · Q3 2026</strong>
        <Badge variant="outline">Historical · Read only</Badge>
      </div>
      <p>Room nights booked · Worldwide, year over year</p>
      {replay.state === "CORRECTION" ? (
        <div>
          Correction detected · Recheck the filing before comparison.
          {replay.correction_ids.map((id) => (
            <p className="break-all text-xs" key={id}>
              {id}
            </p>
          ))}
        </div>
      ) : replay.state === "MISSING" ? (
        <p>
          Evidence incomplete · Verify both releases and the quarterly filing.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1 text-center text-xs">
            {[
              [
                "Outlook",
                `${replay.low_tenths / 10}–${replay.high_tenths / 10}%`,
                "04 Aug",
              ],
              [
                "Reported",
                replay.actual_tenths === null
                  ? "—"
                  : `${replay.actual_tenths / 10}%`,
                "03 Nov",
              ],
              [
                "Outside range",
                gap === null ? "—" : `${gap > 0 ? "+" : ""}${gap / 10} pp`,
                "YoY",
              ],
            ].map(([label, value, when]) => (
              <div className="rounded-lg bg-muted px-1 py-3" key={label}>
                {label}
                <strong className="block text-lg tabular-nums">{value}</strong>
                {when}
              </div>
            ))}
          </div>
          <p>
            {replay.state === "IN_RANGE"
              ? "Within guidance · No volume signal for a change."
              : "Review demand durability · Did holiday timing or cancellations shift bookings between quarters?"}
          </p>
          <p className="text-muted-foreground">
            Earlier bookings can shift volume across quarters without changing
            annual stays. Check cancellations, room rates, take rate and Q4
            guidance of 1–3% before revising annual revenue.
          </p>
        </>
      )}
      <div className="flex flex-wrap gap-3 text-primary underline">
        <a href="https://www.sec.gov/Archives/edgar/data/1075531/000107553126000036/q2-26bkngearningsrelease.htm">
          Q2 outlook
        </a>
        <a href="https://www.sec.gov/Archives/edgar/data/1075531/000107553126000044/q3-26bkngearningsrelease.htm">
          Q3 units sold
        </a>
        <a href="https://www.sec.gov/Archives/edgar/data/1075531/000107553126000045/0001075531-26-000045-index.html">
          10-Q
        </a>
        <Link
          href={`/portfolio/company/${replay.company_id}?view=valuation&listing=${listing}&desk=reviews`}
        >
          Current model →
        </Link>
      </div>
    </section>
  );
}
