import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AssistantDrawer } from "./assistant-drawer";
import { assistantTargets, type ModelTarget } from "./assistant-model";
import { AssistantLocation, PreviewContext } from "./assistant-preview";
import {
  acceptChanges,
  chat,
  historyFor,
  mergeProposals,
  previewChanges,
  reviewProposals,
  sharedTargets,
  type Message,
  type Proposal,
} from "./assistant-review";
import type { AssistantProps } from "./assistant-types";
import type { Site } from "./model";

type Props = {
  enabled: boolean;
  children: ReactNode;
  site: Site;
  section: string;
  context: string;
  assetId?: string;
  canUndo: boolean;
  onUndo: () => void;
  onNavigate: (target: ModelTarget) => void;
  onCommit: (next: Site) => void;
  onMap?: AssistantProps["onMap"];
};

export function AssistantWorkspace({
  enabled,
  children,
  site,
  section,
  context: area,
  assetId,
  canUndo,
  onUndo,
  onNavigate,
  onCommit,
  onMap,
}: Props) {
  const [location, report] = useState("");
  const context = [area, location].filter(Boolean).join(" / ").slice(0, 240);
  const [messages, record] = useState<Message[]>([]);
  const [sending, send] = useState<Message>();
  const [questions, ask] = useState<string[]>([]);
  const [pending, stage] = useState<Proposal[]>([]);
  const [selected, select] = useState<string>();
  const [active, locate] = useState<{ id: string }>();
  const [reveal, show] = useState<{ id: string }>();
  const [discussing, discuss] = useState<string>();
  const [follow, setFollow] = useState(true);
  const [error, warn] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const view = useRef({ site, context, follow });
  useLayoutEffect(() => {
    view.current = { site, context, follow };
  }, [site, context, follow]);
  useEffect(() => () => request.current?.abort(), []);
  const catalogue = useMemo(
    () => (enabled ? assistantTargets(site) : []),
    [enabled, site],
  );
  const changes = useMemo(
    () => reviewProposals(catalogue, pending),
    [catalogue, pending],
  );
  const targets = useMemo(
    () => sharedTargets(catalogue, pending, assetId),
    [catalogue, pending, assetId],
  );
  const marks = useMemo(
    () =>
      pending.map(({ source }, i) => ({ target: source, review: changes[i] })),
    [changes, pending],
  );
  const current = changes.find((c) => c.id === selected)?.id ?? changes[0]?.id;

  function navigate(id: string) {
    select(id);
    const target = catalogue.find((t) => t.id === id);
    if (target) {
      locate({ id });
      onNavigate(target);
    }
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    send(undefined);
  }
  async function submit(
    text: string,
    image: string | undefined,
    include: boolean,
  ) {
    if (request.current || (!text.trim() && !image)) return false;
    if (discussing && (!include || !targets.some((t) => t.id === discussing))) {
      warn(
        "Include the current plant context or leave the discussion to continue.",
      );
      return false;
    }
    const controller = new AbortController();
    request.current = controller;
    warn(undefined);
    const message: Message = {
      role: "user",
      text: text.trim() || "Image attached",
      hasImage: !!image,
      shared: include,
    };
    send(message);
    try {
      const answer = await chat(
        {
          message: text.trim(),
          image,
          history: historyFor(messages, include),
          context: include ? context : section,
          targets: include ? targets : [],
          focus: discussing,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return false;
      const incoming = previewChanges(site, catalogue, answer.changes);
      const next = mergeProposals(pending, answer.changes, incoming);
      stage(next);
      const reply =
        answer.reply +
        (answer.changes.length > incoming.length
          ? "\n\nValues already in the current plant have been left unchanged."
          : "");
      // Include open questions in subsequent turns, including when the
      // operator replies with just a number or a corrected unit.
      record(
        [
          ...messages,
          message,
          {
            role: "assistant" as const,
            text: reply,
            shared: include,
            questions: answer.questions,
          },
        ].slice(-100),
      );
      ask(answer.questions);
      if (incoming.length) {
        const id = incoming[0].change.id;
        select(id);
        const latest = view.current;
        if (
          latest.follow &&
          latest.site === site &&
          latest.context === context &&
          !document.querySelector(".sb dialog[open], .sb .sbma-form") &&
          !document.activeElement?.closest(
            ".sb-workspace input, .sb-workspace textarea, .sb-workspace select, .sb-workspace [contenteditable=true]",
          )
        )
          navigate(id);
      }
      if (answer.changes.length) discuss(undefined);
      return true;
    } catch (e) {
      if (!controller.signal.aborted)
        warn(
          e instanceof Error
            ? e.message
            : "The response could not be reviewed.",
        );
      return false;
    } finally {
      if (request.current === controller) {
        request.current = null;
        send(undefined);
      }
    }
  }

  function decide(accept: boolean, id?: string) {
    if (request.current) return;
    const batch = pending.filter((p) => !id || p.change.id === id);
    if (!batch.length) return;
    warn(undefined);
    if (accept) {
      try {
        onCommit(acceptChanges(site, batch));
      } catch (e) {
        warn(
          e instanceof Error ? e.message : "Review the current plant settings.",
        );
        return;
      }
    }
    const rest = pending.filter((p) => !batch.includes(p));
    stage(rest);
    if (!id || id === discussing) discuss(undefined);
    if (!id || id === current) {
      const next =
        rest[Math.min(rest.length - 1, pending.indexOf(batch[0]))]?.change.id;
      if (next && follow) navigate(next);
      else {
        select(next);
        locate(undefined);
      }
    }
  }

  if (!enabled) return children;
  return (
    <>
      <PreviewContext.Provider
        value={{
          marks,
          active,
          reveal: (id) => {
            select(id);
            show({ id });
          },
        }}
      >
        <AssistantLocation.Provider value={report}>
          {children}
        </AssistantLocation.Provider>
      </PreviewContext.Provider>
      <AssistantDrawer
        context={context}
        targets={targets}
        messages={sending ? [...messages, sending] : messages}
        questions={questions}
        changes={changes}
        selected={current}
        discussing={discussing}
        follow={follow}
        busy={!!sending}
        error={error}
        canUndo={canUndo}
        onUndo={() => {
          if (!request.current && canUndo) {
            warn(undefined);
            onUndo();
          }
        }}
        onFollow={setFollow}
        onSelect={navigate}
        onAccept={(id) => decide(true, id)}
        onDecline={(id) => decide(false, id)}
        onDiscuss={(id) => {
          select(id);
          discuss(id);
          warn(undefined);
        }}
        onSend={submit}
        onCancel={cancel}
        onClear={() => {
          if (!pending.length && !request.current) {
            record([]);
            ask([]);
            warn(undefined);
            discuss(undefined);
          }
        }}
        reveal={reveal}
        onMap={onMap}
      />
    </>
  );
}
