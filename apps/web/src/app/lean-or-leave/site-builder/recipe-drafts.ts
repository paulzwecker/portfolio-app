import { useState } from "react";
import type { Base } from "./recipe-library";
import type { Asset, Material, Recipe, Step } from "./model";

export type RecipeDraft = {
  name: string;
  output: string;
  filling?: Recipe["filling"];
  phases: Step["phases"];
  base?: Base;
  siblings?: Base[];
  inputs: Step["inputs"];
  materials: Material[];
};

export const emptyRecipe: RecipeDraft = {
  name: "",
  output: "",
  phases: [],
  inputs: [],
  materials: [],
};

// Only finished recipes belong in the site, undo history and published model.
// Scope unfinished forms to this open plant, even when changing tabs.
export function useRecipeDrafts(epoch: number, assets: Asset[]) {
  const [state, set] = useState(() => ({
    epoch,
    drafts: new Map<string, RecipeDraft>(),
  }));
  let drafts =
    state.epoch === epoch ? state.drafts : new Map<string, RecipeDraft>();
  for (const id of drafts.keys()) {
    if (id.startsWith("library:") || assets.some((a) => a.id === id)) continue;
    if (drafts === state.drafts) drafts = new Map(drafts);
    drafts.delete(id);
  }
  if (drafts !== state.drafts) set({ epoch, drafts });
  return {
    pending: drafts.size > 0,
    get: (id: string) => drafts.get(id),
    update(id: string, patch?: Partial<RecipeDraft>) {
      set((current) => {
        const next = new Map(current.drafts);
        if (patch) next.set(id, { ...(next.get(id) ?? emptyRecipe), ...patch });
        else next.delete(id);
        return { epoch, drafts: next };
      });
    },
  };
}

export type RecipeDrafts = ReturnType<typeof useRecipeDrafts>;
