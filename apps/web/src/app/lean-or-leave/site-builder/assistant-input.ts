import type { ModelTarget } from "./assistant-model";
import type { Site } from "./model";
import type { InputPatch } from "./assistant-edit";
import type { ChatChange } from "./assistant-types";
import {
  reviewProposals,
  reviseProposals,
  type Proposal,
} from "./assistant-review";

function number(text: string | undefined) {
  const cleaned = text?.trim().replace(",", ".");
  if (
    !cleaned ||
    !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned) ||
    !Number.isFinite(Number(cleaned))
  )
    throw Error("Complete the number or reset this suggestion.");
  return Number(cleaned);
}
function revise(original: ChatChange, values: InputPatch): ChatChange {
  const reason = "Edited by you in the proposal.";
  if ("values" in original) {
    const keys =
      original.values.length === 3 ? ["min", "mode", "max"] : ["value"];
    return {
      ...original,
      reason,
      assumption: false,
      values: keys.map((key, i) =>
        number(values[key] ?? String(original.values[i])),
      ),
    };
  }
  if ("operations" in original) {
    const operations = original.operations.map((op) => {
      const prefix = op.ref + ".";
      const entries = Object.entries(values).filter(([k]) =>
        k.startsWith(prefix),
      );
      if (!entries.length) return op;
      const fields = updateFields(
        op.fields,
        entries.map(([key, value]) => [key.slice(prefix.length), value]),
      );
      return { ...op, fields };
    });
    return { ...original, reason, operations };
  }
  return {
    ...original,
    reason,
    fields: updateFields(original.fields, Object.entries(values)),
  };
}

function updateFields(
  source: { key: string; value: string }[],
  entries: [string, string | undefined][],
) {
  const fields = new Map(source.map((f) => [f.key, f.value]));
  for (const [key, value] of entries) {
    if (value === undefined) fields.delete(key);
    else {
      if (!value.trim())
        throw Error("Complete the field or reset this suggestion.");
      fields.set(key, value);
    }
  }
  return Array.from(fields, ([key, value]) => ({ key, value }));
}

// The draft remembers partially typed input independently of the last valid
// preview. Neither a blur nor a failed validation may write to the plant.
export function editProposal(
  site: Site,
  catalogue: ModelTarget[],
  previous: Proposal[],
  id: string,
  patch?: InputPatch,
): Proposal[] {
  const index = previous.findIndex((p) => p.source.id === id);
  const item = previous[index];
  if (!item || reviewProposals(catalogue, previous)[index].conflict)
    return previous;
  const original = item.draft?.original ?? item.change;
  const input = patch ? { ...item.draft?.input, ...patch } : {};
  try {
    const next = reviseProposals(
      site,
      catalogue,
      previous,
      [patch ? revise(original, input) : original],
      "editor",
    );
    if (!next.some((p) => p.source.id === id))
      throw Error(
        "This already matches the plant. Decline the suggestion to keep the current value.",
      );
    return next.map((p) =>
      p.source.id === id
        ? { ...p, draft: patch ? { original, input } : undefined }
        : p,
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : "Check the proposed values.";
    return previous.map((p) =>
      p === item
        ? {
            ...p,
            draft: {
              original,
              input: patch ? input : (item.draft?.input ?? {}),
              error,
            },
          }
        : p,
    );
  }
}
