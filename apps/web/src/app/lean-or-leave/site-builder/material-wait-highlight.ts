import type { MaterialWait, MaterialWaitReason } from "./material-wait";

// Only compare observed work on the path to release. Upstream approvals
// can start before demand so use their actual overrun when available.
// A tie is evidence for both steps, not a reason to choose the first.
export function waitHighlights(wait: MaterialWait): MaterialWaitReason[] {
  const highlights: MaterialWaitReason[] = [];
  if (wait.status === "held") return highlights;
  let longest = 0;
  for (const supply of wait.supplies) {
    if (!supply.critical) continue;
    for (const step of supply.reasons) {
      if (!step.critical) continue;
      const minutes = step.overrun ?? step.end - step.start;
      if (minutes <= 0 || minutes < longest) continue;
      if (minutes > longest) highlights.length = 0;
      longest = minutes;
      highlights.push(step);
    }
  }
  return highlights;
}
