import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import type { Binding } from "./assistant-control";
import type { Proposal } from "./assistant-review";
import "./assistant-dialog-control.css";

type Choice = {
  node: HTMLElement;
  label: string;
  kind?: string;
  values?: string[];
};
type Review = { field: Binding; proposal: Proposal };
type Props = {
  preview: boolean;
  choices: (scope: HTMLElement) => Choice[];
  request: (
    scope: HTMLElement,
    node: HTMLElement,
    text: string,
    ai: boolean,
    signal: AbortSignal,
  ) => Promise<Review>;
  accept: (field: Binding, p: Proposal) => void;
};

// The browser makes the normal drawer inert during showModal(). Keep the
// smaller field helper inside the native dialog's accessibility boundary.
const approved =
  ".sbm-dialog:not(.sbm-uses), .sbt-profile, .sbt-break-editor, .rotation-modal, .ft-dist, .sb-map-panel";
function editor() {
  const dialog =
    document.querySelector<HTMLDialogElement>(
      ".sb-workspace dialog[open]:focus-within",
    ) ??
    document.querySelector<HTMLDialogElement>(".sb-workspace dialog[open]");
  if (
    !dialog?.matches(approved) ||
    dialog.closest(".sb-proposed, .twin-form, [inert]") ||
    dialog.querySelector("h3")?.textContent?.startsWith("Proposal")
  )
    return;
  return dialog;
}

