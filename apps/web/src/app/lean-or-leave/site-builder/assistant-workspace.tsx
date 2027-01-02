import { tapeQuestion } from "./tape-supply";
import {
  resolveRequest,
  ambiguousChange,
  type FollowUp,
} from "./assistant-resolution";
import {
  directLookup,
  draftAnswer,
  savedAnswer,
  type SavedPlant,
} from "./assistant-lookup";
import { explicitRequest, recoverExplicit } from "./assistant-explicit";
import { AssistantUnavailable } from "./assistant-review";
import type { Finding } from "./intake-summary";
import { setupGaps } from "./assistant-gaps";
import { conversationStarters } from "./assistant-starters";
import {
  bindRackSelection,
  shareStorageFocus,
  shareMaterialFit,
} from "./assistant-storage";
import { selectionLabel, type RackSelection } from "./rack-selection";
import { matchExisting } from "./assistant-master-data";
import { layoutTargets, sketchChanges } from "./assistant-floor-plan";
import {
  diagnosticQuestion,
  analysisReply,
  type Diagnosis,
} from "./diagnostic-report";
import { materialWaitQuestion } from "./assistant-material-wait";
import { SimulationContext } from "./simulation-context";
import type { SimulationRequest } from "./assistant-types";
import { useBacklog } from "./use-backlog";
import type { BacklogEntry } from "./assistant-backlog";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ProposalEditorContext,
  editorOptions,
  editorValues,
  type InputPatch,
} from "./assistant-edit";
import { editProposal } from "./assistant-input";
import {
  applyControl,
  previewControl,
  useEditorControl,
} from "./assistant-control";
import { AssistantDrawer } from "./assistant-drawer";
import { assistantTargets, type ModelTarget } from "./assistant-model";
import { processId, type ProcessFocus } from "./assistant-process";
import type { WeekPlan } from "./week-model";
import { weeklyLinkIssues } from "./process-coverage";
import {
  AssistantLocation,
  AssistantProcessLocation,
  PreviewContext,
} from "./assistant-preview";
import {
  acceptChanges,
  chat,
  historyFor,
  reviseProposals,
  remainingProposals,
  reviewProposals,
  sharedTargets,
  type Message,
  type Proposal,
} from "./assistant-review";
import type { AssistantProps } from "./assistant-types";
import { isMachine, type Site, type Asset } from "./model";

type Props = {
  enabled: boolean;
  saved?: SavedPlant;
  findings: Finding[];
  onFinding: (finding: Finding) => void;
  backlog?: BacklogEntry[];
  onExperiment: () => void;
  onBacklog: (items: BacklogEntry[]) => void;
  onProcess: (modelId: string, productId?: string, blockId?: string) => void;
  preview?: boolean;
  children: ReactNode;
  site: Site;
  plan?: WeekPlan;
  section: string;
  context: string;
  assetId?: string;
  rackSelection?: RackSelection;
  canUndo: boolean;
  onUndo: () => void;
  onNavigate: (target: ModelTarget, previewAsset?: Asset) => void;
  onCommit: (next: Site) => void;
  onMap?: AssistantProps["onMap"];
};

