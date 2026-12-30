import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FileText,
  Sparkles,
  X,
} from "lucide-react";
import type { Product, Site } from "./model";
import type { ProcessGraph } from "./process-v7";
import type { WeekRoute } from "./week-model";
import { workflowProduct, type Workflow } from "./werk-process";
import { reviewVsm, vsmExample, vsmPrompt } from "./vsm-draft";
import { useVsmAssistant, VsmRevision, VsmSource } from "./vsm-assistant";
import { vsmContext, emptyVsmContext } from "./vsm-assist";
import "./vsm-dialog.css";

type Props = {
  initialSource?: { notes: string; image: string };
  site: Site;
  routes: WeekRoute[];
  allowAI?: boolean;
  initialProduct?: string;
  initialModel?: string;
  onClose: () => void;
  onAdd: (
    product: Product,
    destination: Workflow | undefined,
    part: ProcessGraph,
  ) => string | undefined;
};

export function VsmDialog({
  initialSource,
  site,
  routes,
  allowAI = false,
  initialProduct,
  initialModel,
  onAdd,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [manual, setText] = useState("");
  const [replacing, askReplace] = useState(false);
  const [drafting, setDrafting] = useState(allowAI);
  const assisted = allowAI && drafting;
  const ai = useVsmAssistant(site, () => show(true), initialSource);
  const text = assisted ? (ai.proposal?.draft ?? "") : manual;
  const [reviewing, review] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const [error, warn] = useState("");
  const [productId, selectProduct] = useState(initialProduct ?? "");
  const [modelId, selectModel] = useState(initialModel ?? "");
  const [confirmed, confirm] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const checked = useMemo(() => {
    if (!reviewing) return;
    try {
      return reviewVsm(text, site);
    } catch (e) {
      return e instanceof Error ? e.message : "Check the draft and try again.";
    }
  }, [text, reviewing, site]);
  const result = typeof checked === "string" ? undefined : checked;
  const product = site.products.find((p) => p.id === productId);
  // A return to review must never silently resend a removed image, prior
  // notes or a catalogue selection the user has since withdrawn.
  const context =
    assisted && !result && ai.include
      ? vsmContext(site, product)
      : emptyVsmContext;
  const previous = ai.proposal?.source;
  const unchanged =
    previous &&
    previous.image === ai.image &&
    previous.notes === ai.notes &&
    JSON.stringify(previous.context) === JSON.stringify(context);
  const variants = product
    ? (site.workflows ?? []).filter(
        (w) => workflowProduct(w, routes) === product.id,
      )
    : [];
  const destination =
    variants.length === 1
      ? variants[0]
      : variants.find((w) => w.id === modelId);
  const canAdd =
    !replacing &&
    (!assisted || (!ai.busy && !ai.answer.trim())) &&
    product &&
    (!variants.length || destination) &&
    result?.graph &&
    !result.questions.length;
  function show(next: boolean) {
    review(next);
    askReplace(false);
    confirm(false);
    warn("");
    dialog.current?.scrollTo(0, 0);
  }
  function switchMode(next: boolean) {
    ai.cancel();
    setDrafting(next);
    show(false);
  }
  function editDraft() {
    if (assisted) setText(text);
    switchMode(false);
  }
  function chooseProduct(id: string) {
    selectProduct(id);
    selectModel("");
    confirm(false);
    warn("");
  }
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(vsmPrompt);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }
  return (
    <dialog
      className="product-starter vsm-dialog"
      ref={dialog}
      aria-labelledby={title}
      onCancel={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!result) {
            if (!assisted) show(true);
            return;
          }
          if (!canAdd || !confirmed || !product || !result.graph) return;
          warn(onAdd(product, destination, result.graph) ?? "");
        }}
      >
        <header>
          <h2 id={title}>Review value stream map</h2>
          <button type="button" aria-label="Close VSM review" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {allowAI && !result && (
          <div className="vsm-modes" role="group" aria-label="Draft method">
            <button
              type="button"
              disabled={!!ai.busy}
              aria-pressed={assisted}
              onClick={() => switchMode(true)}
            >
              <Sparkles size={16} />
              Draft with AI
            </button>
            <button
              type="button"
              disabled={!!ai.busy}
              aria-pressed={!assisted}
              onClick={() => switchMode(false)}
            >
              <FileText size={16} />
              Paste JSON
            </button>
          </div>
        )}
        {!result && assisted ? (
          <>
            <VsmSource
              ai={ai}
              site={site}
              product={product}
              choose={chooseProduct}
              context={context}
            />
            {typeof checked === "string" && <p role="alert">{checked}</p>}
            <footer>
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              {ai.proposal ? (
                unchanged ? (
                  <button
                    type="button"
                    disabled={!!ai.busy}
                    onClick={() => show(true)}
                  >
                    Return to draft <ArrowRight size={16} />
                  </button>
                ) : (
                  <p>Generate a new draft for the changed inputs.</p>
                )
              ) : (
                !manual.trim() && (
                  <button
                    type="button"
                    disabled={!!ai.busy}
                    onClick={() => {
                      switchMode(false);
                      setText(vsmExample);
                      show(true);
                    }}
                  >
                    <FileText size={16} />
                    Load example
                  </button>
                )
              )}
            </footer>
          </>
        ) : !result ? (
          <>
            <p>
              Copy the instructions into a chat with a redacted map. Paste the
              returned JSON here. This method checks the draft locally.
            </p>
            <div className="vsm-actions">
              <button type="button" onClick={copyPrompt}>
                {copy === "copied" ? <Check size={16} /> : <Copy size={16} />}
                {copy === "copied" ? "Copied" : "Copy instructions"}
              </button>
              {!text.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setText(vsmExample);
                    show(true);
                  }}
                >
                  <FileText size={16} />
                  Load example
                </button>
              )}
            </div>
            <details open={copy === "manual"}>
              <summary>
                {copy === "manual"
                  ? "Select and copy the instructions below"
                  : "Show instructions"}
              </summary>
              <textarea
                aria-label="VSM instructions"
                readOnly
                value={vsmPrompt}
                rows={7}
                onFocus={(event) => event.target.select()}
              />
            </details>
            <label>
              VSM draft (JSON)
              <textarea
                value={text}
                spellCheck={false}
                rows={7}
                placeholder="Paste the draft from your chat"
                onChange={(e) => {
                  setText(e.target.value);
                  review(false);
                }}
              />
            </label>
            {typeof checked === "string" && <p role="alert">{checked}</p>}
            <footer>
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" disabled={!text.trim()}>
                Review steps <ArrowRight size={16} />
              </button>
            </footer>
          </>
        ) : (
          <>
            <div className="vsm-title">
              <strong>{result.title}</strong>
              <span>
                {assisted && "AI proposal · "}
                {result.steps.length} steps · {result.links.length} connections
                {!assisted && text === vsmExample ? " · Example" : ""}
                {result.questions.length > 0 && (
                  <b className="vsm-open">
                    {" "}
                    · {result.questions.length} open{" "}
                    {result.questions.length === 1 ? "question" : "questions"}
                  </b>
                )}
              </span>
            </div>
            {assisted && ai.proposal?.before && (
              <Changes before={ai.proposal.before} after={result} />
            )}
            {result.steps.length > 0 && (
              <ol className="vsm-steps" aria-label="Proposed steps">
                {result.steps.map(({ name, source, detail }, index) => (
                  <li key={index}>
                    <strong>{name}</strong>
                    <p>{detail}</p>
                    <small>Map evidence · {source}</small>
                  </li>
                ))}
              </ol>
            )}
            {result.links.length > 0 && (
              <details className="vsm-links">
                <summary>Connections · {result.links.length}</summary>
                <ol className="vsm-steps">
                  {result.links.map(
                    ({ from, to, kind, when, source }, index) => (
                      <li key={index}>
                        <strong>
                          {from} → {to}
                        </strong>
                        <p>
                          {kind}
                          {when && " · " + when}
                        </p>
                        <small>Map evidence · {source}</small>
                      </li>
                    ),
                  )}
                </ol>
              </details>
            )}
            {(result.questions.length > 0 || !result.graph) && (
              <section className="vsm-questions" role="alert">
                <strong>Resolve these questions before adding the group</strong>
                <ul>
                  {result.questions.map((q, index) => (
                    <li key={index}>{q}</li>
                  ))}
                </ul>
                <p>
                  Check the map with the process owner, then update the draft.
                </p>
              </section>
            )}
            {assisted && (
              <VsmRevision
                ai={ai}
                onChange={() => {
                  confirm(false);
                  warn("");
                }}
              />
            )}
            {result.graph && !result.questions.length && (
              <>
                <label>
                  Target product
                  <select
                    value={productId}
                    onChange={(e) => chooseProduct(e.target.value)}
                  >
                    <option value="">Choose a product</option>
                    {site.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                {variants.length > 1 && (
                  <label>
                    Target process
                    <select
                      value={destination?.id ?? ""}
                      onChange={(e) => {
                        selectModel(e.target.value);
                        confirm(false);
                        warn("");
                      }}
                    >
                      <option value="">Choose a process</option>
                      {variants.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  Test this separate group before linking it. Recipes, bookings
                  and weekly assignments stay unchanged.
                </p>
                <label className="vsm-confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={!canAdd}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  I checked the map, steps and target product.
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {assisted && replacing && (
              <section className="vsm-questions" role="alert">
                <strong>Replace the draft in Paste JSON?</strong>
                <p>
                  Editing this proposal will overwrite your local JSON edits.
                </p>
                <div className="vsm-actions">
                  <button type="button" onClick={() => askReplace(false)}>
                    Keep pasted JSON
                  </button>
                  <button
                    type="button"
                    disabled={!!ai.busy}
                    onClick={editDraft}
                  >
                    Replace pasted JSON
                  </button>
                </div>
              </section>
            )}
            <footer>
              {assisted && (
                <button
                  type="button"
                  disabled={!!ai.busy}
                  onClick={() => {
                    ai.cancel();
                    show(false);
                  }}
                >
                  <ArrowLeft size={16} />
                  Edit source
                </button>
              )}
              <button
                type="button"
                disabled={!!ai.busy}
                onClick={() => {
                  if (assisted && manual.trim() && manual !== text) {
                    askReplace(true);
                    confirm(false);
                  } else editDraft();
                }}
              >
                <ArrowLeft size={16} />
                Edit draft
              </button>
              <button type="submit" disabled={!canAdd || !confirmed}>
                Add group <ArrowRight size={16} />
              </button>
            </footer>
          </>
        )}
      </form>
    </dialog>
  );
}

type Review = ReturnType<typeof reviewVsm>;
function entries(review: Review) {
  return [
    review.title,
    ...review.steps.map((s) => [s.name, s.detail, s.source].join(" · ")),
    ...review.links.map((l) =>
      [l.from + " → " + l.to, l.kind, l.when, l.source]
        .filter(Boolean)
        .join(" · "),
    ),
    ...review.questions,
  ];
}
function Changes({ before, after }: { before: Review; after: Review }) {
  const prior = entries(before);
  const next = entries(after);
  const removed = prior.filter((row) => !next.includes(row));
  const added = next.filter((row) => !prior.includes(row));
  if (!removed.length && !added.length)
    return (
      <p>
        Review the order of steps and connections. Their descriptions are
        unchanged.
      </p>
    );
  return (
    <details className="vsm-changes">
      <summary>Changes since previous draft</summary>
      {removed.length > 0 && (
        <>
          <strong>Previous</strong>
          <ul>
            {removed.map((row, i) => (
              <li key={i}>{row}</li>
            ))}
          </ul>
        </>
      )}
      {added.length > 0 && (
        <>
          <strong>Current</strong>
          <ul>
            {added.map((row, i) => (
              <li key={i}>{row}</li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