export function EditorDialogControl(props: Props) {
  const [scope, setScope] = useState<HTMLDialogElement>();
  useEffect(() => {
    const root = document.querySelector(".sb-workspace");
    if (!root) return;
    // A dialog can be mounted before it opens and removed without close().
    const update = () => setScope(editor());
    const observer = new MutationObserver((changes) => {
      if (
        changes.some((change) =>
          change.type === "attributes"
            ? change.target instanceof HTMLDialogElement
            : [...change.addedNodes, ...change.removedNodes].some(
                (n) =>
                  n instanceof Element &&
                  (n.matches("dialog") || n.querySelector("dialog")),
              ),
        )
      )
        update();
    });
    update();
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);
  const header = scope?.querySelector<HTMLElement>(
    ":scope > header, :scope > .rotation-head, :scope > form > header, :scope > form > .sbt-row:first-child",
  );
  if (!scope || !header) return null;
  return createPortal(<FormAssistant scope={scope} {...props} />, header);
}

function FormAssistant({
  scope,
  choices,
  request,
  accept,
  preview,
}: Props & { scope: HTMLDialogElement }) {
  const [options, setOptions] = useState<Choice[]>([]);
  const [index, select] = useState(0);
  const [text, write] = useState("");
  const [ai, include] = useState(false);
  const [review, stage] = useState<Review>();
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const selected = options[index];
  const popover = useRef<HTMLDivElement>(null);
  const id = useId();
  const last = useRef<EventTarget | null>(null);
  useEffect(() => {
    function focused(e: Event) {
      if (
        e.target instanceof HTMLElement &&
        !e.target.closest(".fta-dialog-control,.fta-dialog-trigger")
      )
        last.current = e.target;
    }
    scope.addEventListener("focusin", focused);
    return () => {
      scope.removeEventListener("focusin", focused);
      controller.current?.abort();
    };
  }, [scope]);
  function reset() {
    controller.current?.abort();
    controller.current = null;
    stage(undefined);
    warn("");
    write("");
    include(false);
    working(false);
  }
  function prepare() {
    reset();
    const current = choices(scope).filter(
      (c) => c.node.closest("dialog") === scope,
    );
    setOptions(
      current.map((item) => ({
        ...item,
        values:
          item.kind === "Checkbox"
            ? ["yes", "no"]
            : item.node instanceof HTMLSelectElement
              ? Array.from(item.node.options)
                  .filter((o) => !o.matches(":disabled") && o.label.trim())
                  .map((o) => o.label)
              : undefined,
      })),
    );
    select(
      Math.max(
        0,
        current.findIndex((c) => c.node === last.current),
      ),
    );
  }
  async function run() {
    if (!selected || busy) return;
    if (review) {
      try {
        accept(review.field, review.proposal);
        popover.current?.hidePopover();
        if (selected.node.isConnected) {
          selected.node.focus({ preventScroll: true });
          selected.node.scrollIntoView({ block: "center", inline: "nearest" });
        }
      } catch (e) {
        stage(undefined);
        warn(e instanceof Error ? e.message : "Check the form.");
      }
      return;
    }
    const job = new AbortController();
    controller.current = job;
    working(true);
    warn("");
    try {
      const proposed = await request(
        scope,
        selected.node,
        text,
        ai,
        job.signal,
      );
      if (!job.signal.aborted) stage(proposed);
    } catch (e) {
      if (!job.signal.aborted)
        warn(e instanceof Error ? e.message : "Check the field.");
    } finally {
      if (controller.current === job) {
        working(false);
        controller.current = null;
      }
    }
  }
  return (
    <>
      <button
        type="button"
        className="fta-dialog-trigger"
        aria-label="Form assistant"
        title="Form assistant"
        popoverTarget={id}
        onClick={prepare}
      >
        <Sparkles size={16} aria-hidden />
      </button>
      <div
        popover="auto"
        ref={popover}
        className="fta-dialog-control"
        role="group"
        id={id}
        aria-label="Form assistant"
        onToggle={(e) => {
          if (e.newState === "closed") reset();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (
            e.key === "Enter" &&
            e.target instanceof HTMLTextAreaElement &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing
          ) {
            e.preventDefault();
            if (text.trim()) void run();
          }
        }}
      >
        <div>
          <strong>Form assistant</strong>
          <button
            type="button"
            aria-label="Close form assistant"
            popoverTarget={id}
            popoverTargetAction="hide"
          >
            <X size={15} />
          </button>
        </div>
        {!selected ? (
          <span>No editable controls in this form.</span>
        ) : review ? (
          <>
            <strong>{review.field.label}</strong>
            <span>
              {review.proposal.review.before} →{" "}
              <b>{review.proposal.review.after}</b>
            </span>
            <small>Uses the normal form behavior. Save separately.</small>
            <div>
              <button type="button" onClick={() => stage(undefined)}>
                Revise
              </button>
              <button type="button" className="fta-dialog-run" onClick={run}>
                Accept
              </button>
            </div>
          </>
        ) : (
          <>
            <select
              aria-label="Form control"
              disabled={busy}
              value={index}
              onChange={(e) => {
                select(Number(e.target.value));
                reset();
              }}
            >
              {options.map((entry, i) => (
                <option key={i} value={i}>
                  {entry.kind ?? "Button"} · {entry.label}
                </option>
              ))}
            </select>
            {selected.kind && (
              <>
                {!ai && selected.values ? (
                  <select
                    aria-label="Proposed field value"
                    value={text}
                    onChange={(e) => write(e.target.value)}
                  >
                    <option value="" disabled>
                      Choose a value
                    </option>
                    {selected.values.map((label, i) => (
                      <option key={i} value={label}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <textarea
                    rows={2}
                    maxLength={ai ? 1000 : 360}
                    value={text}
                    readOnly={busy}
                    onChange={(e) => write(e.target.value)}
                    aria-label={
                      ai ? "Ask about selected field" : "Proposed field value"
                    }
                    placeholder={ai ? "Describe the new value…" : "New value…"}
                  />
                )}
                {!preview && (
                  <label>
                    <input
                      type="checkbox"
                      checked={ai}
                      disabled={busy}
                      onChange={(e) => {
                        include(e.target.checked);
                        write("");
                        warn("");
                      }}
                    />{" "}
                    Ask AI about this field
                  </label>
                )}
              </>
            )}
            <small>
              {ai
                ? "OpenAI receives your message and the field type. The current value, names and option labels stay local."
                : "Local review only. Saving remains a separate step."}
            </small>
            {error && <span role="alert">{error}</span>}
            <button
              type="button"
              className="fta-dialog-run"
              disabled={busy || (!!selected.kind && !text.trim())}
              onClick={run}
            >
              {busy ? "Waiting…" : ai ? "Ask assistant" : "Review"}
            </button>
          </>
        )}
      </div>
    </>
  );
}
