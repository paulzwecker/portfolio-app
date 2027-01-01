import { PlantTip } from "./plant-tip";
import { BacklogPanel } from "./assistant-backlog-panel";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ImagePlus,
  LoaderCircle,
  ListChecks,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelBottom,
  PanelBottomOpen,
  PanelBottomClose,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import type { AssistantProps, ReviewChange } from "./assistant-types";
import { sketchRequest } from "./assistant-floor-plan";
import { staleStockStarter } from "./assistant-starters";
import { PreviewExamples, Starters, SetupGaps } from "./assistant-examples";
import { prepareVsmImage } from "./vsm-assist";
import "./assistant-drawer.css";

type View =
  | "Gaps"
  | "Conversation"
  | "Changes"
  | "Questions"
  | "Backlog"
  | "Context"
  | "Examples";
const views = ["Conversation", "Changes", "Questions", "Backlog"] as const;
const action = { add: "New", edit: "Changed", remove: "Remove" };

function Tool({
  title,
  icon: Icon,
  run,
  disabled,
  pressed,
}: {
  title: string;
  icon: LucideIcon;
  run: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className="fta-tool"
      title={title}
      aria-label={title}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={run}
    >
      <Icon aria-hidden size={16} />
    </button>
  );
}

function Difference({ change }: { change: ReviewChange }) {
  return (
    <span className="fta-diff" data-kind={change.kind}>
      <span>{change.before}</span>
      <ArrowRight size={14} aria-label="to" />
      <b>{change.after}</b>
    </span>
  );
}

function ReviewBar({
  chat,
  selected,
  discuss,
  inspect,
  reviewing,
}: {
  chat: AssistantProps;
  selected: ReviewChange;
  discuss: () => void;
  inspect: () => void;
  reviewing: boolean;
}) {
  const { changes, busy, onSelect } = chat;
  const index = changes.indexOf(selected);
  const deleting = selected.kind === "remove" && selected.after === "Removed";
  const removals = changes.filter(
    (c) => c.kind === "remove" && c.after === "Removed",
  ).length;
  const required = selected.dependsOn?.join(", ");
  const step = (direction: number) =>
    onSelect(changes[(index + direction + changes.length) % changes.length].id);
  return (
    <div className="fta-bar" role="group" aria-label="Review suggestions">
      <div className="fta-steps">
        <Tool
          title="Previous change"
          icon={ChevronLeft}
          disabled={changes.length === 1}
          run={() => step(-1)}
        />
        <span aria-live="polite">
          {index + 1} of {changes.length}
        </span>
        <Tool
          title="Next change"
          icon={ChevronRight}
          disabled={changes.length === 1}
          run={() => step(1)}
        />
      </div>
      <button
        type="button"
        className="fta-current"
        onClick={inspect}
        title={
          "Review " +
          selected.label +
          " · " +
          selected.before +
          " → " +
          selected.after
        }
      >
        <strong>
          {selected.conflict ? (
            <span className="fta-alert">Conflict · </span>
          ) : (
            selected.assumption && (
              <span className="fta-assumption">Assumption · </span>
            )
          )}
          {selected.inputError && (
            <span className="fta-alert">Check input · </span>
          )}
          {selected.label}
          {selected.edited && !selected.inputError && " · Edited"}
        </strong>
        <Difference change={selected} />
      </button>
      <div className="fta-decide">
        <button
          type="button"
          className="fta-primary"
          onClick={() => chat.onAccept(selected.id)}
          disabled={
            busy || !!selected.conflict || !!selected.inputError || !!required
          }
        >
          <Check size={15} />
          {deleting ? "Accept removal" : "Accept"}
        </button>
        {!selected.action && (
          <button
            type="button"
            onClick={discuss}
            disabled={busy || !!selected.inputError}
          >
            <MessageSquare size={14} />
            Discuss
          </button>
        )}
        <button
          type="button"
          onClick={() => chat.onDecline(selected.id)}
          disabled={busy}
        >
          <X size={15} />
          Decline
        </button>
      </div>
      {(selected.note || selected.inputError) && !reviewing && (
        <span
          className={selected.inputError ? "fta-alert" : "fta-assumption"}
          role="status"
        >
          {selected.inputError ?? selected.note}
        </span>
      )}
      {required && !reviewing && !selected.conflict && (
        <button type="button" className="fta-requires" onClick={inspect}>
          <span>Accept {required} first or review all</span>
          <ArrowRight size={14} />
        </button>
      )}
      {reviewing && changes.length > 1 && (
        <div className="fta-bulk">
          <span>
            {required
              ? "Requires " + required
              : "Select a change to find it in the editor."}
          </span>
          <button
            type="button"
            disabled={busy || changes.some((c) => c.conflict || c.inputError)}
            className="fta-primary"
            onClick={() => chat.onAccept()}
          >
            {removals
              ? "Accept all · " + removals + " to remove"
              : "Accept all"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => chat.onDecline()}
          >
            Decline all
          </button>
        </div>
      )}
    </div>
  );
}

