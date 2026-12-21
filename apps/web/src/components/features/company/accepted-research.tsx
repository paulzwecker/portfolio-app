"use client";
import { useState } from "react";
import { PageSection } from "@/components/app/page-section";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import { PaperContents, PaperReader } from "@/components/editor/paper-reader";
import type { CompanyPublication } from "./company-publication";
import type { VisitorCompany, VisitorModel } from "@/lib/visitor-portfolio";
import { calendarDate } from "../portfolio/visitor/format";
import { Empty } from "./company-series";
import { ThesisArticle } from "./company-investment-thesis";
import { pretty, selectStyle } from "../portfolio/visitor/links";
import {
  ScenarioPanel,
  ValuationCard,
  ValuationDesk,
  type ModelSection,
} from "./company-valuation-workspace";
import { scenarioNames, type ScenarioName } from "./company-valuation-models";

function value(raw: string | null, unit: string) {
  if (raw == null) return "—";
  return unit === "ratio"
    ? Number(raw).toLocaleString("en-GB", {
        style: "percent",
        maximumFractionDigits: 3,
      })
    : Number(raw).toLocaleString("en-GB", { maximumSignificantDigits: 7 }) +
        " " +
        unit;
}
export function PublishedPapers({
  papers,
}: {
  papers: VisitorCompany["papers"];
}) {
  const [index, select] = useState(0);
  const paper = papers[index];
  if (!paper)
    return (
      <Empty>No investment paper has been published for this listing.</Empty>
    );
  const title = (p: typeof paper) =>
    [p.kind, p.method, calendarDate(p.published)].filter(Boolean).join(" · ");
  return (
    <PageSection
      title="Investment thesis"
      description={title(paper)}
      actions={
        papers.length > 1 && (
          <select
            className={selectStyle}
            aria-label="Published paper"
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            {papers.map((p, i) => (
              <option key={i} value={i}>
                {title(p)}
              </option>
            ))}
          </select>
        )
      }
    >
      <ThesisArticle>
        <PaperReader key={index}>
          <PaperContents value={paper.markdown} />
        </PaperReader>
      </ThesisArticle>
    </PageSection>
  );
}

