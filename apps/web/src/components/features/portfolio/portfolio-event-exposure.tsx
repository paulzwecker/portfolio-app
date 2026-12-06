"use client";

import Link from "next/link";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { SourceReference } from "@/components/app/source-reference";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import { dateTime, formatPercent, statusLabel } from "@/lib/display";
import {
  isPortfolioRiskAssessments,
  type Overview,
  type RiskAssessmentEvidence,
} from "@/lib/domain-contracts";
import { sourceUrl } from "@/lib/earnings-expectations";
import { isExposureHistory } from "@/lib/investor-agents";
import { companyResearchHref } from "../company/company-navigation";
import { usePortfolioSession } from "./portfolio-session";

function words(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFKC")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function plural(word: string) {
  if (!/^[a-z]{3,}$/.test(word)) return word;
  if (/[^aeiou]y$/.test(word)) return word.slice(0, -1) + "ies";
  if (/(s|x|z|ch|sh)$/.test(word)) return word + "es";
  return word + "s";
}

function matches(query: string[], text: (string | null)[]) {
  const tokens = words(text.join(" "));
  const searchable = new Set(tokens.flatMap((word) => [word, plural(word)]));
  return query.every(
    (term) => searchable.has(term) || searchable.has(plural(term)),
  );
}

function evidenceHref(evidence: RiskAssessmentEvidence) {
  return [evidence.source_url, evidence.source_document_url].find(sourceUrl);
}