function ChangeList({
  chat,
  selected,
}: {
  chat: AssistantProps;
  selected?: ReviewChange;
}) {
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = active.current;
    if (!button) return;
    if (button.previousElementSibling?.matches(".sb-tip")) {
      button.closest(".fta-scroll")?.scrollTo({ top: 0 });
    } else button.scrollIntoView({ block: "nearest" });
  }, [selected?.id]);
  if (!chat.changes.length)
    return <p className="fta-note">No suggestions awaiting review.</p>;
  return (
    <>
      <PlantTip step="review" title="Review before applying">
        Select a change to check it in the editor. Correct the proposed fields
        there, then accept or decline the change.
      </PlantTip>
      {chat.changes.map((change) => (
        <button
          type="button"
          key={change.id}
          className="fta-change"
          data-wide={change.before.length + change.after.length > 72}
          aria-pressed={change === selected}
          ref={change === selected ? active : undefined}
          onClick={() => chat.onSelect(change.id)}
        >
          <span className="fta-label">
            <strong>{change.label}</strong>
            {change.edited && <b>Edited by you</b>}
            <b data-kind={change.kind}>{action[change.kind]}</b>
            {change.assumption && <b className="fta-assumption">Assumption</b>}
          </span>
          <Difference change={change} />
          {!!change.dependsOn?.length && (
            <strong>Requires {change.dependsOn.join(", ")}</strong>
          )}
          <span>{change.reason}</span>
          {change.note && (
            <strong className="fta-assumption">{change.note}</strong>
          )}
          {change.impact && change.impact !== change.note && (
            <small>{change.impact}</small>
          )}
          {change.inputError && (
            <strong className="fta-alert">{change.inputError}</strong>
          )}
          {change.conflict && (
            <strong className="fta-alert">{change.conflict}</strong>
          )}
        </button>
      ))}
    </>
  );
}

function Context({
  chat,
  include,
}: {
  chat: AssistantProps;
  include: boolean;
}) {
  const [query, search] = useState("");
  const term = query.trim().toLowerCase();
  const rows = term
    ? chat.targets.filter((t) =>
        [t.label, t.current, t.pending].join(" ").toLowerCase().includes(term),
      )
    : chat.targets;
  return (
    <>
      <p>
        For model requests, OpenAI receives your message, any attached image,
        recent conversation and the current editor.{" "}
        {include
          ? "The list below narrows as you type to show the fields that can be shared."
          : "Turn on plant context to include fields and request edits. The list below stays local until then."}
      </p>
      {chat.savedQueries && (
        <p className="fta-note">
          With plant context on, questions can use a filtered lookup of this
          saved revision. Direct lookups stay in the app. For other questions
          the model may suggest filters. Results stay out of the model history.
          Shift filters cover fixed shifts only.
        </p>
      )}
      <p className="fta-note">
        Remove private information from text and images before sending. Previous
        images are not sent again.
      </p>
      <p className="fta-note">
        For a single input, focus it in the editor and choose Use field in the
        message box. Only that field is attached. Text and option labels stay
        local. You can also name a visible control, for example “Click Add
        material” or “Set Crew size to 3”. Review it before applying. In a
        dialog, choose the sparkle icon for form assistance.
      </p>
      <label className="fta-filter">
        <input
          type="search"
          aria-label="Filter editable fields"
          placeholder="Filter editable fields…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <span>
          {rows.length} of {chat.targets.length}
        </span>
      </label>
      {rows.map((target) => (
        <div className="fta-target" key={target.id}>
          <strong>{target.label}</strong>
          {target.kind === "process" ? (
            <details>
              <summary>Inspect shared process data</summary>
              <pre
                style={{
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  maxHeight: "16rem",
                  overflow: "auto",
                }}
              >
                {JSON.stringify(JSON.parse(target.current), null, 2)}
              </pre>
              {target.pending && (
                <details>
                  <summary>Proposed changes</summary>
                  <span>{target.pending}</span>
                </details>
              )}
            </details>
          ) : (
            <>
              <span>
                {target.current} {target.unit}
              </span>
              {target.pending && <b>Proposed {target.pending}</b>}
            </>
          )}
          {target.impact && <small>{target.impact}</small>}
        </div>
      ))}
    </>
  );
}

