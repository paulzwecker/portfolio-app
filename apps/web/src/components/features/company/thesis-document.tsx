"use client";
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
  initialSection,
}: {
  company: string;
  name: string;
  revision?: InvestmentThesisRevision;
  close: () => void;
  saved: () => void;
  initialSection?: string;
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
  for (const [index, c] of claims.entries()) {
    const title =
      (c.claim_type === "THESIS_BREAKER"
        ? "Thesis breaker"
        : c.claim_type.toLowerCase().replaceAll("_", " ")) +
      " · " +
      (index + 1);
    sections.push(
      {
        key: "claim/" + c.claim_key,
        label: title[0].toUpperCase() + title.slice(1),
        value: c.statement,
        limit: 8000,
        min: 1,
        hint:
          c.evidence.length +
          " linked records. Check that the sources still support your wording.",
      },
      {
        key: "risk/" + c.claim_key,
        label: "Uncertainty · " + (index + 1),
        value: c.uncertainty ?? "",
        limit: 2000,
        hint: "What would challenge this claim?",
      },
    );
  }
  async function publish(values: Record<string, string>, breakers: string[]) {
    const body: components["schemas"]["ThesisEdit"] = {
      stream_key: stream,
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
      data.revision.stream_key !== stream ||
      data.revision.supersedes_revision_id !== body.base_id ||
      data.revision.revision_number !== (revision?.revision_number ?? 0) + 1
    )
      throw Error(
        "Publication could not be verified. Check the thesis record before retrying.",
      );
    saved();
    return true;
  }
  return (
    <ResearchEditor
      company={company}
      document="Company thesis"
      scope={stream}
      stream={stream}
      baseId={revision?.id}
      base={revision?.revision_number}
      sections={sections}
      initialSection={initialSection}
      context={[
        name,
        ...claims.flatMap((c, i) =>
          c.evidence
            .filter(
              (e) =>
                !e.external_identifier?.startsWith("model-narrative-review:"),
            )
            .map((e) =>
              [
                i + 1,
                e.relationship,
                e.source_name,
                e.published_at,
                e.excerpt,
              ].join(" · "),
            ),
        ),
      ].join("\n")}
      onClose={close}
      submit={"Publish revision " + ((revision?.revision_number ?? 0) + 1)}
      onSave={publish}
      allowBreakers={!brief}
    >
      <p className="text-muted-foreground">
        {name} · {brief ? "Model investment case" : "Company thesis"}.
        Publishing preserves existing citations and creates a new revision.
        Model inputs stay unchanged.
      </p>
      {claims.some((c) => c.evidence.length) && (
        <details>
          <summary className="cursor-pointer">Check sources</summary>
          {claims.map((c, i) => (
            <div className="mt-2 space-y-1" key={c.id}>
              <strong>Claim {i + 1}</strong>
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
  );
}
