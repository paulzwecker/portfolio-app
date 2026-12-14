"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  isInvestmentThesisPublicationResult,
  type InvestmentThesisStream,
} from "@/lib/domain-contracts";
import { dateOnly, dateTime } from "@/lib/display";
import {
  assumptionAmount,
  sourceLink,
  yearLabel,
  type ModelNarrative,
} from "@/lib/model-narrative";
import {
  inspectNarrativeProposal,
  proposalByteLimit,
} from "@/lib/model-narrative-proposal";
import {
  control,
  postReview,
  textLink,
} from "./earnings-expectations/capture-form";

type Props = {
  model: ModelNarrative;
  streams: InvestmentThesisStream[];
  onCancel: () => void;
  onSaved: () => void;
};

export function ModelNarrativeProposal({
  model,
  streams,
  onCancel,
  onSaved,
}: Props) {
  const id = useId();
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<ReturnType<
    typeof inspectNarrativeProposal
  > | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  function edit(value: string) {
    setRaw(value);
    setPreview(null);
    setError("");
  }
  function inspect(event: FormEvent) {
    event.preventDefault();
    try {
      setPreview(inspectNarrativeProposal(raw, model, streams));
      setError("");
    } catch (e) {
      setPreview(null);
      setError(
        e instanceof Error ? e.message : "The proposal could not be verified.",
      );
    }
  }
  async function accept() {
    if (!preview || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const current = inspectNarrativeProposal(raw, model, streams);
      const result = await postReview(
        `financial-models/${model.model_id}/narrative`,
        current.contract,
        isInvestmentThesisPublicationResult,
      );
      if (
        result.revision.company_id !== model.company_id ||
        result.revision.security_id !== model.security_id ||
        result.revision.stream_key !== current.streamKey ||
        result.revision.external_revision_id !== current.externalId ||
        result.revision.source_id !== current.sourceId
      )
        throw new Error(
          "The accepted proposal could not be verified. Refresh the condition history.",
        );
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The review could not be saved.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Agent proposal review"
      className="space-y-4 rounded-lg border bg-card p-4"
    >
      <form className="space-y-3" onSubmit={inspect}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold">Agent proposal</h4>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={onCancel}
          >
            Close
          </Button>
        </div>
        <label className="block text-sm" htmlFor={id + "-file"}>
          Choose a proposal file
        </label>
        <input
          id={id + "-file"}
          className="max-w-full text-sm"
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (file.size > proposalByteLimit) {
              edit("");
              setError("Choose a proposal smaller than 500 KB.");
              return;
            }
            try {
              edit(await file.text());
            } catch {
              edit("");
              setError("The selected file could not be read.");
            }
          }}
        />
        <div>
          <label className="text-sm" htmlFor={id + "-proposal"}>
            Proposal JSON
          </label>
          <textarea
            id={id + "-proposal"}
            className={control + " min-h-20 font-mono"}
            value={raw}
            disabled={busy}
            onChange={(event) => edit(event.target.value)}
            maxLength={proposalByteLimit}
            required
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy || !raw.trim()}>
          Preview proposal
        </Button>
      </form>
      {preview && (
        <article
          className="space-y-3 border-t pt-4"
          aria-label={
            preview.kind === "case"
              ? "Review investment case"
              : "Review proposed condition"
          }
        >
          {preview.kind === "case" ? (
            <>
              <h4 className="font-semibold">Review investment case</h4>
              <p className="text-sm text-muted-foreground">
                Accepting adds the argument to this revision and shares it with
                the review agent. Model inputs stay unchanged.
              </p>
              <p className="whitespace-pre-wrap font-medium text-primary">
                {preview.thesis}
              </p>
              <p className="whitespace-pre-wrap">{preview.rationale}</p>
              <p className="whitespace-pre-wrap text-warning">
                Thesis breaker · {preview.trigger}
              </p>
              {preview.sections.map((section, i) => (
                <div className="space-y-2 border-t pt-3 wrap-anywhere" key={i}>
                  <p className="text-xs text-muted-foreground">
                    {section.category} · {section.status}
                  </p>
                  <p className="whitespace-pre-wrap">{section.statement}</p>
                  {section.uncertainty && <p>{section.uncertainty}</p>}
                  {section.sources.map((source, j) => (
                    <p key={j} className="text-xs">
                      {source.relationship} ·{" "}
                      {source.url ? (
                        <a
                          className={textLink}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {source.name}
                        </a>
                      ) : (
                        source.name
                      )}{" "}
                      · {source.locator}
                    </p>
                  ))}
                </div>
              ))}
            </>
          ) : (
            <>
              <h4 className="text-base font-semibold">
                Review proposed condition
              </h4>
              <p className="text-xs text-muted-foreground">
                {preview.category} · {preview.status} ·{" "}
                {preview.prior ? "Revision" : "New condition"}
              </p>
              {preview.prior && (
                <div className="text-sm">
                  <strong>Current condition</strong>
                  <p>{preview.prior}</p>
                </div>
              )}
              <div className="text-sm">
                <strong>Proposed condition</strong>
                <p>{preview.statement}</p>
              </div>
              {preview.thesis !== preview.statement && (
                <p className="text-sm">{preview.thesis}</p>
              )}
              <p className="text-sm">
                <strong>Revisit if </strong>
                {preview.trigger}
              </p>
              <p className="text-sm">{preview.rationale}</p>
              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                <strong>
                  {preview.assumption.label} · {preview.assumption.scenario} ·{" "}
                  {yearLabel(preview.assumption.forecast_year)}
                </strong>
                <p>
                  Current accepted input ·{" "}
                  {assumptionAmount(
                    preview.assumption.value,
                    preview.assumption.unit,
                  )}
                </p>
                {preview.priorInput && (
                  <p className="text-muted-foreground">
                    Previously linked · {preview.priorInput.label} ·{" "}
                    {preview.priorInput.scenario} ·{" "}
                    {yearLabel(preview.priorInput.forecast_year)} ·{" "}
                    {preview.priorInput.bound_value === null
                      ? "Unavailable"
                      : assumptionAmount(
                          preview.priorInput.bound_value,
                          preview.priorInput.unit,
                        )}
                  </p>
                )}
              </div>
              <ul className="space-y-2 text-sm">
                {preview.sources.map((s, i) => (
                  <li className="break-words" key={i}>
                    <span className="mr-2 text-xs text-muted-foreground">
                      {s.relationship}
                    </span>
                    {s.url ? (
                      <a
                        className={textLink}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {s.name}
                      </a>
                    ) : (
                      s.name
                    )}
                    {s.published && " · " + dateOnly(s.published)}
                    <p>
                      {s.canonical && s.canonical + " · "}
                      {s.locator}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="break-words text-xs text-muted-foreground">
            Proposed by {preview.author} · {preview.sourceId} ·{" "}
            {dateTime(preview.observed)}
            <br />
            {sourceLink(preview.reference) ? (
              <a
                className={textLink}
                href={sourceLink(preview.reference)!}
                target="_blank"
                rel="noreferrer"
              >
                Proposal source
              </a>
            ) : (
              preview.reference
            )}
          </p>
          <details className="text-xs">
            <summary className="cursor-pointer">Review exact proposal</summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all">
              {JSON.stringify(preview.contract, null, 2)}
            </pre>
          </details>
          <Button type="button" onClick={accept} disabled={busy}>
            {busy
              ? "Saving…"
              : preview.kind === "case"
                ? "Accept investment case"
                : "Accept proposal"}
          </Button>
        </article>
      )}
      {error && (
        <p role="alert" className="text-sm text-warning">
          {error}
        </p>
      )}
    </section>
  );
}
