"use client";
import {
  combine,
  paperChecks,
  figureIssues,
  type PaperModel,
  updatePassage,
} from "./paper";
import { PaperContext } from "./paper-figures";
import { templates } from "./paper-templates";
import {
  useContext,
  useState,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type ResearchTarget } from "@/lib/strategy";
import {
  DocumentCollaboration,
  AgentEdits,
} from "../features/portfolio/strategy-collaboration";
import {
  checkpoint,
  type StrategyDraft,
} from "../features/portfolio/strategy-draft";
import {
  usePortfolioSession,
  writePortfolioSession,
} from "../features/portfolio/portfolio-session";
import { readThesisMarkdown } from "./thesis-import";
import { MarkdownEditor } from "./markdown-editor";
import { MarkdownDocument } from "./markdown-document";
import { DocumentChanges } from "./document-changes";

export type Section = {
  key: string;
  label: string;
  value: string;
  limit: number;
  min?: number;
  hint?: string;
};
type Bundle = { drafts: Record<string, StrategyDraft>; added: number };
type Props = {
  company: string;
  scope: string;
  document: ResearchTarget["document"];
  sections: Section[];
  base?: number;
  stream?: string;
  baseId?: string;
  context?: string;
  available?: boolean;
  allowBreakers?: boolean;
  onClose: () => void;
  submit: string;
  onSave: (
    values: Record<string, string>,
    breakers: string[],
  ) => Promise<boolean>;
  children?: ReactNode;
  initialSection?: string;
  paper?: {
    name: string;
    fields: Section[];
    model?: PaperModel;
    rollover: boolean;
  };
};
function initialDraft(field: Section, base: number) {
  return checkpoint({
    markdown: field.value,
    base,
    reason: "",
    horizon: "",
    cap: "",
    requiredReturn: "",
  });
}

