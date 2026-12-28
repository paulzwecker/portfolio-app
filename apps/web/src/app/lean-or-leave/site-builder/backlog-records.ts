import type { components } from "@portfolio/contracts";
import { isBacklogItem } from "@/app/api/lean-or-leave/assistant-contract";
export type BacklogEntry = components["schemas"]["LeanBacklogEntry"];
export const backlogLimit = 200;

function plain(v: unknown, limit: number) {
  return (
    typeof v === "string" &&
    Array.from(v).length <= limit &&
    v === v.trim() &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v)
  );
}
export function isEntry(v: unknown): v is BacklogEntry {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const { id, source, status, scope, blockId, rule, ...item } =
    v as BacklogEntry;
  return (
    plain(id, 500) &&
    !!id &&
    id === id.trim() &&
    plain(scope, 240) &&
    plain(blockId, 180) &&
    plain(rule, 150) &&
    ["check", "assistant", "manual"].includes(source) &&
    ["open", "resolved", "dismissed"].includes(status) &&
    isBacklogItem(item)
  );
}
// This is private project metadata. Neither simulation snapshots nor the
// public site projection should carry review notes or component requests.
export function readBacklog(data: unknown): BacklogEntry[] | undefined {
  if (data == null) return;
  if (
    !Array.isArray(data) ||
    data.length > backlogLimit ||
    !data.every(isEntry) ||
    new Set(data.map((row) => row.id)).size !== data.length
  )
    throw Error("Check the private component backlog.");
  return data.length ? data : undefined;
}
