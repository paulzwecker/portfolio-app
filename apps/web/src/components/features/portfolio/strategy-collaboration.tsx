"use client";
import { AgentProgress } from "@/components/editor/agent-progress";
import {
  progressMedia,
  readAgentReply,
  type AgentStage,
} from "@/lib/agent-progress";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  ArrowUp,
  History,
  MessagesSquare,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  AgentSelector,
  AgentDetails,
  ModelComparison,
  type Profile,
  type Variant,
} from "@/components/editor/agent-controls";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DiscussionDivider } from "@/components/editor/discussion-divider";
import { DocumentChanges } from "@/components/editor/document-changes";
import { dateTime } from "@/lib/display";
import {
  applyEdits,
  maxStrategyLength,
  validStrategyReply,
  type StrategyQuestion,
  type ResearchQuestion,
  type ResearchTarget,
  validResearchReply,
  type StrategyEdit,
} from "@/lib/strategy";
import {
  checkpoint,
  restore,
  sameFields,
  fitsHistory,
  type Snapshot,
  type StrategyDraft,
} from "./strategy-draft";

export function AgentEdits({ edits }: { edits: StrategyEdit[] }) {
  if (!edits.length) return null;
  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        Accepted agent edits ({edits.length})
      </summary>
      <p className="my-2 text-xs text-muted-foreground">
        Shown as accepted, before any subsequent revisions.
      </p>
      {edits.map((edit, i) => (
        <div key={i} className="border-t py-2">
          <DocumentChanges {...edit} />
        </div>
      ))}
    </details>
  );
}

function Versions({
  versions,
  restoreVersion,
}: {
  versions: Snapshot[];
  restoreVersion: (s: Snapshot) => void;
}) {
  return (
    <div className="min-h-0 space-y-3 overflow-y-auto p-3">
      <p className="text-xs text-muted-foreground">
        Last 20 draft versions in this tab. Restoring adds a new version.
      </p>
      {versions
        .map((v, i) => {
          const prev = versions[i - 1];
          return (
            <section key={v.number} className="space-y-2 rounded-lg border p-3">
              <h4 className="font-semibold">
                D{v.number} ·{" "}
                {v.restoredFrom ? "Restored D" + v.restoredFrom : v.author}
                {i === versions.length - 1 && " · Latest"}
              </h4>
              <p className="text-xs text-muted-foreground">{dateTime(v.at)}</p>
              {prev && prev.markdown !== v.markdown && (
                <details open={i === versions.length - 1}>
                  <summary className="mb-1 cursor-pointer text-primary">
                    Changes from D{prev.number}
                  </summary>
                  <DocumentChanges before={prev.markdown} after={v.markdown} />
                </details>
              )}
              {(["horizon", "requiredReturn", "cap"] as const).map(
                (k) =>
                  prev &&
                  prev[k] !== v[k] && (
                    <div key={k}>
                      {
                        {
                          horizon: "Years",
                          requiredReturn: "Required return (%)",
                          cap: "Max position (%)",
                        }[k]
                      }{" "}
                      {prev[k] || "—"} → {v[k] || "—"}
                    </div>
                  ),
              )}
              <details>
                <summary className="cursor-pointer">Full text</summary>
                <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {v.markdown || "Empty document"}
                </p>
              </details>
              {i !== versions.length - 1 && (
                <Button
                  variant="outline"
                  type="button"
                  size="sm"
                  onClick={() => restoreVersion(v)}
                >
                  <RotateCcw />
                  Restore D{v.number}
                </Button>
              )}
            </section>
          );
        })
        .reverse()}
    </div>
  );
}