export function ResearchEditor(props: Props) {
  const {
    company,
    scope,
    document,
    sections,
    base = 0,
    stream,
    baseId,
    context = "",
    available = true,
    allowBreakers = false,
    onClose,
    submit,
    onSave,
    children,
  } = props;
  const { paper } = props;
  const data = useContext(PaperContext);
  const storage =
    "portfolio:writing:" +
    JSON.stringify([company, document, scope, stream, baseId, base]);
  const [bundle, write] = usePortfolioSession<Bundle>(storage, {
    drafts: {},
    added: 0,
  });
  const [active, select] = useState(props.initialSection ?? sections[0].key);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const added = Array.from({ length: bundle.added }, (_, i): Section => ({
    key: "new-" + i,
    label: "New thesis breaker " + (i + 1),
    limit: 8000,
    min: 1,
    value: "",
  }));
  const fields = [...sections, ...added];
  const field = fields.find((f) => f.key === active) ?? fields[0];
  const draft = bundle.drafts[field.key] ?? initialDraft(field, base);
  const text = (f: Section) => bundle.drafts[f.key]?.markdown ?? f.value;
  const values = Object.fromEntries(fields.map((f) => [f.key, text(f)]));
  const changed = fields.filter((f) => text(f) !== f.value);
  const invalid = fields.find(
    (f) => text(f).trim().length < (f.min ?? 0) || text(f).length > f.limit,
  );
  const warnings = paper ? paperChecks(draft.markdown) : [];
  const issues = paper ? figureIssues(draft.markdown, data) : [];
  if (
    paper &&
    templates.some((t) =>
      [
        ...t.outline
          .split("\n")
          .filter((line) => line.startsWith("> "))
          .map((line) => line.slice(2)),
        t.breaker,
      ].some((prompt) => draft.markdown.includes(prompt)),
    )
  )
    issues.push(
      "Replace the remaining template questions with analysis or an explicit evidence gap.",
    );
  const passage = paper?.model ? updatePassage(paper.model) : "";
  const background = [
    paper && data ? "Listing: " + data.listing_id : "",
    context,
    ...fields
      .filter((f) => f !== field && text(f))
      .map((f) => f.label + "\n" + text(f)),
  ]
    .filter(Boolean)
    .join("\n\n");
  const target: ResearchTarget = {
    companyId: company,
    document,
    section: field.label,
    limit: field.limit,
    base_id: baseId ?? null,
    stream_key: stream,
    context: background.slice(0, 24000),
  };
  function importThesis(markdown: string) {
    const values =
      stream &&
      readThesisMarkdown(
        markdown,
        company,
        stream,
        base,
        paper?.fields ?? sections,
      );
    if (!values) {
      setError(
        "Check the company, thesis revision, sections and length limits. No changes were made.",
      );
      return;
    }
    if (
      !window.confirm(
        "Import " +
          values.size +
          " sections into this draft? Review the changes before publishing.",
      )
    )
      return;
    write((old) => {
      const drafts = { ...old.drafts };
      for (const f of fields) {
        const prior = checkpoint(drafts[f.key] ?? initialDraft(f, base));
        drafts[f.key] = checkpoint({
          ...prior,
          markdown: paper
            ? combine(
                paper.name,
                paper.fields.map((x) => ({
                  ...x,
                  value: values.get(x.key) ?? x.value,
                })),
              )
            : (values.get(f.key) ?? prior.markdown),
          pending: undefined,
          outdated: !!prior.pending || prior.outdated,
        });
      }
      return { ...old, drafts };
    });
    setError("");
    setReview(true);
  }
  function setDraft(update: SetStateAction<StrategyDraft | null>) {
    write((old) => {
      const prior = old.drafts[field.key] ?? initialDraft(field, base);
      const next = typeof update === "function" ? update(prior) : update;
      if (!next) return old;
      const drafts = { ...old.drafts, [field.key]: next };
      if (prior.markdown !== next.markdown) {
        for (const [k, d] of Object.entries(drafts))
          if (k !== field.key && d.pending)
            drafts[k] = { ...d, pending: undefined, outdated: true };
      }
      return { ...old, drafts };
    });
  }
  function switchTo(key: string) {
    setDraft(checkpoint(draft));
    select(key);
    setReview(false);
    setError("");
  }
  function addBreaker() {
    write((old) => ({ ...old, added: old.added + 1 }));
    switchTo("new-" + bundle.added);
  }
  function discard() {
    if (window.confirm("Discard this document draft and its local history?")) {
      writePortfolioSession(storage, null);
      onClose();
    }
  }
  async function save() {
    if (busy || invalid) return;
    setBusy(true);
    setError("");
    try {
      if (await onSave(values, added.map(text)))
        writePortfolioSession(storage, null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not save your document. Check the latest revision.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={document + " editor"}
      className="min-w-0 space-y-3 text-sm"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        {fields.length > 1 ? (
          <select
            aria-label="Document section"
            disabled={busy}
            className="max-w-full min-h-10 rounded-lg border bg-card px-3 text-base font-semibold sm:text-sm"
            value={field.key}
            onChange={(e) => switchTo(e.target.value)}
          >
            {fields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
                {text(f) !== f.value ? " •" : ""}
              </option>
            ))}
          </select>
        ) : (
          <h3 className="font-semibold">{field.label}</h3>
        )}
        <div className="flex flex-wrap gap-1">
          {allowBreakers && bundle.added < 20 && (
            <Button
              disabled={busy}
              size="sm"
              type="button"
              variant="outline"
              onClick={addBreaker}
            >
              <Plus />
              Thesis breaker
            </Button>
          )}
          <Button
            type="button"
            disabled={busy}
            variant="outline"
            size="sm"
            onClick={() => {
              setDraft(checkpoint(draft));
              onClose();
            }}
          >
            Close draft
          </Button>
        </div>
      </header>
      {review ? (
        <div className="space-y-4 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">Review {document.toLowerCase()}</h3>
          {children}
          {warnings.length > 0 && (
            <div className="rounded-lg border p-3">
              <strong>Editorial checks</strong> · Review these prompts before
              publishing.
              <ul className="list-disc pl-5">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {issues.map((i) => (
            <p key={i} role="alert">
              {i}
            </p>
          ))}
          {fields.map((f) => (
            <section key={f.key} className="space-y-2 border-t pt-3">
              <button
                type="button"
                className="font-medium text-primary underline"
                disabled={busy}
                onClick={() => switchTo(f.key)}
              >
                {f.label}
              </button>
              {text(f) ? (
                <MarkdownDocument value={text(f)} />
              ) : (
                <p className="text-muted-foreground">Empty</p>
              )}
              {text(f) !== f.value && f.value && (
                <details>
                  <summary className="cursor-pointer">Changes</summary>
                  <DocumentChanges before={f.value} after={text(f)} />
                </details>
              )}
              <AgentEdits edits={bundle.drafts[f.key]?.accepted ?? []} />
            </section>
          ))}
          <p className="text-xs text-muted-foreground">
            Only the reviewed text is submitted. The chat and draft versions
            stay in this tab until you save or discard.
          </p>
        </div>
      ) : (
        <DocumentCollaboration
          key={field.key}
          draft={draft}
          setDraft={setDraft}
          research={target}
          available={available}
          busy={busy}
          stale={false}
        >
          <div className="space-y-3">
            {field.hint && (
              <p className="text-xs text-muted-foreground">{field.hint}</p>
            )}
            {paper && !base && draft.markdown === field.value && (
              <select
                aria-label="Start with a template"
                className="max-w-full rounded-lg border bg-card p-2"
                defaultValue=""
                onChange={(e) => {
                  const t = templates[+e.target.value];
                  setDraft(
                    checkpoint({
                      ...draft,
                      markdown:
                        "# " +
                        paper.name +
                        "\n\n## Rationale\n\n" +
                        t.outline +
                        "\n\n## Thesis breakers\n\n> " +
                        t.breaker,
                    }),
                  );
                }}
              >
                <option disabled value="">
                  Start with a template…
                </option>
                {templates.map((t, i) => (
                  <option key={i} value={i}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            {paper?.model && paper.rollover && (
              <details className="rounded-lg border border-warning/40 p-3" open>
                <summary>
                  Proposed paper update · model r{paper.model.number}
                </summary>
                <MarkdownDocument value={passage} />
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    draft.markdown.includes(passage) ||
                    !draft.markdown.includes("## Rationale")
                  }
                  onClick={() =>
                    setDraft(
                      checkpoint({
                        ...draft,
                        markdown: draft.markdown.replace(
                          "## Rationale",
                          () => "## Rationale\n\n" + passage,
                        ),
                        pending: undefined,
                      }),
                    )
                  }
                >
                  Insert review into rationale
                </Button>
              </details>
            )}
            <MarkdownEditor
              onImportDocument={stream && base ? importThesis : undefined}
              label={field.label}
              value={draft.markdown}
              onChange={(markdown) =>
                setDraft((d) => (d ? { ...d, markdown } : d))
              }
              disabled={busy}
              maxLength={field.limit}
            />
            <AgentEdits edits={draft.accepted ?? []} />
            {field.key.startsWith("new-") && field === added.at(-1) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  if (
                    !draft.markdown ||
                    window.confirm("Remove this new breaker?")
                  ) {
                    write((old) => {
                      const drafts = { ...old.drafts };
                      delete drafts[field.key];
                      return { ...old, drafts, added: old.added - 1 };
                    });
                    select(sections[0].key);
                  }
                }}
              >
                Remove new breaker
              </Button>
            )}
          </div>
        </DocumentCollaboration>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {invalid && (
        <button
          type="button"
          className="text-left text-xs text-primary underline"
          onClick={() => switchTo(invalid.key)}
        >
          {invalid.label} needs {invalid.min ?? 0}–
          {invalid.limit.toLocaleString("en-US")} characters
        </button>
      )}
      <footer className="flex flex-wrap items-center gap-2">
        {review ? (
          <>
            <Button
              type="button"
              disabled={busy || !!invalid || !!issues.length}
              onClick={save}
            >
              {busy ? "Saving…" : submit}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setReview(false)}
            >
              Keep editing
            </Button>
          </>
        ) : (
          <Button
            type="button"
            onClick={() => {
              setDraft(checkpoint(draft));
              setReview(true);
            }}
            disabled={
              !!invalid || (document === "Company thesis" && !changed.length)
            }
          >
            Review draft
          </Button>
        )}
        <Button type="button" variant="ghost" disabled={busy} onClick={discard}>
          Discard draft
        </Button>
      </footer>
    </section>
  );
}
