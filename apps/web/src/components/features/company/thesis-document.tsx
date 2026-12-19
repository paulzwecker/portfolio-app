"use client";
import { createPortal } from "react-dom";
import { useLayoutEffect, useRef } from "react";
import {
  combine,
  splitPaper,
  type PaperModel,
} from "@/components/editor/paper";
import "@/components/editor/paper.css";
import type { components } from "@portfolio/contracts";
import {
  ResearchEditor,
  type Section,
} from "@/components/editor/research-editor";
import {
  isInvestmentThesisPublicationResult,
  type InvestmentThesisRevision,
} from "@/lib/domain-contracts";

export function ThesisDocument({
  company,
  name,
  revision,
  close,
  saved,
  model,
  modelRevision,
  reviewContext,
}: {
  company: string;
  name: string;
  revision?: InvestmentThesisRevision;
  close: () => void;
  saved: () => void;
  model?: PaperModel;
  modelRevision?: string;
  reviewContext?: string;
}) {
  const brief = revision?.stream_key.startsWith("model-brief:") ?? false;
  const stream = revision?.stream_key ?? "company-thesis";
  const claims = revision?.claims ?? [];
  const sections: Section[] = [
    {
      key: "thesis",
      label: "Investment thesis",
      limit: 12000,
      min: 1,
      value: revision?.thesis_statement ?? "",
      hint: "What makes this business worth owning?",
    },
    {
      key: "reason",
      label: "Rationale",
      limit: 8000,
      min: 1,
      value: revision?.rationale ?? "",
      hint: "Connect the evidence to your expectations.",
    },
    {
      key: "breaker",
      label: "Thesis breakers",
      limit: 4000,
      min: brief ? 1 : 0,
      value: revision?.uncertainty ?? "",
      hint: "What observable change would invalidate this thesis?",
    },
  ];
  const claimLabels = new Map<string, string>();
  const riskCount = claims.filter((c) => c.uncertainty).length;
  for (const c of claims) {
    const type = c.claim_type.toLowerCase().replaceAll("_", " ");
    const plain = type[0].toUpperCase() + type.slice(1);
    const qualifier = c.claim_key.replace(/[-_]+/g, " ").trim();
    const title =
      claims.filter((row) => row.claim_type === c.claim_type).length > 1
        ? plain +
          " — " +
          (qualifier.length <= 50 && !/[0-9a-f]{8}/i.test(qualifier)
            ? qualifier
            : c.statement.slice(0, 55).split("\n")[0].trim())
        : plain;
    const unique = sections.some((f) => f.label === title)
      ? title + " — " + c.claim_key
      : title;
    claimLabels.set(c.claim_key, unique);
    sections.push(
      {
        key: "claim/" + c.claim_key,
        label: unique,
        value: c.statement,
        limit: 8000,
        min: 1,
        hint:
          c.evidence.length +
          " linked records. Check that the sources still support your wording.",
      },
      {
        key: "risk/" + c.claim_key,
        label:
          riskCount === 1 && c.uncertainty
            ? "Uncertainty"
            : "Uncertainty — " + unique,
        value: c.uncertainty ?? "",
        limit: 2000,
        hint: "What would challenge this claim?",
      },
    );
  }
  const rollover =
    !!model &&
    !!revision &&
    (brief
      ? stream.split(":")[2] !== model.revision
      : Date.parse(model.recorded) > Date.parse(revision.recorded_at));
  const target =
    brief && model ? "model-brief:" + model.id + ":" + model.revision : stream;
  const next = target === stream ? (revision?.revision_number ?? 0) + 1 : 1;
  const paper = combine(name, sections);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  async function publish(input: Record<string, string>, breakers: string[]) {
    const values = splitPaper(input.paper, sections);
    const body: components["schemas"]["ThesisEdit"] = {
      stream_key: stream,
      target_model_revision_id: brief
        ? (modelRevision ?? model?.revision)
        : undefined,
      base_id: revision?.id ?? null,
      thesis_statement: values.thesis,
      rationale: values.reason,
      uncertainty: values.breaker || null,
      claims: Object.fromEntries(
        claims.map((c) => [
          c.claim_key,
          {
            statement: values["claim/" + c.claim_key],
            uncertainty: values["risk/" + c.claim_key] || null,
          },
        ]),
      ),
      new_breakers: breakers.map((statement) => ({ statement })),
    };
    const response = await fetch(
      "/api/research/companies/" + company + "/thesis/edit",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    if (response.status === 409)
      throw Error(
        "The thesis or model changed. Copy your edits before reloading the latest version.",
      );
    if (response.status === 422)
      throw Error(
        "Check the text, supporting evidence and thesis breakers. At least one change is required.",
      );
    const data: unknown = await response.json().catch(() => null);
    if (
      !response.ok ||
      !isInvestmentThesisPublicationResult(data) ||
      data.revision.company_id !== company ||
      data.revision.stream_key !== target ||
      data.revision.supersedes_revision_id !==
        (target === stream ? body.base_id : null) ||
      data.revision.revision_number !== next
    )
      throw Error(
        "Publication could not be verified. Check the thesis record before retrying.",
      );
    saved();
    return true;
  }
  return createPortal(
    <dialog
      className="paper-dialog"
      ref={dialog}
      onCancel={close}
      aria-label="Investment paper workspace"
    >
      <ResearchEditor
        company={company}
        document="Company thesis"
        scope={target + "-paper"}
        stream={stream}
        baseId={revision?.id}
        base={revision?.revision_number}
        sections={[
          {
            key: "paper",
            label: "Investment paper",
            value: paper,
            limit: 24000,
            min: 1,
          },
        ]}
        paper={{ name, fields: sections, model, rollover }}
        context={[
          name,
          reviewContext,
          ...claims.flatMap((c) =>
            c.evidence
              .filter(
                (e) =>
                  !e.external_identifier?.startsWith("model-narrative-review:"),
              )
              .map((e) =>
                [
                  claimLabels.get(c.claim_key),
                  e.relationship,
                  e.source_name,
                  e.published_at,
                  e.excerpt,
                ].join(" · "),
              ),
          ),
        ].join("\n")}
        onClose={close}
        submit={"Publish revision " + next}
        onSave={publish}
      >
        <p className="text-muted-foreground">
          {name} · {brief ? "Model investment case" : "Company thesis"}
          {model && brief && " · r" + model.number}.{" "}
          {rollover &&
            "Check the revised assumptions and every carried citation. "}
          Publishing preserves existing citations and creates a new revision.
          Model inputs stay unchanged.
        </p>
        {claims.some((c) => c.evidence.length) && (
          <details>
            <summary className="cursor-pointer">Check sources</summary>
            {claims.map((c) => (
              <div className="mt-2 space-y-1" key={c.id}>
                <strong>{claimLabels.get(c.claim_key)}</strong>
                {c.evidence
                  .filter(
                    (e) =>
                      !e.external_identifier?.startsWith(
                        "model-narrative-review:",
                      ),
                  )
                  .map((e) => (
                    <p key={e.id} className="[overflow-wrap:anywhere]">
                      {e.source_name} · {e.relationship} {e.excerpt}
                    </p>
                  ))}
              </div>
            ))}
          </details>
        )}
      </ResearchEditor>
    </dialog>,
    document.body,
  );
}