export function DocumentCollaboration({
  draft,
  setDraft,
  portfolio,
  research,
  available,
  stale,
  busy,
  children,
}: {
  draft: StrategyDraft;
  setDraft: (next: SetStateAction<StrategyDraft | null>) => void;
  portfolio?: string;
  research?: ResearchTarget;
  available: boolean;
  stale: boolean;
  busy: boolean;
  children: ReactNode;
}) {
  const [view, setView] = useState<"Document" | "Discussion" | "Versions">(
    "Document",
  );
  const paper = research?.section === "Investment paper";
  const [collapsed, collapse] = useState(false);
  const [split, setSplit] = useState(paper ? 26 : 35);
  const [mode, setMode] = useState<"ask" | "suggest">(
    paper ? "suggest" : "ask",
  );
  const [profile, setProfile] = useState<Profile>("auto");
  const [comparison, setComparison] = useState<{
    rows: Variant[];
    version: number;
    question: string;
    source: string;
  }>();
  const [viewResults, showResults] = useState(false);
  const [outgoing, setOutgoing] = useState<{
    question: string;
    mode: "ask" | "suggest";
    translate: boolean;
    profile: Profile;
    compare: boolean;
  }>();
  const [message, setMessage] = useState("");
  const [stage, setStage] = useState<AgentStage>();
  const [finished, setFinished] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const skip = draft.pending?.skip ?? [];
  function setSkip(skip: number[]) {
    if (draft.pending)
      setDraft({ ...draft, pending: { ...draft.pending, skip } });
  }
  const [epoch, setEpoch] = useState(0);
  const suggestions = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const versions = draft.versions ?? [];
  const latest = versions.at(-1);
  const dirty = !latest || !sameFields(latest, draft);
  const pending =
    !dirty && draft.pending?.version === latest.number
      ? draft.pending.edits
      : [];
  const chosen = pending.filter((_, i) => !skip.includes(i));
  const accepted = [...(draft.accepted ?? []), ...chosen];
  const candidate = applyEdits(draft.markdown, chosen);
  const next =
    candidate !== null &&
    candidate.length <= (research?.limit ?? maxStrategyLength)
      ? candidate
      : null;
  const turns = draft.turns ?? [];
  const documentVersion = (latest?.number ?? 0) + (dirty ? 1 : 0);
  const currentVersion = useRef(documentVersion);
  useEffect(() => {
    currentVersion.current = documentVersion;
  }, [documentVersion]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!dirty || draft.markdown.length > maxStrategyLength) return;
    const timer = setTimeout(
      () => setDraft((d) => (d ? checkpoint(d) : null)),
      1500,
    );
    return () => clearTimeout(timer);
  }, [dirty, draft, setDraft]);
  useEffect(() => {
    const list = thread.current;
    if (!list || view === "Versions") return;
    const start = suggestions.current;
    list.scrollTop =
      start && !waiting && !error
        ? Math.min(list.scrollHeight - list.clientHeight, start.offsetTop - 12)
        : list.scrollHeight;
  }, [turns.length, waiting, view, error, pending.length, stage]);
  function show(tab: typeof view) {
    if (tab === "Versions" && dirty) setDraft(checkpoint(draft));
    setView(tab);
  }
  function replace(value: StrategyDraft) {
    setDraft(value);
    setError("");
    setEpoch((x) => x + 1);
    setView("Document");
  }
  function decision(status: "Applied" | "Partially applied" | "Dismissed") {
    const run = draft.pending?.runId;
    return run
      ? turns.map((t) =>
          t.agent?.run_id === run ? { ...t, decision: status } : t,
        )
      : turns;
  }
  function apply() {
    if (
      !chosen.length ||
      next === null ||
      !fitsHistory(accepted) ||
      stale ||
      waiting
    )
      return;
    replace(
      checkpoint(
        {
          ...draft,
          markdown: next,
          accepted,
          turns: decision(skip.length ? "Partially applied" : "Applied"),
          pending: undefined,
        },
        "Agent",
      ),
    );
  }
  const canRequest =
    available &&
    !busy &&
    !waiting &&
    !stale &&
    draft.markdown.length <= maxStrategyLength;
  const canSend = canRequest && !!message.trim();
  const currentComparison =
    comparison?.version === documentVersion &&
    comparison.source === draft.markdown
      ? comparison
      : undefined;
  async function send(
    translate = false,
    retry?: typeof outgoing,
    compare = retry?.compare ?? false,
  ) {
    if (
      !canRequest ||
      controller.current ||
      (!translate && !message.trim() && !retry)
    )
      return;
    if (
      compare &&
      (!paper ||
        pending.length ||
        !window.confirm(
          "Send this draft and the same evidence to three models at the same reasoning effort? This uses three paid API calls. Nothing will be published.",
        ))
    )
      return;
    const selected = compare ? "auto" : (retry?.profile ?? profile);
    const saved = checkpoint(draft);
    const number = saved.versions!.at(-1)!.number;
    setDraft(saved);
    const question = translate
      ? "Translate the entire active text into clear English. Preserve the Markdown, all numbers, meaning and qualifications. Suggest only changes needed for translation."
      : (retry?.question ?? message.trim());
    const common = {
      ...(selected === "auto" ? {} : { profile: selected }),
      mode: retry?.mode ?? (translate ? ("suggest" as const) : mode),
      question,
      base_version: draft.base,
      draft_version: number,
      markdown: draft.markdown,
      pending,
      conversation: turns
        .slice(-8)
        .map(({ question, reply }) => ({ question, reply })),
    };
    const body: StrategyQuestion | ResearchQuestion = research
      ? {
          ...common,
          ...(compare ? { compare_models: true } : {}),
          document: research.document,
          section: research.section,
          context: research.context,
          limit: research.limit,
          stream_key: research.stream_key,
          base_id: research.base_id,
        }
      : {
          ...common,
          horizon_years: draft.horizon ? Number(draft.horizon) : null,
          annual_return_pct: draft.requiredReturn || null,
          max_position_pct: draft.cap || null,
        };
    const request = new AbortController();
    controller.current = request;
    setError("");
    setOutgoing({
      question,
      mode: common.mode,
      translate,
      profile: selected,
      compare,
    });
    if (!translate && !retry) setMessage("");
    setStage(undefined);
    setFinished(0);
    setWaiting(true);
    try {
      const upstream = await fetch(
        research
          ? "/api/research/companies/" +
              research.companyId +
              "/documents/discuss"
          : "/api/research/portfolios/" + portfolio + "/strategy/discuss",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: progressMedia,
          },
          body: JSON.stringify(body),
          signal: request.signal,
        },
      );
      const response = await readAgentReply(upstream, (event) => {
        if (request.signal.aborted || event === "waiting") return;
        setStage(event);
        if (event === "finished_one") setFinished((n) => Math.min(n + 1, 3));
      });
      if (request.signal.aborted) return;
      if (response.status === 409) {
        setError(
          "A newer revision was published. Reload and review your draft.",
        );
        return;
      }
      if (response.status === 504) {
        setError(
          "The agent timed out. Your draft is unchanged. Retry or request one chapter at a time.",
        );
        return;
      }
      if (response.status === 503) {
        const failure = await response.json().catch(() => null);
        setError(
          failure?.detail === "Invalid suggestion"
            ? "The suggested changes could not be verified. Your draft is unchanged. Try a more focused request."
            : "The agent could not respond. Keep editing or try again later.",
        );
        return;
      }
      if (response.status === 422) {
        setError("Check the text and question before trying again.");
        return;
      }
      const data: unknown = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok) throw Error();
      const verified = research
        ? validResearchReply(data, research.companyId, body)
          ? data
          : null
        : validStrategyReply(data, portfolio ?? "", body)
          ? data
          : null;
      if (!verified) throw Error();
      if (currentVersion.current !== number) {
        setError("Your draft changed. Ask again using the latest version.");
        return;
      }
      if (compare) {
        if (!("comparisons" in verified) || !verified.comparisons)
          throw Error();
        setComparison({
          rows: verified.comparisons,
          version: number,
          source: saved.markdown,
          question,
        });
        showResults(true);
        setOutgoing(undefined);
        return;
      }
      const edits = verified.edits;
      setDraft((d) =>
        d && sameFields(d, saved) && d.versions?.at(-1)?.number === number
          ? {
              ...d,
              turns: [
                ...(d.turns ?? []).slice(-19),
                {
                  question: translate ? "Translate to English" : question,
                  reply: verified.reply,
                  agent: verified.agent,
                  version: number,
                },
              ],
              outdated: false,
              pending: edits.length
                ? { version: number, edits, runId: verified.agent?.run_id }
                : d.pending,
            }
          : d,
      );
      setOutgoing(undefined);
    } catch {
      if (!request.signal.aborted)
        setError("No verified reply. Your draft is unchanged. Try again.");
    } finally {
      if (controller.current === request) controller.current = null;
      if (!request.signal.aborted) setWaiting(false);
    }
  }
  const lastReply = turns.at(-1)?.reply;
  const [seenReply, setSeenReply] = useState<string>();
  const unread = collapsed && !!lastReply && seenReply !== lastReply;
  const agentStatus = waiting
    ? "Agent working"
    : error
      ? "Review agent error"
      : pending.length
        ? "Review agent suggestions"
        : currentComparison
          ? "Review model comparison"
          : unread
            ? "New agent reply"
            : "Open research agent";
  return (
    <div
      data-paper={paper ? (collapsed ? "closed" : "open") : undefined}
      style={{ "--chat-width": split + "%" } as CSSProperties}
      className="grid min-w-0 grid-cols-1 gap-y-3 lg:grid-cols-[var(--chat-width)_1rem_minmax(0,1fr)] lg:h-[max(580px,calc(100dvh-245px))]"
    >
      <nav aria-label="Document views" className="flex gap-1 lg:hidden">
        {(["Document", "Discussion", "Versions"] as const).map((tab) => (
          <Button
            type="button"
            size="sm"
            key={tab}
            variant={view === tab ? "default" : "outline"}
            className="min-h-10 flex-1 px-2"
            onClick={() => show(tab)}
          >
            {tab}
            {tab === "Discussion" && pending.length > 0
              ? " (" + pending.length + ")"
              : ""}
          </Button>
        ))}
      </nav>
      <aside
        aria-label={research ? "Document assistant" : "Strategy assistant"}
        className={
          "min-h-0 min-w-0 flex-col rounded-xl border bg-card text-sm lg:flex " +
          (view === "Document"
            ? "hidden"
            : "flex h-[max(460px,calc(100dvh-216px))] lg:h-auto")
        }
      >
        <div className="hidden gap-1 border-b p-2 lg:flex lg:flex-wrap">
          <Button
            type="button"
            size="sm"
            variant={view !== "Versions" ? "secondary" : "ghost"}
            onClick={() => show("Discussion")}
          >
            <MessagesSquare />
            Discussion
          </Button>
          <Button
            type="button"
            size="sm"
            variant={view === "Versions" ? "secondary" : "ghost"}
            onClick={() => show("Versions")}
          >
            <History />
            Versions
          </Button>
          {paper && (
            <>
              <button
                type="button"
                aria-label="Toggle agent"
                aria-expanded={!collapsed}
                title={collapsed ? "Expand agent" : "Collapse agent"}
                className="paper-toggle ml-auto"
                onClick={() => {
                  setSeenReply(lastReply);
                  collapse(!collapsed);
                }}
              >
                {collapsed ? (
                  <PanelRightOpen size={17} />
                ) : (
                  <PanelRightClose size={17} />
                )}
              </button>
              {collapsed && (
                <button
                  type="button"
                  className="paper-agent-launcher"
                  title={agentStatus}
                  aria-label={agentStatus}
                  onClick={() => {
                    collapse(false);
                    show("Discussion");
                  }}
                >
                  <Sparkles
                    aria-hidden
                    size={19}
                    className={waiting ? "motion-safe:animate-pulse" : ""}
                  />
                  {(waiting ||
                    unread ||
                    error ||
                    pending.length > 0 ||
                    currentComparison) && (
                    <span className={error ? "bg-destructive" : "bg-primary"} />
                  )}
                </button>
              )}
            </>
          )}
        </div>
        {view === "Versions" ? (
          <Versions
            versions={versions}
            restoreVersion={(v) => {
              if (!busy) replace(restore(draft, v));
            }}
          />
        ) : (
          <>
            <div
              ref={thread}
              className="relative min-h-0 flex-1 space-y-3 overflow-y-auto p-3 [overflow-wrap:anywhere]"
            >
              {!turns.length && !outgoing && !currentComparison && (
                <div className="space-y-3">
                  <Sparkles className="text-primary" size={20} />
                  <h3 className="text-base font-semibold">
                    {research ? research.section : "Strategy agent"}
                  </h3>
                  <p className="text-muted-foreground">
                    Ask a question or suggest edits. You decide which changes to
                    keep.
                  </p>
                  {available && (
                    <div className="space-y-2">
                      {(paper
                        ? [
                            "Audit the case against dated evidence. What could disprove it?",
                            "Update the paper for the latest accepted model. Explain the change and cite dated evidence.",
                            "Insert a chart from the supplied data that tests the main assumption. Explain what would change your conclusion.",
                          ]
                        : research
                          ? [
                              "What would challenge this argument?",
                              "Make this more specific using the evidence.",
                            ]
                          : [
                              "Where do my rules conflict?",
                              "Make the risk section more specific.",
                            ]
                      ).map((q, i) => (
                        <button
                          type="button"
                          key={q}
                          className="block rounded-lg border p-2.5 text-left text-sm hover:bg-muted"
                          disabled={waiting}
                          onClick={() => {
                            setMessage(q);
                            setMode(i ? "suggest" : "ask");
                          }}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {turns.map((t, i) => (
                <div
                  key={i}
                  className="space-y-2 whitespace-pre-wrap leading-6"
                >
                  <UserMessage text={t.question} />
                  <p className="text-xs font-medium text-primary">
                    Agent · D{t.version}
                  </p>
                  <AgentDetails agent={t.agent} />
                  <p>{t.reply}</p>
                  {t.decision && (
                    <span className="text-xs text-muted-foreground">
                      {t.decision}
                    </span>
                  )}
                </div>
              ))}
              {currentComparison && !pending.length && (
                <>
                  {!turns.some(
                    (t) =>
                      t.agent?.comparison &&
                      t.question === currentComparison.question,
                  ) && <UserMessage text={currentComparison.question} />}
                  <Button
                    variant="outline"
                    type="button"
                    disabled={waiting}
                    size="sm"
                    onClick={() => showResults(true)}
                  >
                    View comparison
                  </Button>
                  {viewResults && (
                    <ModelComparison
                      rows={currentComparison.rows}
                      source={currentComparison.source}
                      close={() => showResults(false)}
                      choose={(row) => {
                        if (
                          !row.edits.length ||
                          !canRequest ||
                          currentVersion.current !== currentComparison.version
                        )
                          return;
                        setDraft({
                          ...draft,
                          turns: [
                            ...turns.slice(-19),
                            {
                              question: currentComparison.question,
                              reply: row.reply,
                              version: documentVersion,
                              agent: row.agent,
                            },
                          ],
                          pending: {
                            version: documentVersion,
                            edits: row.edits,
                            runId: row.agent?.run_id,
                          },
                        });
                        showResults(false);
                      }}
                    />
                  )}
                </>
              )}
              {pending.length > 0 && (
                <div ref={suggestions} className="space-y-2 border-t pt-3">
                  <h4 className="font-semibold">
                    Suggested changes · D{documentVersion}
                  </h4>
                  {pending.map((edit, i) => (
                    <label
                      key={i}
                      className="flex items-start gap-2 rounded-lg border bg-card p-2"
                    >
                      <input
                        type="checkbox"
                        className="mt-1 size-4 shrink-0 accent-primary"
                        aria-label={"Change " + (i + 1)}
                        checked={!skip.includes(i)}
                        onChange={() =>
                          setSkip(
                            skip.includes(i)
                              ? skip.filter((j) => j !== i)
                              : [...skip, i],
                          )
                        }
                      />
                      <DocumentChanges {...edit} />
                    </label>
                  ))}
                  {(!fitsHistory(accepted) || next === null) && (
                    <p role="alert">
                      This selection exceeds the document or edit history limit.
                      Select fewer changes.
                    </p>
                  )}
                </div>
              )}
              {outgoing && (
                <UserMessage
                  text={
                    outgoing.translate
                      ? "Translate to English"
                      : outgoing.question
                  }
                />
              )}
              {waiting && (
                <AgentProgress
                  compare={outgoing?.compare}
                  deep={outgoing?.profile === "deep"}
                  stage={stage}
                  finished={finished}
                />
              )}
              {error && (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              )}
              {error && outgoing && !waiting && (
                <button
                  type="button"
                  className="inline-flex items-center gap-2 text-primary"
                  disabled={!canRequest}
                  onClick={() => void send(outgoing.translate, outgoing)}
                >
                  <RotateCcw size={14} />
                  Retry
                </button>
              )}
              {draft.outdated && (
                <p className="text-muted-foreground">
                  The draft changed. Request new suggestions for this version.
                </p>
              )}
            </div>
            {pending.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t bg-muted/30 p-2.5">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    waiting ||
                    busy ||
                    stale ||
                    !chosen.length ||
                    !fitsHistory(accepted) ||
                    next === null
                  }
                  onClick={apply}
                >
                  Apply selected ({chosen.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={waiting}
                  onClick={() => {
                    setDraft({
                      ...draft,
                      turns: decision("Dismissed"),
                      pending: undefined,
                    });
                  }}
                >
                  Dismiss
                </Button>
              </div>
            )}
            {available ? (
              <div className="space-y-2 border-t p-3">
                <div className="flex flex-wrap gap-1">
                  <AgentSelector
                    value={profile}
                    onChange={setProfile}
                    disabled={waiting}
                  />
                  {(["ask", "suggest"] as const).map((m) => (
                    <Button
                      type="button"
                      key={m}
                      size="sm"
                      disabled={waiting}
                      aria-pressed={mode === m}
                      variant={mode === m ? "secondary" : "ghost"}
                      onClick={() => setMode(m)}
                    >
                      {m === "ask" ? "Ask" : "Suggest edits"}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  {draft.markdown.trim() && (
                    <button
                      type="button"
                      className="text-xs font-medium text-primary underline-offset-2 hover:underline"
                      disabled={!canRequest}
                      onClick={() => void send(true)}
                    >
                      Translate to English
                    </button>
                  )}
                  {paper && mode === "suggest" && !pending.length && (
                    <button
                      type="button"
                      disabled={!canSend}
                      className="text-xs font-medium text-primary disabled:text-muted-foreground hover:underline"
                      onClick={() => void send(false, undefined, true)}
                    >
                      Compare models
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 rounded-xl border bg-background p-1.5 focus-within:border-primary">
                  <textarea
                    className="min-w-0 flex-1 resize-none bg-transparent p-1 text-base outline-none sm:text-sm"
                    aria-label={
                      research
                        ? "Message document agent"
                        : "Message strategy agent"
                    }
                    rows={pending.length ? 1 : 2}
                    placeholder={
                      mode === "ask"
                        ? "Ask about this draft…"
                        : "What should change?"
                    }
                    value={message}
                    maxLength={2000}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing &&
                        (e.ctrlKey ||
                          e.metaKey ||
                          window.matchMedia("(pointer:fine)").matches)
                      ) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="icon"
                    aria-label={
                      research
                        ? "Send to document agent"
                        : "Send to strategy agent"
                    }
                    className="rounded-full"
                    disabled={!canSend}
                    onClick={() => void send()}
                  >
                    <ArrowUp />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {research
                    ? "Shares this section, document context and recent chat with the agent."
                    : "Shares this draft, parameters and recent chat with the agent."}
                </p>
              </div>
            ) : (
              <p className="border-t p-3 text-muted-foreground">
                Agent unavailable. You can still edit and restore versions.
              </p>
            )}
          </>
        )}
      </aside>
      <DiscussionDivider right={paper} split={split} setSplit={setSplit} />
      <div
        data-paper-scroll={paper ? "" : undefined}
        className={
          "min-w-0 min-h-0 space-y-3 lg:block lg:overflow-y-auto " +
          (view === "Document" ? "" : "hidden")
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
          <span>
            Draft D{documentVersion} ·{" "}
            {dirty
              ? "Editing"
              : latest.author === "Agent"
                ? "Agent edits applied"
                : latest.author === "Restore"
                  ? "Restored D" + latest.restoredFrom
                  : "Saved in this tab"}
          </span>
          <button
            type="button"
            className="text-primary underline"
            onClick={() => {
              collapse(false);
              show(pending.length ? "Discussion" : "Versions");
            }}
          >
            {pending.length ? "Review suggestions" : "View changes"}
          </button>
        </div>
        <div key={epoch}>{children}</div>
      </div>
    </div>
  );
}

function UserMessage({ text }: { text: string }) {
  return (
    <div
      className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-br-sm border border-primary/15 bg-primary/10 px-4 py-2.5 leading-6 [overflow-wrap:anywhere]"
      aria-label="You"
    >
      {text}
    </div>
  );
}
