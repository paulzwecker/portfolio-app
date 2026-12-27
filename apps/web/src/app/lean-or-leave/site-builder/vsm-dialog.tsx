import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, FileText, X } from "lucide-react";
import type { Product, Site } from "./model";
import type { ProcessGraph } from "./process-v7";
import type { WeekRoute } from "./week-model";
import { workflowProduct, type Workflow } from "./werk-process";
import { reviewVsm, vsmExample, vsmPrompt } from "./vsm-draft";
import "./vsm-dialog.css";

type Props = {
  site: Site;
  routes: WeekRoute[];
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
  site,
  routes,
  initialProduct,
  initialModel,
  onAdd,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [text, setText] = useState("");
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
    product &&
    (!variants.length || destination) &&
    result?.graph &&
    !result.questions.length;
  function show(next: boolean) {
    review(next);
    confirm(false);
    warn("");
    dialog.current?.scrollTo(0, 0);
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
            show(true);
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
        {!result ? (
          <>
            <p>
              Copy the instructions into a chat with a redacted map. Paste the
              returned JSON here. Factory Twin does not upload the image or call
              an AI service.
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
                {result.steps.length} map entries
                {text === vsmExample ? " · Example" : ""}
              </span>
            </div>
            <ol className="vsm-steps">
              {result.steps.map(({ name, source, detail }, index) => (
                <li key={index}>
                  <strong>{name}</strong>
                  <p>{detail}</p>
                  <small>Map evidence · {source}</small>
                </li>
              ))}
            </ol>
            {result.questions.length > 0 || !result.graph ? (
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
            ) : (
              <>
                <label>
                  Target product
                  <select
                    value={productId}
                    onChange={(e) => {
                      selectProduct(e.target.value);
                      selectModel("");
                      confirm(false);
                      warn("");
                    }}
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
            <footer>
              <button type="button" onClick={() => show(false)}>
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