export function AssistantWorkspace({
  enabled,
  saved,
  findings,
  onFinding,
  backlog,
  onBacklog,
  onExperiment,
  onProcess,
  preview,
  children,
  site,
  plan,
  section,
  context: area,
  assetId,
  rackSelection,
  canUndo,
  onUndo,
  onNavigate,
  onCommit,
  onMap,
}: Props) {
  const [location, report] = useState("");
  const [processFocus, pointTo] = useState<ProcessFocus>();

  const [analysis, register] = useState<Diagnosis>();
  // Plan can show a filtered delivery and a full-week result side by side.
  // Never pick one on the user's behalf. Layout cleanup drops inactive views.
  const waits = useRef(new Map<symbol, string>());
  const tapes = useRef(new Map<symbol, string>());
  const registerTape = useCallback((answer: string) => {
    const key = Symbol();
    const current = tapes.current;
    current.set(key, answer);
    return () => {
      current.delete(key);
    };
  }, []);
  const registerWait = useCallback((answer: string) => {
    const key = Symbol();
    const current = waits.current;
    current.set(key, answer);
    return () => {
      current.delete(key);
    };
  }, []);
  const [messages, record] = useState<Message[]>([]);
  const [sending, send] = useState<Message>();
  const [questions, ask] = useState<string[]>([]);
  const [clarification, remember] = useState<FollowUp>();
  const [pending, stage] = useState<Proposal[]>([]);
  const [selected, select] = useState<string>();
  const [active, locate] = useState<{ id: string }>();
  const [reveal, show] = useState<{ id: string }>();
  const [revision, revising] = useState(false);
  const [experiment, propose] = useState<SimulationRequest>();
  const [review, amend] = useState<SimulationRequest>();
  const [discussing, discuss] = useState<string>();
  const [follow, setFollow] = useState(true);
  const [error, warn] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const shown = pending.find((p) => p.source.id === active?.id);
  const staging =
    section === "Equipment" &&
    shown?.source.assetId === assetId &&
    shown?.source.create &&
    shown.source.field === "equipment";
  const adding =
    section === "Equipment" &&
    (location === "Add equipment" || location.startsWith("Recipe library"));
  // Match MachinesEditor when undo or a declined proposal removed the
  // selection and the editor has fallen back to its first machine.
  const fallback =
    section === "Equipment" &&
    !adding &&
    !staging &&
    !site.assets.some((a) => a.id === assetId)
      ? site.assets.find(isMachine)
      : undefined;
  const activeId = adding ? undefined : (fallback?.id ?? assetId);
  const context = staging
    ? shown.review.label + " (proposed)"
    : [
        adding ? section : area,
        fallback?.name,
        location,
        rackSelection && selectionLabel(rackSelection),
      ]
        .filter(Boolean)
        .join(" / ")
        .slice(0, 240);
  const control = useEditorControl(enabled, site, plan, context, !!preview);
  const fieldTarget = control.active?.target;
  const view = useRef({ site, context, follow, saved });
  useLayoutEffect(() => {
    view.current = { site, context, follow, saved };
  }, [site, context, follow, saved]);
  useEffect(() => () => request.current?.abort(), []);
  // Only the open canvas and already staged graphs enter the shared context.
  // The disconnected sample starts on the map with the first saved route.
  const processKeys = JSON.stringify([
    ...new Set(
      [
        processFocus?.modelId ??
          (preview ? site.workflows?.[0]?.id : undefined),
        ...pending.map((p) => p.source.modelId),
      ].flatMap((id) => (id ? [processId(id)] : [])),
    ),
  ]);
  const focused = useMemo(
    () =>
      review?.targetId
        ? site.workflows?.find((w) => processId(w.id) === review.targetId)
        : undefined,
    [review, site],
  );
  const plantTargets = useMemo(
    () =>
      enabled
        ? assistantTargets(
            site,
            new Set<string>([
              ...JSON.parse(processKeys),
              ...(review?.targetId ? [review.targetId] : []),
            ]),
          )
        : [],
    [enabled, site, processKeys, review],
  );
  const catalogue = useMemo(
    () => (fieldTarget ? [fieldTarget, ...plantTargets] : plantTargets),
    [fieldTarget, plantTargets],
  );
  const reviewBoard = useBacklog({
    enabled,
    site,
    preview,
    busy: !!sending,
    items: backlog,
    save: onBacklog,
    catalogue,
    focus: processFocus?.modelId,
    visit: (target) => {
      locate(undefined);
      onNavigate(target);
    },
    visitProcess: (...args) => {
      locate(undefined);
      onProcess(...args);
    },
  });
  const changes = useMemo(
    () => reviewProposals(catalogue, pending),
    [catalogue, pending],
  );
  const targets = useMemo(() => {
    const shared = sharedTargets(
      catalogue,
      pending,
      activeId,
      focused ? { modelId: focused.id } : processFocus,
      section === "People" ? location : undefined,
    );
    if (fieldTarget) return shared.filter((t) => t.id === fieldTarget.id);
    if (section === "Materials") return shareMaterialFit(site, shared);
    return shareStorageFocus(
      site,
      shared,
      section === "Plant map" ? activeId : undefined,
      rackSelection,
    );
  }, [
    catalogue,
    fieldTarget,
    pending,
    activeId,
    processFocus,
    focused,
    location,
    site,
    section,
    rackSelection,
  ]);
  const starters = useMemo(
    () =>
      enabled
        ? conversationStarters(
            site,
            targets,
            activeId,
            preview,
            section,
            location,
            rackSelection,
          )
        : [],
    [
      enabled,
      site,
      targets,
      activeId,
      preview,
      section,
      location,
      rackSelection,
    ],
  );
  const localEnabled =
    !fieldTarget && !review && !discussing && !pending.length;
  const queryEnabled = !!saved && !preview && localEnabled;
  const roomId = section === "Plant map" ? activeId : undefined;
  function localRequest(text: string) {
    return resolveRequest(
      site,
      plantTargets,
      text,
      roomId,
      clarification,
      processFocus,
    );
  }
  function targetsFor(text: string, image?: string, floorPlan?: boolean) {
    if (!image && (materialWaitQuestion(text) || tapeQuestion(text))) return [];
    if (floorPlan) return layoutTargets(targets);
    if (image || fieldTarget || review || !text.trim()) return targets;
    if (queryEnabled && directLookup(text)) return [];
    if (localEnabled && (draftAnswer(site, text) || localRequest(text)))
      return [];
    if (preview) return targets;
    const prior = questions.length
      ? messages.findLast((m) => m.role === "user")
      : undefined;
    const priorMessage = prior?.shared && !prior.local ? prior.text : undefined;
    const starter = starters.find((s) => s.message === text.trim());
    const keys = starter?.contextIds;
    if (keys?.length && !pending.length) {
      const ids = new Set(keys);
      for (const row of catalogue)
        if (keys.includes(row.id)) row.links?.forEach((id) => ids.add(id));
      return sharedTargets(
        catalogue.filter((t) => ids.has(t.id)),
        [],
      );
    }
    const shared = sharedTargets(
      catalogue,
      pending,
      activeId,
      processFocus,
      section === "People" ? location : undefined,
      section === "Processes" &&
        /^(Receiving|Preheating|Creeling|Supply|Rework)$/.test(location)
        ? location + " " + text
        : text,
      section,
      priorMessage,
    );
    return section === "Materials"
      ? shareMaterialFit(site, shared)
      : shareStorageFocus(
          site,
          shared,
          section === "Plant map" ? activeId : undefined,
          rackSelection,
        );
  }
  const gaps = useMemo(
    () => (enabled ? setupGaps(site, findings, section, activeId) : []),
    [enabled, site, findings, section, activeId],
  );
  const marks = useMemo(
    () =>
      pending.map(({ source, previewAsset }, i) => ({
        target: source,
        review: changes[i],
        previewAsset,
      })),
    [changes, pending],
  );
  const current = changes.find((c) => c.id === selected)?.id ?? changes[0]?.id;

  const options = useMemo(
    () =>
      pending.length ? editorOptions(site, catalogue, pending, changes) : [],
    [site, catalogue, pending, changes],
  );
  function focusForm(id: string) {
    select(id);
    locate((prev) => (prev?.id === id ? prev : { id }));
    if (discussing && discussing !== id) discuss(undefined);
  }
  function reviseField(id: string, patch?: InputPatch) {
    if (request.current) return;
    warn(undefined);
    focusForm(id);
    stage((previous) => editProposal(site, catalogue, previous, id, patch));
  }
  function navigate(id: string, proposals = pending) {
    select(id);
    const target = catalogue.find((t) => t.id === id);
    if (target) {
      locate({ id });
      if (target.field === "control") {
        control.active?.node.scrollIntoView({
          block: "center",
          inline: "nearest",
        });
        return;
      }
      const proposal = proposals.find((p) => p.source.id === id);
      const draft = proposal?.process;
      const operation = draft?.operations[0];
      // The proposal replaces the canvas. Restore an explicitly selected
      // block after accepting or declining its single-step edit.
      if (
        target.field === "process" &&
        processFocus?.blockId &&
        target.modelId === processFocus.modelId &&
        draft?.operations.length === 1 &&
        operation?.op === "block" &&
        draft.blocks.get(operation.ref) === processFocus.blockId
      ) {
        onProcess(processFocus.modelId, target.productId, processFocus.blockId);
        return;
      }
      onNavigate(target, proposal?.previewAsset);
    }
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    send(undefined);
  }
  function explain(
    text = "Analyze the selected experiment and suggest the next test.",
  ) {
    if (!analysis) return false;
    return explainLocally(text, analysisReply(analysis, text));
  }
  function explainLocally(text: string, answer: string) {
    if (request.current) return false;
    const turn: Message[] = [
      { role: "user", text, shared: false, local: true },
      {
        role: "assistant",
        text: answer,
        shared: false,
        local: true,
      },
    ];
    record((prev) => [...prev, ...turn].slice(-100));
    warn(undefined);
    remember(undefined);
    ask([]);
    show({ id: "experiment" });
    return true;
  }
  async function submit(
    text: string,
    image: string | undefined,
    include: boolean,
    floorPlan = false,
  ) {
    if (request.current || (!text.trim() && !image)) return false;
    if (control.action) {
      warn("Accept or decline the selected editor action first.");
      return false;
    }
    if (!image && tapeQuestion(text)) {
      if (!localEnabled) {
        warn(
          "Finish the current review or detach the selected field before asking about tape supply.",
        );
        return false;
      }
      const answers = [...new Set(tapes.current.values())];
      return explainLocally(
        text,
        answers.length > 1
          ? "Several results are open. Choose Explain supply for the tape operation you want to inspect."
          : (answers[0] ??
              "Open Tape supply in Results or Replay to check both films and the fibre delivery."),
      );
    }
    if (!image && materialWaitQuestion(text)) {
      if (!localEnabled) {
        warn(
          "Finish the current review or detach the selected field before asking about material waits.",
        );
        return false;
      }
      const answers = [...new Set(waits.current.values())];
      return explainLocally(
        text,
        answers.length > 1
          ? "Several results are open. Choose Ask assistant on the material wait you want to inspect."
          : (answers[0] ??
              "Open a completed simulation in Results to inspect material waits. No current result is available."),
      );
    }
    if (
      analysis &&
      !image &&
      !review &&
      !discussing &&
      diagnosticQuestion(text)
    )
      return explain(text);
    if (fieldTarget && (!include || image || review)) {
      warn(
        "Include plant context and send a separate text request for the selected field, or detach it.",
      );
      return false;
    }
    if (floorPlan && (!image || !include || discussing || review)) {
      warn(
        "Include plant context and finish any discussion before mapping the sketch.",
      );
      return false;
    }
    const invalid = changes.find((c) => c.inputError);
    if (include && invalid) {
      warn("Check " + invalid.label + " before sharing the pending values.");
      return false;
    }
    if (
      review &&
      (!include ||
        (review.targetId && !targets.some((t) => t.id === review.targetId)))
    ) {
      warn(
        "Include the process in plant context or leave the experiment discussion.",
      );
      return false;
    }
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
    remember(undefined);
    function localReply(text: string, question?: string) {
      const pair: Message[] = [
        { ...message, local: true },
        { role: "assistant", text, shared: true, local: true },
      ];
      record((prev) => [...prev, ...pair].slice(-100));
      ask(question ? [question] : []);
      return true;
    }
    try {
      const canPrepare = include && !image && localEnabled;
      if (canPrepare) {
        const direct = control.command(text);
        if (direct) {
          stage([direct]);
          select(direct.change.id);
          show({ id: direct.change.id });
          ask([]);
          record((prev) => [...prev, { ...message, local: true }].slice(-100));
          return true;
        }
      }
      const read = include && queryEnabled && !image && saved;
      async function displayLookup(
        filter: NonNullable<Awaited<ReturnType<typeof chat>>["lookup"]>,
      ) {
        if (!read) throw Error("Include plant context to query saved data.");
        const answer = await savedAnswer(
          read,
          filter,
          message.text,
          controller.signal,
        );
        if (controller.signal.aborted) return false;
        const latest = view.current.saved;
        if (
          !latest ||
          latest.dirty ||
          latest.id !== read.id ||
          latest.revision !== read.revision ||
          view.current.site !== site
        )
          throw Error(
            "The plant changed during this lookup. Ask again for the current revision.",
          );
        return localReply(answer);
      }
      const quick = read && directLookup(message.text);
      if (quick) return await displayLookup(quick);
      const draft = canPrepare && draftAnswer(site, message.text);
      if (draft) return localReply(draft);
      const local = canPrepare ? localRequest(message.text) : undefined;
      if (local?.kind === "ask") {
        remember(local.followUp);
        return localReply(local.question, local.question);
      }
      if (local?.kind === "open") {
        if (document.querySelector(".sb dialog[open], .sb .sbma-form")) {
          throw Error("Finish the open editor before changing views.");
        }
        locate(undefined);
        if (local.finding) onFinding(local.finding);
        else onNavigate(local.target);
        return localReply("Opened " + local.target.label + ".");
      }
      const turn = {
        message: text.trim(),
        image,
        history: historyFor(messages, include),
        context: include ? context : section,
        targets:
          include && !local ? targetsFor(text.trim(), image, floorPlan) : [],
        ...(read && !read.dirty && { allowLookup: true }),
        focus: discussing,
        simulation: include ? review : undefined,
      };
      let fallback = !!local;
      let answer = local
        ? local.proposal
        : preview
          ? (await import("./assistant-local")).previewReply(turn)
          : await chat(turn, controller.signal).catch((e: unknown) => {
              if (
                controller.signal.aborted ||
                !(e instanceof AssistantUnavailable) ||
                !canPrepare
              )
                throw e;
              const candidate = explicitRequest(turn.message, turn.targets);
              if (!candidate) throw e;
              fallback = true;
              return {
                ...candidate,
                reply:
                  (e.accessDenied
                    ? "Model access denied. "
                    : "Model response unavailable. ") +
                  "Prepared locally for review. " +
                  candidate.reply,
              };
            });
      if ("lookup" in answer && answer.lookup)
        return await displayLookup(answer.lookup);
      if (controller.signal.aborted) return false;
      if (!preview && !fallback && canPrepare && !questions.length) {
        const candidate = recoverExplicit(turn.message, turn.targets, answer);
        if (candidate) {
          answer = candidate;
          fallback = true;
        }
      }
      if (floorPlan && (answer.backlog?.length || answer.simulation))
        throw Error(
          "Request a layout separately from backlog items and experiments.",
        );
      const requested = bindRackSelection(
        matchExisting(
          site,
          turn.targets,
          image ? sketchChanges(answer.changes, floorPlan) : answer.changes,
        ),
        activeId,
        rackSelection,
        pending.find((p) => p.source.id === discussing)?.change,
      );
      const ambiguity = ambiguousChange(
        plantTargets,
        requested,
        roomId,
        !local,
      );
      if (ambiguity) return localReply(ambiguity, ambiguity);
      const isolated =
        !!fieldTarget || pending.some((p) => p.source.field === "control");
      if (
        isolated &&
        (answer.simulation ||
          answer.backlog?.length ||
          requested.some((c) => c.id !== fieldTarget?.id))
      )
        throw Error(
          "Finish the selected field separately or detach it to edit the rest of the plant.",
        );
      const next =
        isolated && requested.length
          ? previewControl(control.active, requested)
          : reviseProposals(site, catalogue, pending, requested);
      const incoming = next.filter((p) =>
        requested.some((c) => c.id === p.change.id),
      );
      stage(next);
      if (answer.simulation) {
        revising(!!review);
        propose(answer.simulation);
        amend(undefined);
        discuss(undefined);
        if (
          view.current.follow &&
          view.current.site === site &&
          view.current.context === context &&
          !document.querySelector(".sb dialog[open], .sb .sbma-form") &&
          !document.activeElement?.closest(
            ".sb-workspace input, .sb-workspace textarea, .sb-workspace select, .sb-workspace [contenteditable=true]",
          )
        )
          onExperiment();
      }
      const findings = answer.backlog?.length
        ? reviewBoard.fromChat(answer.backlog, turn.targets)
        : undefined;
      const reply =
        answer.reply +
        (findings ? "\n\nBacklog · " + findings : "") +
        (answer.changes.length > incoming.length
          ? "\n\nValues already in the current plant have been left unchanged."
          : "");
      // Include open questions in subsequent turns, including when the
      // operator replies with just a number or a corrected unit.
      record(
        [
          ...messages,
          local ? { ...message, local: true } : message,
          {
            role: "assistant" as const,
            text: reply,
            shared: include,
            local: fallback,
            questions: answer.questions,
          },
        ].slice(-100),
      );
      ask(answer.questions);
      if (incoming.length) {
        // A sketch belongs on the map even if the first edit describes a machine.
        const mapFocus = floorPlan
          ? (incoming.find((p) => p.previewAsset?.kind === "hall") ??
            incoming.find((p) => p.source.field === "location"))
          : undefined;
        const id = (mapFocus ?? incoming[0]).change.id;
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
          navigate(id, next);
      }
      if (answer.changes.length) {
        discuss(undefined);
        amend(undefined);
      }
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
    if (batch.some((p) => p.source.field === "control")) {
      try {
        if (accept) applyControl(control.active, batch[0]);
        control.clear();
        stage([]);
        select(undefined);
        locate(undefined);
        discuss(undefined);
      } catch (e) {
        warn(e instanceof Error ? e.message : "Check the selected field.");
      }
      return;
    }
    let accepted: Site | undefined;
    if (accept) {
      try {
        accepted = acceptChanges(site, batch);
        if (
          plan &&
          batch.some(
            (p) =>
              p.process ||
              p.source.field === "workflow" ||
              p.review.kind === "remove",
          )
        ) {
          const existing = new Set(weeklyLinkIssues(site, plan));
          const issue = weeklyLinkIssues(accepted, plan).find(
            (i) => !existing.has(i),
          );
          if (issue) throw Error("Check the linked production plan. " + issue);
        }
      } catch (e) {
        warn(
          e instanceof Error ? e.message : "Review the current plant settings.",
        );
        return;
      }
    }
    const rest = remainingProposals(pending, batch, accepted, site);
    if (accepted) {
      reviewBoard.afterCommit(
        accepted,
        batch.filter((p) => p.process).map((p) => p.source.id),
      );
      onCommit(accepted);
    }
    stage(rest);
    if (!id || id === discussing) discuss(undefined);
    if (!id || id === current) {
      const next =
        rest[Math.min(rest.length - 1, pending.indexOf(batch[0]))]?.change.id;
      if (next && follow) navigate(next, rest);
      else {
        select(next);
        locate(undefined);
      }
    }
  }

  if (!enabled) return children;
  return (
    <>
      <ProposalEditorContext.Provider
        value={(id) => {
          const index = pending.findIndex((p) => p.source.id === id);
          const p = pending[index];
          if (!p) return;
          const review = changes[index];
          return {
            target: p.source,
            physicalEdit:
              "fields" in p.change &&
              p.change.fields.some((f) =>
                [
                  "parent",
                  "heightM",
                  "bays",
                  "levels",
                  "slotsPerLevel",
                  "width",
                  "height",
                  "name",
                ].includes(f.key),
              ),
            review,
            asset: p.previewAsset,
            rotation: p.previewRotation,
            breaks: p.previewBreaks,
            // Isolate the graph comparison from other pending or declined suggestions.
            process: p.process && { ...p.process, site },
            material: p.previewMaterial,
            person: p.previewPerson,
            values: editorValues(site, p, options),
            options,
            changed: !!p.draft,
            disabled: !!sending || !!review.conflict,
            error: review.inputError,
            active,
            select: () => focusForm(id),
            reveal: () => {
              select(id);
              show({ id });
            },
            edit: (fields) => reviseField(id, fields),
            reset: () => reviseField(id),
          };
        }}
      >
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
            <AssistantProcessLocation.Provider value={pointTo}>
              <SimulationContext.Provider
                value={{
                  register,
                  registerWait,
                  registerTape,
                  explainWait: localEnabled ? explainLocally : undefined,
                  explain: () => {
                    if (explain()) {
                      amend(undefined);
                      discuss(undefined);
                    }
                  },
                  preview: !!preview,
                  busy: !!sending,
                  pending: pending.length,
                  proposal: experiment,
                  revision,
                  clear: () => {
                    propose(undefined);
                    amend(undefined);
                  },
                  add: reviewBoard.addFindings,
                  showBacklog: () => show({ id: "backlog" }),
                  discuss: (draft) => {
                    amend(draft);
                    discuss(undefined);
                    warn(undefined);
                    show({ id: "experiment" });
                  },
                }}
              >
                {children}
              </SimulationContext.Provider>
            </AssistantProcessLocation.Provider>
          </AssistantLocation.Provider>
        </PreviewContext.Provider>
      </ProposalEditorContext.Provider>
      <AssistantDrawer
        field={
          control.label && !pending.length && !review
            ? {
                label: control.label,
                attached: !!fieldTarget,
                attach: control.attach,
                clear: control.clear,
              }
            : undefined
        }
        board={reviewBoard.board}
        emptyMap={!site.assets.length}
        starters={starters}
        section={section}
        gaps={gaps}
        onFinding={(item) => {
          locate(undefined);
          onFinding(item);
        }}
        experiment={experiment}
        onExperiment={onExperiment}
        discussingExperiment={review}
        preview={preview}
        context={context}
        targets={targets}
        targetsFor={targetsFor}
        savedQueries={!!saved}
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
          amend(undefined);
          select(id);
          discuss(id);
          warn(undefined);
        }}
        onSend={submit}
        onCancel={cancel}
        onClear={() => {
          if (!pending.length && !request.current) {
            control.clear();
            record([]);
            remember(undefined);
            amend(undefined);
            ask([]);
            warn(undefined);
            discuss(undefined);
          }
        }}
        reveal={reveal}
        onMap={onMap}
      />
      {control.dialog}
    </>
  );
}