export function PortfolioEventExposure({ overview }: { overview: Overview }) {
  const portfolioId = overview.portfolio.id;
  const [input, setInput] = usePortfolioSession(
    `portfolio:event-exposure:${portfolioId}:input`,
    "",
  );
  const [query, setQuery] = usePortfolioSession(
    `portfolio:event-exposure:${portfolioId}:query`,
    "",
  );
  const terms = words(query);
  const searching = terms.length > 0;
  const assessments = useResearch(
    `portfolios/${portfolioId}/risk-assessments`,
    isPortfolioRiskAssessments,
  );
  const exposures = useResearch(
    `portfolios/${portfolioId}/agents/shared-exposures`,
    isExposureHistory,
    0,
    searching,
  );
  const accepted =
    assessments.data?.portfolio_id === portfolioId ? assessments.data : null;
  const history =
    exposures.data?.subject_id === portfolioId ? exposures.data : null;
  const analysis = history?.latest?.result;
  const held = new Map(
    overview.companies
      .filter(({ positions }) =>
        positions.some(
          ({ quantity }) => quantity !== null && Number(quantity) > 0,
        ),
      )
      .map((row) => [row.company.id, row]),
  );
  const activeFindings = (accepted?.current ?? [])
    .filter(({ portfolio_id }) => portfolio_id === portfolioId)
    .flatMap((revision) =>
      revision.findings.flatMap((finding) => {
        if (finding.status === "RESOLVED") return [];
        const holding = finding.company_id
          ? held.get(finding.company_id)
          : undefined;
        if (finding.scope === "COMPANY" && !holding) return [];
        return [{ finding, revision, holding }];
      }),
    );
  const findings = activeFindings.filter(({ finding }) =>
    matches(terms, [
      finding.title,
      finding.description,
      finding.rationale,
      statusLabel(finding.category),
      finding.company_name,
      ...finding.evidence.flatMap(
        ({ source_name, source_document_title, excerpt }) => [
          source_name,
          source_document_title,
          excerpt,
        ],
      ),
    ]),
  );
  const matchingThemes =
    analysis?.themes.filter(({ label }) => matches(terms, [label])) ?? [];
  const page = useListPage(findings, query, 6);
  const sourceErrors = [
    {
      unavailable: Boolean(
        assessments.error || (assessments.data && !accepted),
      ),
      label: "Reviewed risk findings",
      retry: assessments.retry,
    },
    {
      unavailable: Boolean(exposures.error || (exposures.data && !history)),
      label: "Saved exposure themes",
      retry: exposures.retry,
    },
  ].filter(({ unavailable }) => unavailable);
  const loading =
    (!assessments.data && !assessments.error) ||
    (!exposures.data && !exposures.error);
  const count = findings.length + matchingThemes.length;
  const suggestions = [
    ...new Set([
      ...(analysis?.themes.map(({ label }) => label) ?? []),
      ...activeFindings.map(({ finding }) => statusLabel(finding.category)),
    ]),
  ].slice(0, 4);

  function search(text: string) {
    setInput(text);
    setQuery(text.trim());
  }

  return (
    <Card role="region" aria-labelledby="event-exposure-title">
      <CardHeader>
        <h3
          id="event-exposure-title"
          className="text-xl font-semibold tracking-tight"
        >
          Event exposure
        </h3>
        <p className="text-sm text-muted-foreground">
          Search saved evidence from reviewed risk findings and portfolio
          exposure themes.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            search(input);
          }}
        >
          <input
            type="search"
            aria-label="Event or keyword"
            placeholder="e.g. export controls"
            maxLength={120}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              if (!event.target.value.trim()) setQuery("");
            }}
            className="h-10 min-w-0 max-w-md flex-1 basis-40 rounded-md border bg-background px-3 text-sm focus-visible:outline-ring"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!words(input).length}
          >
            Search evidence
          </Button>
        </form>
        {suggestions.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            aria-label="Saved evidence topics"
          >
            {suggestions.map((topic) => (
              <button
                type="button"
                key={topic}
                onClick={() => search(topic)}
                className="min-h-8 rounded-full border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {topic}
              </button>
            ))}
          </div>
        )}

        {searching && (
          <>
            {loading && (
              <p role="status" className="text-sm text-muted-foreground">
                Checking saved evidence…
              </p>
            )}
            {sourceErrors.map(({ label, retry }) => (
              <p key={label} role="status" className="text-sm text-warning">
                {label} could not be loaded.{" "}
                <button
                  type="button"
                  className="font-medium underline"
                  onClick={retry}
                >
                  Retry
                </button>
              </p>
            ))}
            {!loading && (accepted || history) && (
              <p
                role="status"
                className="break-words text-sm text-muted-foreground"
              >
                {count
                  ? `${count} ${count === 1 ? "match" : "matches"} for “${query}”.`
                  : `No matching evidence for “${query}” in the sources available. Exposure is unknown.`}
              </p>
            )}

            {findings.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-semibold">
                  Reviewed risk findings
                </h4>
                <ul className="space-y-2">
                  {page.items.map(({ finding, revision, holding }) => (
                    <li
                      key={finding.id}
                      className="space-y-2 rounded-lg border px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="min-w-0 break-words font-medium">
                          {finding.title}
                        </p>
                        <StatusIndicator
                          status={finding.severity}
                          label={`${statusLabel(finding.severity).toLowerCase()} severity`}
                          tone={
                            ["HIGH", "CRITICAL"].includes(finding.severity)
                              ? "warning"
                              : "neutral"
                          }
                        />
                      </div>
                      <p className="break-words text-sm text-muted-foreground">
                        {finding.description}
                      </p>
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {holding ? (
                          <>
                            <Link
                              href={`${companyResearchHref(holding.company.id, { view: "research", fromPortfolio: true })}#risk-assessments`}
                              className="font-medium text-primary hover:underline"
                            >
                              {holding.company.name}
                            </Link>
                            <span>
                              Current weight{" "}
                              {formatPercent(
                                holding.current_weight,
                                2,
                                "unavailable",
                              )}
                            </span>
                          </>
                        ) : (
                          <span>Portfolio-level finding</span>
                        )}
                        <span>Accepted {dateTime(revision.accepted_at)}</span>
                        {revision.holdings_snapshot_id !==
                          overview.snapshot?.id && (
                          <span>Earlier holdings snapshot</span>
                        )}
                        {finding.status === "UNDER_REVIEW" && (
                          <span>Under review</span>
                        )}
                      </p>
                      {finding.evidence.length > 0 && (
                        <ul
                          className="flex flex-wrap gap-x-3 gap-y-1.5"
                          aria-label="Finding sources"
                        >
                          {finding.evidence.map((evidence) => (
                            <li
                              key={evidence.id}
                              className="min-w-0 max-w-full"
                            >
                              <SourceReference
                                label={
                                  evidence.source_document_title ??
                                  evidence.source_name
                                }
                                href={evidenceHref(evidence)}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
                <ListPagination list={page} label="risk findings" />
              </div>
            )}

            {analysis && matchingThemes.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-sm font-semibold">
                    Saved exposure themes
                  </h4>
                  <a
                    href="#shared-exposures"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Inspect holdings and evidence
                  </a>
                </div>
                <ul className="divide-y rounded-lg border px-3">
                  {matchingThemes.map((theme) => (
                    <li key={theme.key} className="space-y-1 py-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="min-w-0 break-words font-medium">
                          {theme.label}
                        </p>
                        <p className="text-sm tabular-nums">
                          {formatPercent(
                            theme.portfolio_weight,
                            2,
                            "Weight unavailable",
                          )}
                          {theme.portfolio_weight !== null &&
                            " recorded theme weight"}
                        </p>
                      </div>
                      <p className="break-words text-xs text-muted-foreground">
                        {theme.holdings.map(({ name }) => name).join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  {analysis.valuation_as_of && (
                    <>Valuation as of {dateTime(analysis.valuation_as_of)} · </>
                  )}
                  Coverage {statusLabel(analysis.status).toLowerCase()}
                  {analysis.snapshot_id &&
                    analysis.snapshot_id !== overview.snapshot?.id && (
                      <> · Earlier holdings snapshot</>
                    )}
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
