"use client";

import { WritingDialog } from "@/components/editor/writing-dialog";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  isInvestmentThesisPublicationResult,
  type InvestmentThesisRevision,
  type InvestmentThesisEvidence,
} from "@/lib/domain-contracts";
import {
  assumptionAmount,
  claimStatuses,
  conditionTypes,
  fieldKey,
  sourceLink,
  sourceRelationships,
  yearLabel,
  type ModelNarrative,
  type NarrativeCondition,
} from "@/lib/model-narrative";
import { control, postReview } from "./earnings-expectations/capture-form";

type Props = {
  model: ModelNarrative;
  condition?: NarrativeCondition;
  previous?: InvestmentThesisRevision;
  onClose: () => void;
  onSaved: () => void;
};
function evidenceUrl(e: InvestmentThesisEvidence) {
  return (
    sourceLink(e.source_url) ??
    sourceLink(e.source_document_url) ??
    sourceLink(e.reported_fundamental?.source_url)
  );
}

export function ModelNarrativeForm({
  model,
  condition,
  previous,
  onClose,
  onSaved,
}: Props) {
  const prior = previous?.claims.find(
    (c) => c.claim_key === condition?.claim_key,
  );
  const oldSources =
    prior?.evidence.filter(
      (e) =>
        !e.external_identifier?.startsWith("model-assumption:") &&
        !e.external_identifier?.startsWith("model-narrative-review:"),
    ) ?? [];
  const id = useId();
  const original = oldSources.find((e) => evidenceUrl(e)) ?? oldSources[0];
  const [editSource, setEditSource] = useState(!original);
  const [scenario, setScenario] = useState(
    condition?.scenario ??
      (model.assumptions.some((a) => a.scenario === "BASE")
        ? "BASE"
        : (model.assumptions[0]?.scenario ?? "")),
  );
  const inScenario = model.assumptions.filter((a) => a.scenario === scenario);
  const [year, setYear] = useState(
    condition?.forecast_year ?? inScenario[0]?.forecast_year ?? 0,
  );
  const fields = inScenario.filter((a) => a.forecast_year === year);
  const [field, setField] = useState(
    condition?.field ?? fields[0]?.field ?? "",
  );
  const selected = fields.find((a) => a.field === field);
  const [statement, setStatement] = useState(prior?.statement ?? "");
  const [category, setCategory] = useState<keyof typeof conditionTypes>(
    prior?.claim_type ?? "GROWTH_DRIVER",
  );
  const [status, setStatus] = useState<keyof typeof claimStatuses>(
    prior?.status ?? "ACTIVE",
  );
  const [reason, setReason] = useState(previous?.rationale ?? "");
  const [breaker, setBreaker] = useState(prior?.uncertainty ?? "");
  const [name, setName] = useState(original?.source_name ?? "");
  const [url, setUrl] = useState(original ? (evidenceUrl(original) ?? "") : "");
  const [published, setPublished] = useState(original?.published_at ?? "");
  const [locator, setLocator] = useState(
    original?.note ?? original?.excerpt ?? "",
  );
  const [relationship, setRelationship] = useState<
    keyof typeof sourceRelationships
  >(original?.relationship ?? "CONTEXT");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [base] = useState(() => ({
    revision: model.revision_id,
    condition: previous?.id ?? null,
  }));
  const stale =
    base.revision !== model.revision_id ||
    base.condition !== (previous?.id ?? null);
  const key = useRef<string | null>(null);
  const last = useRef<{
    fingerprint: string;
    external_revision_id: string;
    observed_at: string;
  } | null>(null);

  function choosePeriod(nextScenario: string, nextYear: number) {
    const choices = model.assumptions.filter(
      (a) => a.scenario === nextScenario && a.forecast_year === nextYear,
    );
    setScenario(nextScenario);
    setYear(nextYear);
    setField(
      choices.find((a) => a.field === field)?.field ?? choices[0]?.field ?? "",
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (sending.current || stale || !selected || !model.revision_id) return;
    const source = editSource ? sourceLink(url.trim()) : null;
    if (
      (editSource && (!source || !name.trim() || !locator.trim())) ||
      (!editSource && !original) ||
      !reason.trim() ||
      !breaker.trim() ||
      !statement.trim()
    ) {
      setError("Enter the condition, review trigger and a cited HTTPS source.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      key.current ??= condition?.claim_key ?? crypto.randomUUID();
      const sources = oldSources.map((e) => ({
        relationship: e.relationship,
        source_name: e.source_name,
        source_document_id: e.source_document_id,
        reported_fundamental_observation_id:
          e.reported_fundamental_observation_id,
        external_identifier: e.external_identifier,
        source_url: e.source_url,
        published_at: e.published_at,
        excerpt: e.excerpt,
        note: e.note,
      }));
      if (source) {
        const index = oldSources.findIndex(
          (e) =>
            evidenceUrl(e) === source &&
            (e.note ?? e.excerpt) === locator.trim(),
        );
        if (index >= 0) {
          sources[index] = {
            ...sources[index],
            relationship,
            source_name: name.trim(),
            published_at: published || null,
          };
        } else {
          sources.push({
            relationship,
            source_name: name.trim(),
            source_url: source,
            note: locator.trim(),
            excerpt: null,
            reported_fundamental_observation_id: null,
            source_document_id: null,
            published_at: published || null,
            external_identifier: null,
          });
        }
      }
      const stream = `model-narrative:${model.model_id}:${key.current}`;
      const body = {
        contract_type: "InvestmentThesisContractV1",
        contract_version: "1.0.0",
        company_id: model.company_id,
        security_id: model.security_id,
        stream_key: stream,
        supersedes_revision_id: previous?.id ?? null,
        author_id: "portfolio-owner",
        source_id: "model-narrative-workspace",
        source_reference:
          source ??
          previous?.source_reference ??
          original?.source_document_id ??
          original?.reported_fundamental_observation_id ??
          model.model_id,
        status: "PUBLISHED",
        thesis_statement: statement.trim(),
        rationale: reason.trim(),
        uncertainty: breaker.trim(),
        confidence: previous?.confidence ?? "UNASSESSED",
        claims: [
          {
            claim_key: key.current,
            claim_type: category,
            status,
            statement: statement.trim(),
            confidence: prior?.confidence ?? "UNASSESSED",
            uncertainty: breaker.trim(),
            evidence: [
              ...sources,
              {
                relationship: "CONTEXT",
                source_name: "Accepted model assumption",
                external_identifier: `model-assumption:${model.revision_id}:${fieldKey(selected)}`,
              },
            ],
          },
        ],
      };
      const fingerprint = JSON.stringify(body);
      if (last.current?.fingerprint !== fingerprint)
        last.current = {
          fingerprint,
          external_revision_id: crypto.randomUUID(),
          observed_at: new Date().toISOString(),
        };
      const { external_revision_id, observed_at } = last.current;
      const result = await postReview(
        `financial-models/${model.model_id}/narrative`,
        { ...body, external_revision_id, observed_at },
        isInvestmentThesisPublicationResult,
      );
      if (
        result.revision.company_id !== model.company_id ||
        result.revision.stream_key !== stream ||
        result.revision.external_revision_id !== external_revision_id
      )
        throw new Error(
          "The saved condition could not be verified. Reload the model before retrying.",
        );
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The condition could not be saved.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={save}
      className="space-y-4 rounded-lg border bg-card p-4"
      aria-label="Review model condition"
    >
      <h4 className="font-semibold">
        {previous ? "Review condition" : "New condition"}
      </h4>
      <fieldset disabled={busy} className="grid gap-3 text-sm sm:grid-cols-2">
        <label>
          Condition type
          <select
            className={control}
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
          >
            {Object.entries(conditionTypes).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Review status
          <select
            className={control}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            {Object.entries(claimStatuses).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span id={id + "-claim"}>What has to hold true?</span>
          <textarea
            aria-labelledby={id + "-claim"}
            className={control}
            maxLength={8000}
            required
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
          />
        </label>
        <label>
          Scenario
          <select
            className={control}
            value={scenario}
            onChange={(e) => {
              const rows = model.assumptions.filter(
                (a) => a.scenario === e.target.value,
              );
              choosePeriod(
                e.target.value,
                rows.some((a) => a.forecast_year === year)
                  ? year
                  : rows[0].forecast_year,
              );
            }}
          >
            {[...new Set(model.assumptions.map((a) => a.scenario))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Forecast period
          <select
            className={control}
            value={year}
            onChange={(e) => choosePeriod(scenario, Number(e.target.value))}
          >
            {[...new Set(inScenario.map((a) => a.forecast_year))]
              .sort((a, b) => a - b)
              .map((y) => (
                <option key={y} value={y}>
                  {yearLabel(y)}
                </option>
              ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          Model assumption
          <select
            className={control}
            required
            value={field}
            onChange={(e) => setField(e.target.value)}
          >
            <option value="">Select an assumption</option>
            {fields.map((a) => (
              <option key={a.field} value={a.field}>
                {a.label} · {assumptionAmount(a.value, a.unit)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span id={id + "-rationale"}>Why it matters</span>
          <textarea
            aria-labelledby={id + "-rationale"}
            className={control}
            required
            maxLength={8000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <label>
          <span id={id + "-trigger"}>What would challenge it?</span>
          <textarea
            aria-labelledby={id + "-trigger"}
            className={control}
            required
            maxLength={2000}
            value={breaker}
            onChange={(e) => setBreaker(e.target.value)}
          />
        </label>
        <WritingDialog
          company={model.company_id}
          scope={JSON.stringify([
            model.model_id,
            model.revision_id,
            condition?.claim_key,
            previous?.id,
            scenario,
            year,
            field,
          ])}
          context={[scenario, year, field, original?.excerpt].join(" · ")}
          disabled={busy}
          document="Model condition"
          sections={[
            {
              key: "statement",
              label: "What has to hold true?",
              limit: 8000,
              min: 1,
              value: statement,
            },
            {
              key: "reason",
              label: "Rationale",
              limit: 8000,
              min: 1,
              value: reason,
            },
            {
              key: "breaker",
              label: "Thesis breaker",
              limit: 2000,
              min: 1,
              value: breaker,
            },
          ]}
          onApply={(v) => {
            setStatement(v.statement);
            setReason(v.reason);
            setBreaker(v.breaker);
          }}
        />
        {original && (
          <div className="space-y-2 sm:col-span-2">
            <p className="font-medium">Sources retained in this review</p>
            <ul className="space-y-1">
              {oldSources.map((e) => {
                const link = evidenceUrl(e);
                return (
                  <li key={e.id} className="break-words">
                    {link ? (
                      <a
                        href={link}
                        className="underline"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {e.source_name}
                      </a>
                    ) : (
                      e.source_name
                    )}
                    {e.published_at ? " · " + e.published_at : ""}
                    {(e.note || e.excerpt) && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {e.note || e.excerpt}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={editSource}
                onChange={(e) => setEditSource(e.target.checked)}
              />
              Add or update a source
            </label>
          </div>
        )}
        {editSource && (
          <>
            <label>
              Source name
              <input
                className={control}
                required
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Evidence relationship
              <select
                className={control}
                value={relationship}
                onChange={(e) =>
                  setRelationship(e.target.value as typeof relationship)
                }
              >
                {Object.entries(sourceRelationships).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2">
              Source URL
              <input
                className={control}
                type="url"
                required
                maxLength={1000}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            <label>
              Published on (if known)
              <input
                className={control}
                type="date"
                value={published}
                onChange={(e) => setPublished(e.target.value)}
              />
            </label>
            <label className="sm:col-span-2">
              Evidence locator
              <input
                className={control}
                required
                maxLength={2000}
                value={locator}
                placeholder="Page, section or table"
                onChange={(e) => setLocator(e.target.value)}
              />
            </label>
          </>
        )}
      </fieldset>
      {stale && (
        <p role="alert" className="text-sm text-warning">
          A newer review was saved. Close this form and open the latest
          condition before saving.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warning">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={busy || stale || !selected || !model.revision_id}
        >
          {busy ? "Saving…" : "Save condition"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
