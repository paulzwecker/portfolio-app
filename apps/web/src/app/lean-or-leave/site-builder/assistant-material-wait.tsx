import { Sparkles } from "lucide-react";
import { useContext, useLayoutEffect } from "react";
import { clock, duration } from "./batch-engine";
import type { MaterialWait, MaterialWaitReason } from "./material-wait";
import { waitHighlights } from "./material-wait-highlight";
import type { Site } from "./model";
import { SimulationContext } from "./simulation-context";
import type { WeekResult } from "./week-model";

const prompt = "Why is the mixer waiting for material?";
export const materialWaitQuestion = (text: string) =>
  /^(?:warum wartet der mischer auf material|wieso wartet der mischer auf material|why is the mixer waiting for material)[?.!]?$/iu.test(
    text.trim(),
  );

function stamp(at: number) {
  return at < 0 ? duration(-at) + " before week start" : clock(at);
}

function describe(reason: MaterialWaitReason) {
  const { label, owner, start, end, overrun } = reason;
  return [
    label,
    owner,
    stamp(start) + " – " + stamp(end),
    end - start + " min elapsed",
    overrun &&
      (reason.stage === "Purchasing" ? "Supplier commitment " : "Delivery ") +
        overrun +
        " min late",
    reason.detail,
  ]
    .filter(Boolean)
    .join(" · ");
}

// Keep only a read-only summary in the chat bridge. The material and lot
// filters on the results view also restrict the evidence used by this answer.
export function materialWaitAnswer(
  site: Site,
  waits: MaterialWait[],
  editable: boolean,
  index = 0,
) {
  if (!waits.length)
    return "No material wait was recorded in this selection. Check the lot and material filters.";
  // The trace is sorted longest first. Follow its current page on navigation.
  const page = Math.min(index, waits.length - 1);
  const selected = waits[page];
  const { start, end, lotId, machineId, status } = selected;
  const critical = selected.supplies.filter((s) => s.critical);
  const reasons = waitHighlights(selected);
  const lines = [
    waits.length > 1 &&
      (page ? "Wait " + (page + 1) + " of " : "Longest of ") +
        waits.length +
        " material waits in this selection",
    [
      lotId,
      machineId,
      "Material wait " + (end - start) + " min",
      stamp(start) + " – " + stamp(end),
      status === "released"
        ? "Released"
        : status === "held"
          ? "On hold"
          : "Still pending at the cutoff",
    ].join(" · "),
    ...critical
      .slice(0, 3)
      .map(
        (s) =>
          (site.materials?.find((m) => m.id === s.materialId)?.name ??
            s.materialId) +
          " · " +
          s.inventoryId +
          (s.stopReason ? " · " + s.stopReason : ""),
      ),
    critical.length > 3 &&
      critical.length - 3 + " further supplies tied for release.",
    ...reasons.slice(0, 3).map((r) => "Check first · " + describe(r)),
    reasons.length > 3 && reasons.length - 3 + " further steps tied.",
    status !== "held" &&
      !reasons.length &&
      "No single process step could be identified. Check the release history.",
    status === "held"
      ? "The wait ended on a hold. Check the disposition before changing any timing."
      : "Elapsed time includes queues. Steps can overlap or start before the material request. Compare two runs to measure the effect on the mixer.",
    !editable
      ? "This result is read-only."
      : status === "held"
        ? undefined
        : status === "pending"
          ? "Review the outstanding release and resource availability in the trace."
          : reasons.some((r) => r.modelId && r.blockId)
            ? "Open the step in Processes to review its timing, then rerun the same plan."
            : "Inspect the delivery plan for the affected lot.",
  ];
  return lines.filter(Boolean).join("\n");
}

export function AssistantMaterialWait({
  site,
  run,
  waits,
  editable,
  index,
}: {
  site: Site;
  index?: number;
  run: WeekResult;
  waits: MaterialWait[];
  editable: boolean;
}) {
  const chat = useContext(SimulationContext);
  const register = chat?.registerWait;
  const answer =
    register && !run.issues.length
      ? materialWaitAnswer(site, waits, editable, index)
      : undefined;
  useLayoutEffect(() => {
    if (answer) return register?.(answer);
  }, [register, answer]);
  if (!chat?.explainWait || !answer || !waits.length) return null;
  return (
    <button
      type="button"
      className="sb-wait-ask"
      disabled={chat.busy || !!chat.pending}
      onClick={() => chat.explainWait?.(prompt, answer)}
    >
      <Sparkles size={14} aria-hidden />
      Ask assistant
    </button>
  );
}