function Thread({
  chat,
  ask,
  view,
  setView,
  include,
  choose,
  gaps,
}: {
  chat: AssistantProps;
  ask: (index: number) => void;
  view: View;
  setView: (view: View) => void;
  include: boolean;
  choose: (message: string) => void;
  gaps: () => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const { messages, questions, changes, busy } = chat;
  const latest = messages.at(-1);
  useLayoutEffect(() => {
    const s = scroll.current;
    if (s && view !== "Changes")
      s.scrollTop = view === "Conversation" && latest ? s.scrollHeight : 0;
  }, [view, latest, busy, questions.length, changes.length, chat.context]);
  return (
    <div
      className="fta-scroll"
      ref={scroll}
      role="region"
      aria-label={view + " details"}
      tabIndex={0}
    >
      <div className="fta-body" key={view}>
        {!busy &&
          (view === "Examples" ||
            (view === "Conversation" && !messages.length)) && (
            <>
              <Starters chat={chat} onChoose={choose} gaps={gaps} />
              {chat.preview ? (
                (view === "Examples" || chat.section === "Plant map") && (
                  <div className="fta-examples">
                    <PreviewExamples chat={chat} onChoose={choose} />
                  </div>
                )
              ) : (
                <div className="fta-starter-help">
                  {chat.emptyMap && chat.section === "Plant map"
                    ? "To map a sketch, attach it and choose Use as floor plan."
                    : "Choose a prompt, then edit it before sending."}{" "}
                  {!include && "Include plant context to request changes."}
                  <button type="button" onClick={() => setView("Context")}>
                    Inspect editable fields <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </>
          )}
        {view === "Conversation" && (
          <>
            <div role="log" aria-label="Assistant conversation">
              {messages.map((message, i) => (
                <div key={i} className="fta-message" data-from={message.role}>
                  <b>
                    {message.role === "user"
                      ? "You"
                      : message.local
                        ? "Assistant · Local analysis"
                        : "Assistant"}
                  </b>
                  <p>
                    {message.hasImage && message.text !== "Image attached" && (
                      <span>
                        <ImagePlus size={14} />
                        Image attached
                      </span>
                    )}
                    {message.text}
                  </p>
                </div>
              ))}
            </div>
            {busy ? (
              <span className="fta-working" role="status">
                <LoaderCircle size={16} />{" "}
                {chat.preview
                  ? "Preparing preview…"
                  : "Waiting for the assistant…"}
              </span>
            ) : (
              <div
                className="fta-links"
                data-backlog={
                  !!chat.experiment ||
                  (!!chat.board.rows.length && !changes.length)
                }
              >
                {chat.experiment && (
                  <button type="button" onClick={chat.onExperiment}>
                    {chat.experiment.mode === "check"
                      ? "Review readiness"
                      : "Review experiment"}{" "}
                    <ArrowRight size={14} />
                  </button>
                )}
                {!!chat.board.rows.length && (
                  <button type="button" onClick={() => setView("Backlog")}>
                    Review backlog <ArrowRight size={14} />
                  </button>
                )}
                {!!changes.length && (
                  <button
                    type="button"
                    className="fta-primary"
                    onClick={() => setView("Changes")}
                  >
                    Review changes <ArrowRight size={14} />
                  </button>
                )}
                {!!questions.length && (
                  <button type="button" onClick={() => setView("Questions")}>
                    Answer questions <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {view === "Conversation" &&
          !!messages.length &&
          !busy &&
          !changes.length &&
          !questions.length &&
          !chat.discussingExperiment &&
          !chat.experiment &&
          !!chat.starters.length && (
            <>
              <strong>Next steps</strong>
              <Starters chat={chat} onChoose={choose} gaps={gaps} />
            </>
          )}
        {view === "Changes" && (
          <ChangeList
            chat={chat}
            selected={changes.find((c) => c.id === chat.selected) ?? changes[0]}
          />
        )}
        {view === "Questions" &&
          (questions.length ? (
            questions.map((question, i) => (
              <button
                type="button"
                className="fta-question"
                key={i}
                disabled={busy}
                onClick={() => ask(i)}
              >
                <span>{question}</span>
                <span>
                  Reply <ArrowRight size={14} />
                </span>
              </button>
            ))
          ) : (
            <p className="fta-note">No open questions.</p>
          ))}
        {view === "Context" && <Context chat={chat} include={include} />}
      </div>
    </div>
  );
}

const compact = 25;
const expanded = 50;
const maximum = 90;

export function AssistantDrawer(chat: AssistantProps) {
  const [open, show] = useState(!!chat.preview || chat.emptyMap);
  const [lastReveal, revealed] = useState(chat.reveal);
  const [height, resize] = useState(chat.emptyMap ? compact : expanded);
  const [view, setView] = useState<View>("Conversation");
  const [draft, write] = useState("");
  const [stockSelection, bindStock] = useState<string>();
  const staleStock = staleStockStarter(stockSelection, chat.starters);
  const [include, share] = useState(!!chat.preview);
  const [image, attach] = useState<string>();
  const [scale, setScale] = useState<{ reference: string; length: string }>();
  const [preparing, prepare] = useState(false);
  const [error, warn] = useState("");
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; height: number }>(null);
  const [closing, markClosing] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const { changes, questions, busy, board } = chat;
  const backlogCount = board.rows.filter((r) => r.status === "open").length;
  const [answer, reply] = useState<number>();
  const selected = changes.find((c) => c.id === chat.selected) ?? changes[0];
  const target = changes.find((c) => c.id === chat.discussing);
  const status = busy
    ? "Working…"
    : changes.length
      ? changes.length +
        (changes.length === 1 ? " change" : " changes") +
        " to review"
      : questions.length
        ? questions.length +
          (questions.length === 1 ? " question" : " questions")
        : chat.error
          ? "Action needed"
          : chat.gaps.length
            ? chat.gaps.length +
              (chat.gaps.length === 1 ? " setup gap" : " setup gaps")
            : "";
  const prompt =
    (answer !== undefined && questions.length > 1
      ? "Answer to question " + (answer + 1) + "\n"
      : "") + draft.trim();
  const floorPlan =
    image && !target && !chat.discussingExperiment ? scale : undefined;
  const message = floorPlan
    ? (sketchRequest(floorPlan.reference, floorPlan.length, prompt) ?? "")
    : prompt;
  const disabled =
    staleStock ||
    (!!floorPlan && (!message || !include)) ||
    busy ||
    preparing ||
    message.length > 6000 ||
    (!draft.trim() && !image) ||
    ((!!target || !!chat.discussingExperiment) && !include);
  useLayoutEffect(() => {
    const element =
      panel.current!.querySelector<HTMLElement>(".fta-pane") ?? panel.current!;
    const builder = element.closest<HTMLElement>(".sb");
    const observer = new ResizeObserver(() =>
      builder?.style.setProperty(
        "--assistant-height",
        element.offsetHeight + "px",
      ),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);

  // Keep the review open if validation leaves any proposals unresolved.
  const [hadChanges, rememberChanges] = useState(changes.length > 0);
  if (hadChanges !== changes.length > 0) {
    rememberChanges(changes.length > 0);
    if (!changes.length && view === "Changes") setView("Conversation");
  }

  // An editor highlight can reopen the drawer directly on the selected change.
  if (chat.reveal !== lastReveal) {
    revealed(chat.reveal);
    if (chat.reveal) {
      show(true);
      setView(
        chat.reveal.id === "experiment"
          ? "Conversation"
          : chat.reveal.id === "backlog"
            ? "Backlog"
            : "Changes",
      );
      if (height > expanded) resize(expanded);
    }
  }
  function navigate(id: string) {
    if (height > expanded) resize(expanded);
    chat.onSelect(id);
  }
  const review = {
    ...chat,
    onSelect: navigate,
    ...(view === "Context" &&
      chat.targetsFor && {
        targets: chat.targetsFor(message, image, !!floorPlan),
      }),
  };
  function collapse() {
    drag.current = null;
    markClosing(false);
    show(false);
    requestAnimationFrame(() => launch.current?.focus({ preventScroll: true }));
  }
  function shouldClose(event: React.PointerEvent<HTMLDivElement>) {
    // The true minimum also depends on the composer, review bar and screen.
    // Close only when the pointer travels below the stopped handle.
    return (
      !!drag.current &&
      event.currentTarget.hasPointerCapture(event.pointerId) &&
      (height === compact ||
        event.currentTarget.parentElement!.offsetHeight >
          (window.innerHeight * height) / 100 + 1) &&
      event.clientY > drag.current.y &&
      event.clientY > event.currentTarget.getBoundingClientRect().bottom + 32
    );
  }
  function showGaps() {
    if (height === compact) resize(expanded);
    setView("Gaps");
  }
  function focus() {
    setView("Conversation");
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }
  function ask(index: number) {
    reply(index);
    focus();
  }
  async function pick(file?: File) {
    if (chat.preview || !file || busy || preparing) return;
    if (height === compact) resize(expanded);
    attach(undefined);
    setScale(undefined);
    warn("");
    prepare(true);
    try {
      attach(await prepareVsmImage(file));
    } catch (e) {
      warn(e instanceof Error ? e.message : "Could not read the image.");
    } finally {
      prepare(false);
    }
  }
  async function send() {
    if (disabled) return;
    if (height === compact) resize(expanded);
    setView("Conversation");
    warn("");
    if (await chat.onSend(message, image, include, !!floorPlan)) {
      setScale(undefined);
      write("");
      bindStock(undefined);
      reply(undefined);
      attach(undefined);
    }
  }
  if (!open)
    return (
      <aside
        className="fta-launch"
        ref={panel}
        aria-label="Factory Twin assistant"
      >
        <button
          type="button"
          aria-expanded="false"
          aria-label="Open assistant"
          aria-describedby={status ? panelId : undefined}
          ref={launch}
          onClick={() => {
            show(true);
            // Do not open the on-screen keyboard over a review on touch devices.
            if (
              !busy &&
              view === "Conversation" &&
              !window.matchMedia("(pointer: coarse)").matches
            )
              focus();
            else
              requestAnimationFrame(() =>
                panel.current
                  ?.querySelector<HTMLButtonElement>(
                    '.fta-tabs [aria-pressed="true"], .fta-info [aria-pressed="true"]',
                  )
                  ?.focus({ preventScroll: true }),
              );
          }}
        >
          <Sparkles size={16} />{" "}
          {chat.preview ? "Assistant preview" : "Assistant"}
          {status && (
            <span id={panelId} aria-live="polite">
              {status}
            </span>
          )}
          <PanelBottomOpen size={18} aria-hidden />
        </button>
      </aside>
    );

  return (
    <aside
      className="fta"
      data-view={view}
      data-peek={
        height === compact &&
        view === "Conversation" &&
        !chat.messages.length &&
        !changes.length &&
        !busy
      }
      data-busy={busy}
      aria-label="Factory Twin assistant"
      ref={panel}
      style={{ "--fta-height": height + "dvh" } as CSSProperties}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.nativeEvent.isComposing) collapse();
      }}
    >
      <div className="fta-pane" id={panelId}>
        <div
          role="separator"
          aria-controls={panelId}
          aria-label="Resize assistant"
          className="fta-grab"
          aria-orientation="horizontal"
          data-closing={closing}
          aria-valuemin={compact}
          aria-valuemax={maximum}
          aria-valuenow={height}
          tabIndex={0}
          title="Drag down to close, use ↑ and ↓ to resize, or press Escape"
          onKeyDown={(e) => {
            const next = {
              ArrowUp: height + 5,
              ArrowDown: height - 5,
              Home: compact,
              End: maximum,
            }[e.key];
            if (next !== undefined) {
              e.preventDefault();
              if (next < compact && height === compact) collapse();
              else resize(Math.min(maximum, Math.max(compact, next)));
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              y: e.clientY,
              height: e.currentTarget.parentElement!.offsetHeight,
            };
          }}
          onPointerMove={(e) => {
            const from = drag.current;
            if (!from || !e.currentTarget.hasPointerCapture(e.pointerId))
              return;
            const size = Math.round(
              ((from.height + from.y - e.clientY) / window.innerHeight) * 100,
            );
            resize(Math.min(maximum, Math.max(compact, size)));
            markClosing(shouldClose(e));
          }}
          onPointerUp={(e) => {
            if (shouldClose(e)) {
              resize(compact);
              collapse();
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null;
            markClosing(false);
          }}
        >
          {closing && <span>Release to close</span>}
        </div>
        <div className="fta-head">
          <div className="fta-title" title={chat.context}>
            <Sparkles size={17} />
            <b>{chat.preview ? "Assistant preview" : "Assistant"}</b>
            <span>{chat.context}</span>
          </div>
          <div
            role="group"
            aria-label="Assistant sections"
            className="fta-tabs"
          >
            {views.map((v) => {
              const count =
                v === "Changes"
                  ? changes.length
                  : v === "Questions"
                    ? questions.length
                    : v === "Backlog"
                      ? backlogCount
                      : 0;
              return (
                <button
                  type="button"
                  key={v}
                  aria-pressed={view === v}
                  aria-label={v}
                  data-pending={v === "Changes" && count > 0}
                  onClick={() => {
                    if (height === compact && v !== "Conversation")
                      resize(expanded);
                    setView(v);
                  }}
                >
                  {v}
                  {count > 0 && <span>{count}</span>}
                </button>
              );
            })}
          </div>
          <div className="fta-tools">
            <button
              type="button"
              className="fta-gaps-tool"
              aria-label="Help with setup gaps"
              title={"Help with setup gaps · " + chat.gaps.length}
              aria-pressed={view === "Gaps"}
              onClick={() =>
                view === "Gaps" ? setView("Conversation") : showGaps()
              }
            >
              <ListChecks size={16} aria-hidden />
              <span>Gaps · {chat.gaps.length}</span>
            </button>
            <button
              type="button"
              aria-label="Follow assistant"
              title="Follow suggestions in the editor"
              aria-pressed={chat.follow}
              onClick={() => chat.onFollow(!chat.follow)}
            >
              <Crosshair size={16} />
              <span>Follow</span>
            </button>
            {chat.canUndo && (
              <Tool
                title="Undo assistant edit"
                disabled={busy}
                icon={Undo2}
                run={chat.onUndo}
              />
            )}
            {!!chat.messages.length && (
              <Tool
                title="Clear chat"
                icon={Trash2}
                disabled={busy || preparing || !!changes.length}
                run={() => {
                  chat.onClear();
                  reply(undefined);
                  write("");
                  bindStock(undefined);
                  attach(undefined);
                  share(!!chat.preview);
                  warn("");
                  setView("Conversation");
                }}
              />
            )}
            {height <= compact ? (
              <Tool
                title="Expand assistant"
                icon={PanelBottomOpen}
                run={() => resize(expanded)}
              />
            ) : (
              <Tool
                title="Compact assistant"
                icon={PanelBottom}
                run={() => resize(compact)}
              />
            )}
            {height >= maximum ? (
              <Tool
                title="Restore assistant"
                icon={Minimize2}
                run={() => resize(expanded)}
              />
            ) : (
              <Tool
                title="Maximize assistant"
                icon={Maximize2}
                run={() => resize(maximum)}
              />
            )}
            <button
              type="button"
              className="fta-collapse sb-panel-toggle"
              title="Collapse assistant"
              aria-label="Collapse assistant"
              onClick={collapse}
            >
              <PanelBottomClose size={22} aria-hidden />
              <span>Collapse</span>
            </button>
          </div>
        </div>
        {view === "Gaps" ? (
          <SetupGaps
            chat={{
              ...chat,
              onFinding: (item) => {
                chat.onFinding(item);
                setView("Conversation");
                resize(compact);
              },
            }}
          />
        ) : view === "Backlog" ? (
          <BacklogPanel
            board={{
              ...board,
              locate: (id) => {
                board.locate(id);
                if (height > expanded) resize(expanded);
              },
              discuss: (id) => {
                const item = board.rows.find((r) => r.id === id);
                if (!item || busy) return;
                board.locate(id);
                if (chat.discussing || chat.discussingExperiment)
                  chat.onDiscuss();
                const request =
                  board.prompt(id) ??
                  [
                    "Review backlog item “" +
                      item.component +
                      "”" +
                      (item.scope ? " in " + item.scope : "") +
                      ".",
                    item.purpose,
                    item.question,
                  ].join(" ");
                write((d) => (d.trim() ? d + "\n" + request : request));
                reply(undefined);
                if (height > expanded) resize(expanded);
                focus();
              },
            }}
          />
        ) : (
          <>
            {selected && (
              <ReviewBar
                chat={review}
                selected={selected}
                reviewing={view === "Changes"}
                inspect={() => {
                  setView("Changes");
                  navigate(selected.id);
                }}
                discuss={() => {
                  reply(undefined);
                  chat.onDiscuss(selected.id);
                  focus();
                }}
              />
            )}
            <Thread
              chat={{
                ...review,
                onExperiment: () => {
                  review.onExperiment();
                  collapse();
                },
              }}
              view={view}
              setView={setView}
              include={include}
              ask={ask}
              gaps={showGaps}
              choose={(message) => {
                if (busy) return;
                if (chat.discussing || chat.discussingExperiment)
                  chat.onDiscuss();
                reply(undefined);
                bindStock(
                  chat.starters.find((s) => s.message === message)
                    ?.stockSelection,
                );
                write(message);
                setView("Conversation");
                if (!window.matchMedia("(pointer: coarse)").matches) focus();
              }}
            />
            <form
              className="fta-compose"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              {staleStock && (
                <p className="fta-alert" role="alert">
                  The selected step or its duration changed. Choose the prompt
                  again or clear the message.
                </p>
              )}
              {message.length > 6000 && (
                <p role="alert" className="fta-alert">
                  Shorten the message to 6,000 characters.
                </p>
              )}
              {(error || chat.error) && (
                <p className="fta-alert" role="alert">
                  {error || chat.error}
                </p>
              )}
              <div className="fta-editor">
                {answer !== undefined && questions[answer] && (
                  <div className="fta-chip">
                    <span>
                      Question {answer + 1} · {questions[answer]}
                    </span>
                    <Tool
                      title="Cancel reply"
                      icon={X}
                      disabled={busy}
                      run={() => reply(undefined)}
                    />
                  </div>
                )}
                {chat.discussingExperiment && (
                  <div className="fta-chip">
                    <MessageSquare size={14} />
                    <span
                      title={[
                        chat.discussingExperiment.question,
                        chat.discussingExperiment.rationale,
                        chat.discussingExperiment.values.join(", "),
                        chat.discussingExperiment.targetId,
                        chat.discussingExperiment.includeCost
                          ? "Include cost comparison"
                          : "No cost comparison",
                      ]
                        .filter(Boolean)
                        .join("\n")}
                    >
                      {include
                        ? "Share experiment settings"
                        : "Include plant context to discuss"}{" "}
                      · {chat.discussingExperiment.weeks} wk ·{" "}
                      {chat.discussingExperiment.lever} ·{" "}
                      {chat.discussingExperiment.metric}
                    </span>
                    <Tool
                      title="Cancel discussion"
                      icon={X}
                      disabled={busy}
                      run={() => chat.onDiscuss()}
                    />
                  </div>
                )}
                {target && (
                  <div className="fta-chip">
                    <MessageSquare size={14} />
                    <span>
                      {include ? "Discuss" : "Include plant context to discuss"}{" "}
                      · {target.label}
                    </span>
                    <Tool
                      title="Cancel discussion"
                      icon={X}
                      disabled={busy}
                      run={() => chat.onDiscuss()}
                    />
                  </div>
                )}
                {!chat.preview && image && (
                  <div className="fta-chip">
                    <Image
                      alt="Attachment preview"
                      width={58}
                      height={42}
                      unoptimized
                      src={image}
                    />
                    {!target && !chat.discussingExperiment && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={!!floorPlan}
                        onClick={() =>
                          setScale(
                            floorPlan
                              ? undefined
                              : { reference: "", length: "" },
                          )
                        }
                      >
                        Use as floor plan
                      </button>
                    )}
                    {chat.onMap && !floorPlan && (
                      <button
                        type="button"
                        disabled={busy || message.length > 6000}
                        onClick={() => {
                          chat.onMap?.(draft, image);
                          attach(undefined);
                          show(false);
                        }}
                      >
                        Review as VSM <ArrowRight size={14} />
                      </button>
                    )}
                    <Tool
                      title="Remove image"
                      icon={X}
                      disabled={busy}
                      run={() => attach(undefined)}
                    />
                  </div>
                )}
                {floorPlan && (
                  <fieldset
                    className="fta-reference"
                    disabled={busy}
                    aria-label="Floor plan scale"
                  >
                    <label>
                      Reference in sketch
                      <input
                        type="text"
                        placeholder="Mixing hall north wall"
                        maxLength={120}
                        value={floorPlan.reference}
                        onChange={(e) =>
                          setScale({ ...floorPlan, reference: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Reference length (m)
                      <input
                        inputMode="decimal"
                        placeholder="60"
                        maxLength={12}
                        value={floorPlan.length}
                        onChange={(e) =>
                          setScale({ ...floorPlan, length: e.target.value })
                        }
                      />
                    </label>
                    <small role="status">
                      {!message
                        ? "Identify one feature on the drawing and give its length in metres."
                        : include
                          ? "Check estimated dimensions and positions on the map before accepting."
                          : "Include plant context to share the map and request editable placements."}
                    </small>
                  </fieldset>
                )}
                <div className="fta-input">
                  {!chat.preview && (
                    <>
                      <input
                        ref={chooser}
                        hidden
                        type="file"
                        aria-label="Assistant image"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={busy || preparing}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          void pick(file);
                        }}
                      />
                      <Tool
                        title={image ? "Replace image" : "Attach image"}
                        icon={ImagePlus}
                        disabled={busy || preparing}
                        run={() => chooser.current?.click()}
                      />
                    </>
                  )}
                  {chat.field && !image && include && (
                    <button
                      className="fta-field"
                      type="button"
                      disabled={busy}
                      aria-pressed={chat.field.attached}
                      title={
                        chat.field.attached
                          ? "Detach " + chat.field.label
                          : "Use field · " +
                            chat.field.label +
                            ". Text and option labels stay local."
                      }
                      onClick={() => {
                        if (chat.field?.attached) {
                          chat.field.clear();
                          if (draft === "Set field to ") write("");
                        } else if (chat.field?.attach()) {
                          if (!draft) write("Set field to ");
                          input.current?.focus();
                        } else warn("Select the field again in the editor.");
                      }}
                    >
                      <Crosshair size={14} />
                      <span>
                        {chat.field.attached ? "Selected field" : "Use field"} ·{" "}
                        {chat.field.label}
                      </span>
                      {chat.field.attached && <X size={14} />}
                    </button>
                  )}
                  <textarea
                    rows={1}
                    aria-label="Message assistant"
                    title="Enter sends. Shift + Enter starts a new line."
                    placeholder={
                      chat.preview
                        ? "Try an example…"
                        : preparing
                          ? "Preparing image…"
                          : floorPlan
                            ? "Add layout details (optional)…"
                            : "Ask about the plant…"
                    }
                    ref={input}
                    value={draft}
                    maxLength={6000}
                    readOnly={busy}
                    onPaste={(e) => {
                      if (e.clipboardData.files.length) {
                        e.preventDefault();
                        void pick(e.clipboardData.files[0]);
                      }
                    }}
                    onChange={(e) => {
                      if (!e.target.value.trim()) bindStock(undefined);
                      write(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />
                  {busy ? (
                    <Tool
                      title="Stop request"
                      icon={Square}
                      run={chat.onCancel}
                    />
                  ) : (
                    <button
                      type="submit"
                      className="fta-primary"
                      disabled={disabled}
                      aria-label="Send message"
                      title="Send message"
                    >
                      <ArrowUp size={18} />
                    </button>
                  )}
                </div>
                <div className="fta-info">
                  {chat.preview ? (
                    <>
                      <span>Local preview · No AI calls</span>
                      <button
                        type="button"
                        aria-pressed={view === "Examples"}
                        disabled={
                          busy ||
                          !!changes.length ||
                          !!chat.discussingExperiment
                        }
                        onClick={() =>
                          setView(
                            view === "Examples" ? "Conversation" : "Examples",
                          )
                        }
                      >
                        {view === "Examples" ? "Back to chat" : "Examples"}
                      </button>
                    </>
                  ) : (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={include}
                          disabled={busy}
                          onChange={(e) => {
                            if (!e.target.checked) chat.field?.clear();
                            share(e.target.checked);
                          }}
                        />
                        Include plant context
                      </label>
                      <button
                        type="button"
                        aria-pressed={view === "Context"}
                        onClick={() =>
                          setView(
                            view === "Context" ? "Conversation" : "Context",
                          )
                        }
                      >
                        {view === "Context"
                          ? "Back to chat"
                          : "What goes to OpenAI?"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </aside>
  );
}