function Assumptions({ items }: { items: VisitorModel["assumptions"] }) {
  const common = items.filter((a) => !a.year);
  const annual = items.filter((a) => a.year);
  const years = [...new Set(annual.map((a) => a.year))].sort((a, b) => a - b);
  const drivers = new Map<string, Map<number, string>>();
  for (const a of annual) {
    const label = a.label + (a.unit === "ratio" ? "" : " · " + a.unit);
    if (!drivers.has(label)) drivers.set(label, new Map());
    drivers.get(label)!.set(a.year, value(a.value, a.unit));
  }
  return (
    <PageSection
      title="Valuation assumptions"
      description="Base inputs and the selected scenario. Years are relative to the model’s starting period."
      contentClassName="space-y-3"
    >
      {!items.length && (
        <Empty>No structured assumptions have been published.</Empty>
      )}
      {!!common.length && (
        <dl className="grid gap-x-6 rounded-xl border bg-card px-4 py-1 text-sm lg:grid-cols-2">
          {common.map((a, i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-2 border-b py-3 last:border-0"
            >
              <dt className="min-w-0 text-muted-foreground wrap-anywhere">
                {a.label}
              </dt>
              <dd className="text-right font-medium tabular-nums">
                {value(a.value, a.unit)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {!!years.length && (
        <div
          role="region"
          aria-label="Forecast assumptions"
          tabIndex={0}
          className="overflow-auto rounded-xl border bg-card"
        >
          <table className="w-full text-right text-xs tabular-nums">
            <caption className="sr-only">Model inputs by forecast year</caption>
            <thead className="bg-muted">
              <tr>
                <th
                  className="sticky left-0 bg-muted p-3 text-left"
                  scope="col"
                >
                  Driver
                </th>
                {years.map((year) => (
                  <th key={year} className="min-w-24 p-3" scope="col">
                    Year {year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {[...drivers].map(([label, series]) => (
                <tr key={label}>
                  <th
                    scope="row"
                    className="sticky left-0 bg-card text-left font-medium"
                  >
                    <div className="w-[36vw] max-w-56 p-3 wrap-anywhere">
                      {label}
                    </div>
                  </th>
                  {years.map((year) => (
                    <td className="p-3" key={year}>
                      {series.get(year) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageSection>
  );
}

function Scenarios({
  model,
  data,
  section,
}: {
  model: VisitorModel;
  data: VisitorCompany;
  section: ModelSection;
}) {
  const latest = data.series
    .find((s) => s.key.startsWith("price:") && s.unit === model.currency)
    ?.points.at(-1);
  const [scenario, change] = useState<ScenarioName>("BASE");
  const selected = model.scenarios.find((s) => s.name === scenario);
  const cases = scenarioNames.filter(
    (name) =>
      model.scenarios.some((s) => s.name === name) ||
      model.assumptions.some((a) => a.scenario === name),
  );
  return (
    <>
      {section !== "narrative" && (
        <ValuationCard
          title="Accepted valuation"
          version={pretty(model.status)}
          currency={model.currency}
          fairValue={model.fair_value}
          effective={calendarDate(model.effective)}
          priceLabel="Current exact-listing price"
          price={latest?.value ?? null}
          priceCurrency={model.currency}
          priceDate={
            latest ? calendarDate(latest.day) : "Price date unavailable"
          }
          comparisonLabel="Accepted reference"
          comparison={
            model.reference_date
              ? calendarDate(model.reference_date)
              : "Unavailable"
          }
          rateLabel="Recorded expected return"
          rate={model.irr}
          rateNote={[
            model.return_basis ?? "Return basis unavailable",
            model.reference_status && pretty(model.reference_status),
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          {!!cases.length && (
            <ScenarioPanel
              cases={cases.map((scenario) => {
                const row = model.scenarios.find((s) => s.name === scenario);
                return {
                  scenario,
                  value: row?.fair_value ?? null,
                  probability: row?.probability ?? null,
                };
              })}
              currency={model.currency}
              close={null}
              closeDate={null}
              selected={scenario}
              onSelect={change}
            >
              {selected?.reasoning && (
                <MarkdownDocument value={selected.reasoning} />
              )}
            </ScenarioPanel>
          )}
        </ValuationCard>
      )}
      {section === "narrative" && (
        <>
          {model.reasoning && (
            <PageSection title="Model reasoning">
              <div className="rounded-xl border bg-card p-4 sm:p-6">
                <MarkdownDocument value={model.reasoning} />
              </div>
            </PageSection>
          )}
          {!model.reasoning &&
            !data.papers.some((p) => p.method === model.method) && (
              <Empty>No published narrative for this model.</Empty>
            )}
        </>
      )}
      {section === "assumptions" && (
        <>
          <Assumptions
            items={model.assumptions.filter(
              (a) =>
                a.scenario === scenario ||
                a.scenario === "BASELINE" ||
                a.scenario === "POINT",
            )}
          />
          {!!model.conditions.length && (
            <PageSection
              title="Review conditions"
              description="Values at publication and in the current accepted model."
            >
              <ul className="divide-y rounded-xl border bg-card px-4">
                {model.conditions.map((c, i) => (
                  <li
                    className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                    key={i}
                  >
                    <span className="min-w-0 wrap-anywhere">
                      {pretty(c.scenario)}
                      {c.year ? " · Year " + c.year : ""} · {c.label}
                    </span>
                    <span className="font-medium tabular-nums">
                      {value(c.original, c.unit)} → {value(c.current, c.unit)} ·{" "}
                      {pretty(c.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </PageSection>
          )}
        </>
      )}
    </>
  );
}

export function PublishedValuation({
  publication,
}: {
  publication: CompanyPublication;
}) {
  const { data, listing } = publication;
  const [key, choose] = useState("0");
  const [section, setSection] = useState<ModelSection>("overview");
  const models = data.models.map((m, i) => ({
    key: String(i),
    name: m.method,
    method: null,
    methodLabel: "Accepted " + calendarDate(m.as_of),
    currency: m.currency,
    listingId: listing?.key ?? null,
    ticker: listing?.ticker ?? null,
    venue: listing?.venue ?? null,
  }));
  const model = data.models[Number(key)];
  const related = data.papers.filter((p) => p.method === model?.method);
  return (
    <ValuationDesk
      section={section}
      descriptors={models}
      active={models[Number(key)]}
      available={["overview", "narrative", "assumptions"]}
      updateDesk={(next, chosen) => {
        if (chosen !== undefined) choose(chosen);
        setSection(next);
      }}
    >
      {model ? (
        <Scenarios key={key} section={section} model={model} data={data} />
      ) : (
        <Empty>No accepted valuation is available for this listing.</Empty>
      )}
      {section === "narrative" && !!related.length && (
        <PublishedPapers key={key} papers={related} />
      )}
    </ValuationDesk>
  );
}
