import { previewCheckPrompt } from "./assistant-process-examples";
import { useMemo, useState } from "react";
import type { Site } from "./model";
import type { ModelTarget } from "./assistant-model";
import { processId, processModels, processChoices } from "./assistant-process";
import {
  addEntries,
  assistantEntries,
  backlogCsv,
  backlogRows,
  checkSummary,
  editEntry,
  processFindings,
  type BacklogBoard,
  type BacklogEntry,
} from "./assistant-backlog";
import type { ChatTarget } from "./assistant-types";
import type { components } from "@portfolio/contracts";
const empty: BacklogEntry[] = [];
type Props = {
  enabled: boolean;
  preview?: boolean;
  busy: boolean;
  site: Site;
  focus?: string;
  items?: BacklogEntry[];
  save: (items: BacklogEntry[]) => void;
  catalogue: ModelTarget[];
  visit: (target: ModelTarget) => void;
  visitProcess: (modelId: string, productId?: string, blockId?: string) => void;
};
export function useBacklog({
  enabled,
  preview,
  busy,
  site,
  focus,
  items = empty,
  save,
  catalogue,
  visit,
  visitProcess,
}: Props) {
  const [chosen, select] = useState<{ focus?: string; id: string }>();
  const [note, announce] = useState<{
    text: string;
    workflows: Site["workflows"];
    id?: string;
  }>();
  const processes = useMemo(() => {
    if (!enabled) return [];
    return processChoices(site)
      .map((p) => ({ ...p, id: processId(p.id) }))
      .filter((p) => p.id.length <= 180);
  }, [enabled, site]);
  const selected =
    processes.find(
      (p) => p.id === (chosen?.focus === focus ? chosen?.id : undefined),
    ) ??
    processes.find((p) => focus && p.id === processId(focus)) ??
    processes[0];
  const rows = useMemo(() => {
    const available = new Map([
      ...catalogue
        .filter((t) => !t.create && t.kind !== "process")
        .map((t) => [t.id, t.label] as const),
      ...processes.map((p) => [p.id, p.name] as const),
    ]);
    const checked = new Map<string, BacklogEntry[]>();
    const tracked = new Set(items.filter((r) => r.rule).map((r) => r.targetId));
    for (const p of processes)
      if (tracked.has(p.id)) {
        checked.set(p.id, processFindings(site, p.load()));
      }
    return backlogRows(items, checked, available);
  }, [site, items, catalogue, processes]);

  function add(incoming: BacklogEntry[], current = site, id?: string) {
    const result = addEntries(items, incoming);
    if (result.items !== items) save(result.items);
    const text =
      checkSummary(incoming, result.added, result.skipped) +
      (result.linked ? " · " + result.linked + " matched" : "");
    announce({ text, workflows: current.workflows, id });
    return text;
  }
  function check() {
    if (!selected || busy) return;
    return add(processFindings(site, selected.load()), site, selected.id);
  }
  function locate(id: string) {
    const row = rows.find((r) => r.id === id);
    if (!row?.canLocate) return;
    const model = processes.find((p) => p.id === row.targetId)?.load();
    if (model) {
      const block = model.graph.blocks.find((b) => b.id === row.blockId);
      visitProcess(model.id, model.productId, block?.id);
    } else {
      const target = catalogue.find((t) => t.id === row.targetId);
      if (target) visit(target);
    }
  }
  const board: BacklogBoard = {
    busy,
    preview: !!preview,
    processes,
    selected: selected?.id ?? "",
    rows,
    notice:
      note &&
      note.workflows === site.workflows &&
      (!note.id || note.id === selected?.id)
        ? note.text
        : undefined,
    select: (id) => {
      select({ id, focus });
      announce(undefined);
    },
    check,
    locate,
    prompt: (id) => {
      const row = rows.find((r) => r.id === id);
      if (!preview || !row || row.live !== "current") return;
      const model = processes.find((p) => p.id === row.targetId)?.load();
      if (model) return previewCheckPrompt(model.graph, row.rule);
    },
    save: (fields, id) => {
      if (busy) return "Wait for the current response.";
      try {
        save(editEntry(items, fields, selected, id));
        announce(undefined);
      } catch (e) {
        return e instanceof Error ? e.message : "Check the fields.";
      }
    },
    status: (id, status) => {
      if (busy) return;
      save(items.map((r) => (r.id === id ? { ...r, status } : r)));
      announce(undefined);
    },
    remove: (id) => {
      if (!busy)
        save(items.filter((r) => r.id !== id || r.status !== "dismissed"));
      announce(undefined);
    },
    download: () => {
      const a = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([backlogCsv(rows)], { type: "text/csv;charset=utf-8" }),
      );
      a.href = url;
      a.download = "Factory-Twin-Backlog.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
  return {
    board,
    addFindings: (items: BacklogEntry[]) => add(items),
    fromChat: (
      suggestions: components["schemas"]["TwinBacklogItem"][],
      targets: ChatTarget[],
    ) => add(assistantEntries(suggestions, targets)),
    // Only confirmed assistant edits trigger automatic new findings. A rejected
    // branch must never leave a speculative inventory task in the saved draft.
    afterCommit: (accepted: Site, ids: string[]) => {
      if (!ids.length) return;
      const models = processModels(accepted, new Set(ids));
      add(
        models.flatMap((m) => processFindings(accepted, m)),
        accepted,
        ids.length === 1 ? ids[0] : undefined,
      );
    },
  };
}
