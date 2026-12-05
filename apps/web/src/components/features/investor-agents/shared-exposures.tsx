"use client";

import Link from "next/link";
import { AnalystPanel } from "./analyst-panel";
import {
  isExposureHistory,
  type ExposureAnalysis,
} from "@/lib/investor-agents";
import { dateOnly, dateTime, formatPercent, statusLabel } from "@/lib/display";
import { sourceRelationships } from "@/lib/model-narrative";
import { companyResearchHref } from "@/components/features/company/company-navigation";
import { textLink } from "@/components/features/company/earnings-expectations/capture-form";

function weight(value: string | null) {
  return formatPercent(value, 2, "Weight unavailable");
}
const coverageLabels = {
  MATCHED: "Evidence found",
  SEARCHED: "No matching evidence in searched sources",
  NO_EVIDENCE: "No source to check",
};

function EvidenceList({
  items,
  companyId,
}: {
  items: ExposureAnalysis["themes"][number]["holdings"][number]["evidence"];
  companyId: string;
}) {
  return (
    <ul className="mt-1 space-y-3">
      {items.map((e, i) => (
        <li className="space-y-1 break-words" key={e.url + ":" + i}>
          <p className="text-xs text-muted-foreground">
            {e.kind === "ACCEPTED_CONDITION"
              ? "Accepted condition"
              : "Issuer disclosure"}{" "}
            · {sourceRelationships[e.relationship]}
            {e.published_on ? " · " + dateOnly(e.published_on) : ""}
          </p>
          <p>{e.excerpt}</p>
          <p className="text-xs">
            <a
              className={textLink}
              href={e.url}
              target="_blank"
              rel="noreferrer"
            >
              {e.title}
            </a>{" "}
            · {e.locator}
          </p>
          {e.model_id && (
            <Link
              className={textLink + " text-xs"}
              href={
                companyResearchHref(companyId, {
                  modelId: e.model_id,
                  view: "valuation",
                  fromPortfolio: true,
                }) + "&desk=narrative"
              }
            >
              Inspect model narrative
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function Themes({
  result,
  previous,
}: {
  result: ExposureAnalysis;
  previous: ExposureAnalysis | null;
}) {
  const themes = [...result.themes].sort((a, b) =>
    a.portfolio_weight === null
      ? b.portfolio_weight === null
        ? 0
        : 1
      : b.portfolio_weight === null
        ? -1
        : Number(b.portfolio_weight) - Number(a.portfolio_weight),
  );
  const removed =
    previous?.themes.filter((p) => !themes.some((t) => t.key === p.key)) ?? [];
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Shared themes</dt>
          <dd className="text-lg font-semibold tabular-nums">
            {result.status === "UNAVAILABLE" ? "Unavailable" : themes.length}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Holdings checked</dt>
          <dd className="text-lg font-semibold tabular-nums">
            {result.reviewed_count} / {result.holding_count}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Coverage</dt>
          <dd className="font-semibold">
            {result.status === "READY"
              ? "Reviewed"
              : result.status === "PARTIAL"
                ? "Partial"
                : "Unavailable"}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        {result.holdings_as_of
          ? "Holdings as of " + dateTime(result.holdings_as_of)
          : "Holdings date unavailable"}{" "}
        ·{" "}
        {result.valuation_as_of
          ? "Valuation as of " + dateTime(result.valuation_as_of)
          : "Valuation date unavailable"}
      </p>
      {!themes.length && (
        <p className="rounded-lg border border-dashed p-3 text-sm">
          {result.status === "UNAVAILABLE"
            ? "Shared exposures could not be assessed."
            : "The reviewed evidence did not establish a shared theme for two holdings."}
        </p>
      )}
      {themes.length > 0 && (
        <div>
          <p className="mb-2 text-xs text-muted-foreground">
            Weights cover the holdings linked to each theme. A holding can
            appear in more than one theme.
          </p>
          <ul className="space-y-2">
            {themes.map((t) => {
              const prior = previous?.themes.find((p) => p.key === t.key);
              return (
                <li key={t.key}>
                  <details className="rounded-lg border p-3 text-sm">
                    <summary className="cursor-pointer rounded-sm focus-visible:outline-ring">
                      <span className="ml-1 font-semibold">{t.label}</span>
                      <span className="ml-2 inline-flex items-baseline gap-1 text-xs text-muted-foreground">
                        <strong className="text-sm text-foreground tabular-nums">
                          {weight(t.portfolio_weight)}
                        </strong>{" "}
                        · {t.company_count} holdings
                      </span>
                      {t.portfolio_weight !== null && (
                        <span
                          aria-hidden="true"
                          className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted"
                        >
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{
                              width:
                                Math.min(
                                  100,
                                  Math.max(0, Number(t.portfolio_weight) * 100),
                                ) + "%",
                            }}
                          />
                        </span>
                      )}
                    </summary>
                    {previous && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {prior
                          ? "Previous run · " +
                            weight(prior.portfolio_weight) +
                            " · " +
                            prior.company_count +
                            " holdings"
                          : "Newly identified in this run"}
                      </p>
                    )}
                    <ul className="mt-2 divide-y">
                      {t.holdings.map((h) => (
                        <li key={h.company_id} className="py-2">
                          <div className="flex items-baseline justify-between gap-2">
                            <Link
                              href={companyResearchHref(h.company_id, {
                                view: "overview",
                                fromPortfolio: true,
                              })}
                              className={textLink}
                            >
                              {h.name}
                            </Link>
                            <span className="text-xs tabular-nums">
                              {weight(h.weight)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {h.basis === "REVIEWED_CONDITION"
                              ? "Reviewed model condition"
                              : "Issuer-sourced review lead"}
                          </p>
                          <EvidenceList
                            items={h.evidence}
                            companyId={h.company_id}
                          />
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {removed.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Previously identified, absent in this review ·{" "}
          {removed.map((r) => r.label).join(", ")}
        </p>
      )}
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          Coverage and limitations
        </summary>
        <p className="mt-2 text-xs text-muted-foreground">
          Holdings status · {statusLabel(result.holdings_freshness)}
        </p>
        <ul className="mt-2 space-y-1 text-sm">
          {result.limitations.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        <ul className="mt-2 max-h-80 divide-y overflow-y-auto">
          {result.coverage.map((c) => (
            <li key={c.company_id} className="py-2">
              <strong>{c.name}</strong> · {coverageLabels[c.status]}
              <p className="text-xs text-muted-foreground">{c.reason}</p>
              {!!c.review_leads?.length && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer">
                    Review leads ({c.review_leads.length})
                  </summary>
                  <EvidenceList
                    items={c.review_leads}
                    companyId={c.company_id}
                  />
                </details>
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function SharedExposures({
  portfolioId,
  detailsHref,
}: {
  portfolioId: string;
  detailsHref?: string;
}) {
  return (
    <AnalystPanel
      title="Shared exposures"
      question="Which holdings depend on the same business outcome?"
      action="Review portfolio exposure"
      path={"portfolios/" + portfolioId + "/agents/shared-exposures"}
      validate={isExposureHistory}
      detailsLink={
        detailsHref
          ? { href: detailsHref, label: "View shared exposures in Risk" }
          : undefined
      }
    >
      {(run, prior) => (
        <Themes result={run.result} previous={prior?.result ?? null} />
      )}
    </AnalystPanel>
  );
}
