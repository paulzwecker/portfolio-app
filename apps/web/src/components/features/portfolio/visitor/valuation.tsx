"use client";
import { useState } from "react";
import { PageSection } from "@/components/app/page-section";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import { PaperContents, PaperReader } from "@/components/editor/paper-reader";
import type { VisitorCompany, VisitorModel } from "@/lib/visitor-portfolio";
import { calendarDate } from "./format";
import { Empty, money } from "./charts";
import { pretty, selectStyle } from "./links";
import { Metrics } from "./metrics";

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
export function Papers({ papers }: { papers: VisitorCompany["papers"] }) {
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
      title="Investment papers"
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
      <div className="min-w-0 rounded-xl border bg-card px-4 sm:px-6">
        <PaperReader key={index}>
          <PaperContents value={paper.markdown} />
        </PaperReader>
      </div>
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

function Scenarios({ model }: { model: VisitorModel }) {
  const [scenario, change] = useState("BASE");
  const selected = model.scenarios.find((s) => s.name === scenario);
  const cases = ["BEAR", "BASE", "BULL"].filter(
    (name) =>
      model.scenarios.some((s) => s.name === name) ||
      model.assumptions.some((a) => a.scenario === name),
  );
  return (
    <>
      <Metrics
        items={[
          {
            label: "Fair value per share",
            value: money(model.fair_value, model.currency),
            note: "Probability weighted · " + calendarDate(model.effective),
          },
          {
            label: "Expected return",
            value: value(model.irr, "ratio"),
            note: model.return_basis ?? "Return basis unavailable",
          },
          {
            label: "Model coverage",
            value: pretty(model.status),
            note:
              "Reference price · " +
              pretty(model.reference_status ?? "UNAVAILABLE") +
              (model.reference_date
                ? " · " + calendarDate(model.reference_date)
                : ""),
          },
        ]}
      />
      {!!cases.length && (
        <PageSection
          title="Valuation scenarios"
          description="Select a case to read its rationale and inputs."
        >
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
            {cases.map((name) => {
              const item = model.scenarios.find((s) => s.name === name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === scenario}
                  onClick={() => change(name)}
                  className="space-y-1 rounded-xl border bg-card px-2 py-3 text-left hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/5 sm:px-4"
                >
                  <span className="block text-sm font-medium">
                    {pretty(name)}
                  </span>
                  {item && (
                    <>
                      <span className="block text-sm font-semibold tabular-nums wrap-anywhere sm:text-xl">
                        {money(item.fair_value, model.currency)}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {value(item.probability, "ratio")} weight
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {selected?.reasoning && (
            <div className="mt-4">
              <MarkdownDocument value={selected.reasoning} />
            </div>
          )}
        </PageSection>
      )}
      {model.reasoning && (
        <PageSection title="Model reasoning">
          <div className="rounded-xl border bg-card p-4 sm:p-6">
            <MarkdownDocument value={model.reasoning} />
          </div>
        </PageSection>
      )}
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
  );
}

export function Valuation({ data }: { data: VisitorCompany }) {
  const [index, choose] = useState(0);
  const model = data.models[index];
  if (!model)
    return <Empty>No accepted valuation is available for this listing.</Empty>;
  const related = data.papers.filter((p) => p.method === model.method);
  return (
    <>
      <PageSection
        title={model.method}
        description={
          "Accepted " +
          calendarDate(model.as_of) +
          " · " +
          model.currency +
          " per share"
        }
        actions={
          data.models.length > 1 && (
            <select
              className={selectStyle}
              value={index}
              aria-label="Valuation method"
              onChange={(e) => choose(Number(e.target.value))}
            >
              {data.models.map((m, i) => (
                <option value={i} key={i}>
                  {m.method} · {calendarDate(m.as_of)}
                </option>
              ))}
            </select>
          )
        }
        contentClassName="space-y-5"
      >
        <Scenarios key={index} model={model} />
      </PageSection>
      {!!related.length && <Papers key={index} papers={related} />}
    </>
  );
}
