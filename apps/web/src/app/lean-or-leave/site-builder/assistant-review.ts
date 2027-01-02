import { scrapRecipe } from "./assistant-recipe-names";
import { scrapFields } from "./recipe-scrap";
import { isPreparation, preparationSupply } from "./cargo-stock";
import { rebindOperation } from "./assistant-operations";
import { focusedTargets } from "./assistant-focus";
import { shiftLabel } from "./assistant-rotation";
import { breaksTarget, localAbsenceRates } from "./assistant-breaks";
import { componentReview } from "./assistant-maintenance";
import { nestedReview } from "./assistant-nested";
import { removalImpact } from "./assistant-removal";
import { masterDataReview, objectLinks } from "./assistant-master-data";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import {
  stageAssistant,
  assistantTargets,
  type ModelTarget,
} from "./assistant-model";
import {
  graphReferences,
  graphSize,
  processId,
  type ProcessDraft,
  type ProcessFocus,
} from "./assistant-process";
import { storageReview } from "./assistant-storage";
import { objectResult } from "./assistant-objects";
import type {
  AssistantMessage,
  ChatChange,
  ChatTarget,
  ReviewChange,
} from "./assistant-types";
import { type Asset, type Site, type Person, type Material } from "./model";
import { codedSite } from "./project-model";
import type { InputPatch } from "./assistant-edit";

export type Message = AssistantMessage & {
  shared: boolean;
  questions?: string[];
};
export type Proposal = {
  source: ModelTarget;
  change: ChatChange;
  result: string;
  resultId: string;
  previewAsset?: Asset;
  previewRotation?: import("./shift-model").ShiftModel;
  previewBreaks?: Site["shiftPolicy"];
  process?: ProcessDraft;
  previewPerson?: Person;
  previewResource?:
    | NonNullable<Site["vehicles"]>[number]
    | NonNullable<Site["labDevices"]>[number];
  previewMaterial?: Material;
  draft?: { original: ChatChange; input: InputPatch; error?: string };
  references: ModelTarget[];
  review: ReviewChange;
};

function withUnit(target: ChatTarget) {
  return [target.current, target.unit].filter(Boolean).join(" ");
}

function absenceLabel(absence: NonNullable<Person["absence"]>) {
  return localAbsenceRates(absence) + " absence";
}

// Keep exact IDs for validation and model revisions, but show the same resource
// names and shift labels as the People matrix in the human-facing diff.
function displayValue(site: Site, t: ModelTarget) {
  if (t.create || !t.configured) return withUnit(t);
  if (t.field === "rotation") {
    const model = site.shiftModels?.find((m) => m.id === t.modelId);
    return Object.entries(model?.absence ?? {}).reduce(
      (label, [role, value]) =>
        label.replace(
          role + " absence override",
          role + " " + absenceLabel(value),
        ),
      t.current,
    );
  }
  if (t.field === "device") {
    const d = site.labDevices?.find((d) => d.id === t.resourceId);
    if (d)
      return (
        t.current.split(" · Lab ")[0] +
        " · " +
        (site.assets.find((a) => a.id === d.labId)?.name ?? "No lab")
      );
  }
  if (t.field === "operator") {
    const person = codedSite(site).people.find((p) => p.id === t.personId);
    if (person?.absence)
      return t.current.replace(
        "Personal absence override",
        absenceLabel(person.absence),
      );
  }
  if (t.field === "warehouse" || t.field === "labstaff") {
    const warehouse = t.field === "warehouse";
    const person = codedSite(site).teams?.[
      warehouse ? "Warehouse" : "Lab"
    ]?.find((p) => p.id === t.personId);
    if (person) {
      const resource = (id: string) =>
        (warehouse ? site.vehicles : site.labDevices)?.find((r) => r.id === id)
          ?.name ?? "Missing";
      return [
        shiftLabel(site, person),
        person.assignment
          ? "Assigned to " + resource(person.assignment)
          : "Unassigned",
        ...(person.training?.length
          ? ["In training for " + person.training.map(resource).join(", ")]
          : []),
        ...(person.absence ? [absenceLabel(person.absence)] : []),
        person.skills.length
          ? "Qualified for " + person.skills.map(resource).join(", ")
          : "No qualifications",
      ].join(" · ");
    }
  }
  return withUnit(t);
}

function shiftReview(site: Site, applied: Site) {
  const old = breaksTarget(site, true).current.split(" · ");
  const next = breaksTarget(applied, true).current.split(" · ");
  return {
    before: old.filter((v, i) => next[i] !== v).join(" · "),
    after: next.filter((v, i) => old[i] !== v).join(" · "),
  };
}

function linkedIds(change: ChatChange) {
  if ("operations" in change) return graphReferences(change.operations);
  if ("values" in change) return [];
  return [
    ...change.fields
      .filter((f) => f.key === "shift" && f.value.includes("/"))
      .map((f) => f.value.trim().split("/")[0]),
    ...new Set(
      change.fields
        .filter((f) => objectLinks.has(f.key))
        .flatMap((f) =>
          f.value
            .split(",")
            .map((x) => x.trim())
            .filter((x) => x !== "none"),
        ),
    ),
  ];
}

export function previewChanges(
  site: Site,
  catalogue: ModelTarget[],
  changes: ChatChange[],
  batch = stageAssistant(site, changes),
) {
  if (!changes.length) return [];
  const applied = batch.site;
  const preview = assistantTargets(applied, new Set(batch.processes.keys()));
  const proposals: Proposal[] = [];
  for (const change of changes) {
    const source = catalogue.find((t) => t.id === change.id);
    const target =
      "fields" in change
        ? objectResult(site, applied, change, catalogue, preview)
        : preview.find((t) => t.id === change.id);
    if (!source || !target) throw Error("The referenced field is unavailable.");
    const process = batch.processes.get(change.id);
    const removing =
      "fields" in change && change.fields.some((f) => f.key === "remove");
    if (
      !source.create &&
      source.current === target.current &&
      ((!process &&
        ![
          "operator",
          "equipment",
          "rotation",
          "breaks",
          "warehouse",
          "labstaff",
          "location",
          "material",
          "vehicle",
          "device",
        ].includes(source.field)) ||
        source.fingerprint === target.fingerprint)
    )
      continue;
    const references = linkedIds(change).map((id) => {
      const row = catalogue.find((t) => t.id === id);
      if (!row)
        throw Error(
          "A linked object is missing. Review it in the current plant.",
        );
      return row;
    });
    // A material edit can change the number of handling operations while
    // leaving a pending mixer recipe untouched.
    if (source.recipeOutputs && "fields" in change) {
      const label = change.fields.find((f) => f.key === "recipe")?.value;
      const index =
        source.recipes?.findIndex(
          (r, i) =>
            (source.recipeLabels?.[i] ?? r.name)
              .trim()
              .normalize("NFC")
              .toLowerCase() === label?.trim().normalize("NFC").toLowerCase(),
        ) ?? -1;
      const output = source.recipeOutputs[index];
      if (
        output &&
        (source.recipes?.[index].filling ||
          change.fields.some((f) => f.key === "minutesPerContainer"))
      ) {
        const row = catalogue.find(
          (t) => t.field === "material" && t.materialId === output.id,
        );
        if (!row) throw Error("Check the output material in Materials.");
        if (!references.includes(row)) references.push(row);
      }
    }
    // A proposed hold can extend an existing reservation without naming
    // the asset again. Inspect both snapshots, including inherited choices.
    if (process) {
      const equipment = new Set<string>();
      const materials = new Set<string>();
      for (const graph of [process.model.graph, process.graph]) {
        const members = new Set<string>();
        for (const { op, ref } of process.operations) {
          if (op === "module") {
            const group = graph.groups.find(
              (g) => g.id === process.groups.get(ref),
            );
            group?.shared?.members.forEach((m) => members.add(m.id));
          } else if (op === "block" || op === "insert") {
            members.add(process.blocks.get(ref)!);
          }
        }
        for (const b of graph.blocks) {
          if (!members.has(b.id)) continue;
          b.cargo?.forEach((u) => materials.add(u.materialId));
          if (b.materialId) materials.add(b.materialId);
          if (b.from) equipment.add(b.from);
          if (b.to) equipment.add(b.to);
          if (b.skillId) equipment.add(b.skillId);
          if (isPreparation(b.cargoAction)) {
            const material = preparationSupply(graph, b)?.materialId;
            if (material) materials.add(material);
          } else if (b.cargoAction) {
            graph.blocks
              .find((source) => source.id === b.cargoSource)
              ?.cargo?.forEach((u) => materials.add(u.materialId));
          }
          if (b.assetId) equipment.add(b.assetId);
          b.alternatives?.forEach((id) => equipment.add(id));
        }
      }
      for (const row of catalogue) {
        if (
          ((row.assetId &&
            equipment.has(row.assetId) &&
            (row.field === "location" || row.field === "equipment")) ||
            (row.materialId &&
              materials.has(row.materialId) &&
              row.field === "material")) &&
          !references.includes(row)
        )
          references.push(row);
      }
    }
    const replacesPositions =
      source.create &&
      (source.field === "warehouse" || source.field === "labstaff") &&
      !site.teams?.[source.field === "warehouse" ? "Warehouse" : "Lab"] &&
      "fields" in change &&
      !change.fields.some((f) => f.key === "profiles");
    const asset =
      target.assetId && target.kind === "object"
        ? applied.assets.find((a) => a.id === target.assetId)
        : undefined;
    const component =
      "fields" in change &&
      change.fields.find((f) => f.key === "component")?.value.trim();
    const componentOnly =
      component &&
      "fields" in change &&
      change.fields.every((f) =>
        [
          "component",
          "serviceMinutes",
          "intervalHours",
          "stopRequired",
          "cleanFirst",
          "elapsedHours",
          "scheduleService",
          "lastService",
          "serviceStaff",
          "removeComponent",
        ].includes(f.key),
      );
    // A placed rack inherits its room, even if a floor plan supplied only
    // coordinates. Keep that parent in the review's dependency checks.
    if (asset?.storage?.parentId) {
      const parent = catalogue.find(
        (t) => t.field === "location" && t.assetId === asset.storage?.parentId,
      );
      if (parent && !references.includes(parent)) references.push(parent);
    }
    const material =
      target.field === "material"
        ? applied.materials?.find((m) => m.id === target.materialId)
        : undefined;
    proposals.push({
      source:
        source.create && target.shift
          ? { ...source, shift: target.shift }
          : source,
      change,
      references,
      process,
      result: process ? target.fingerprint : target.current,
      resultId: target.id,
      previewAsset: asset,
      previewRotation:
        target.field === "rotation"
          ? applied.shiftModels?.find((m) => m.id === target.modelId)
          : undefined,
      previewBreaks:
        target.field === "breaks" ? applied.shiftPolicy : undefined,
      previewMaterial: material,
      previewResource:
        target.field === "vehicle"
          ? applied.vehicles?.find((v) => v.id === target.resourceId)
          : target.field === "device"
            ? applied.labDevices?.find((d) => d.id === target.resourceId)
            : undefined,
      previewPerson:
        target.field === "warehouse" || target.field === "labstaff"
          ? codedSite(applied).teams?.[
              target.field === "warehouse" ? "Warehouse" : "Lab"
            ]?.find((person) => person.id === target.personId)
          : target.field === "operator"
            ? codedSite(applied).people.find(
                (person) => person.id === target.personId,
              )
            : undefined,
      review: {
        id: change.id,
        label: source.create ? target.label : source.label,
        before: process
          ? graphSize(process.model.graph)
          : displayValue(site, source),
        after: process
          ? graphSize(process.graph) +
            " · " +
            process.operations.length +
            (process.operations.length === 1 ? " edit" : " edits")
          : displayValue(applied, target),
        ...storageReview(site, applied, change, asset),
        ...(component && {
          before:
            (componentOnly ? "" : source.current + " · ") +
            componentReview(
              site.assets.find((a) => a.id === source.assetId),
              component,
            ),
          after:
            (componentOnly ? "" : target.current + " · ") +
            componentReview(asset, component),
        }),
        ...(source.field === "breaks" && shiftReview(site, applied)),
        impact: removing
          ? removalImpact(site, source)
          : source.create
            ? target.impact
            : source.impact,
        reason: change.reason,
        assumption: change.assumption,
        ...masterDataReview(site, applied, source, change, material, asset),
        ...nestedReview(
          site,
          change,
          source.current,
          target.current,
          asset,
          material,
        ),
        ...(replacesPositions && {
          note: "Starting a new roster replaces the planned positions across all three shifts. Convert the positions to profiles first to keep their counts.",
        }),
        ...(removing && { note: removalImpact(site, source) }),
        kind:
          removing || ("values" in change && change.values.length === 0)
            ? "remove"
            : source.create || !source.configured
              ? "add"
              : "edit",
      },
    });
  }
  for (const p of proposals) {
    const needs = p.references
      .filter((t) => t.create)
      .map((t) => {
        const match = proposals.find((x) => x.change.id === t.id);
        if (!match) throw Error("Review all linked new objects together.");
        return match.review.label;
      });
    if (needs.length) p.review.dependsOn = needs;
  }
  return proposals;
}

// A reply is a delta. An explanation, unrelated question or revision of one
// field never discards the pending edits on other fields.
export function mergeProposals(
  previous: Proposal[],
  changes: ChatChange[],
  incoming: Proposal[],
) {
  const replaced = new Set(changes.map((c) => c.id));
  const result = [
    ...previous.filter((p) => !replaced.has(p.change.id)),
    ...incoming,
  ];
  if (result.length > 30)
    throw Error(
      "Review your pending changes first. You can compare up to 30 at once.",
    );
  return result;
}

export function reviewProposals(
  catalogue: ModelTarget[],
  proposals: Proposal[],
) {
  const live = new Map(catalogue.map((t) => [t.id, t]));
  const reviews = proposals.map(
    ({ source, references, review: base, draft }) => {
      const review = draft
        ? { ...base, edited: true, inputError: draft.error ?? base.inputError }
        : base;
      const changed = [source, ...references].find((t) => {
        const current = live.get(t.id);
        return (
          !current ||
          (base.kind === "remove" &&
            t === source &&
            t.removalRevision !== current.removalRevision) ||
          current.fingerprint !== t.fingerprint ||
          current.current !== t.current
        );
      });
      return !changed
        ? review
        : {
            ...review,
            conflict: live.has(changed.id)
              ? "This field or its dependencies changed. Ask again using the latest plant."
              : "This field is no longer available.",
          };
    },
  );
  // A dependent may refer to a proposed machine inside a proposed building.
  // Propagate invalidation through the whole chain before a slot can be reused.
  const blocked = new Set(reviews.filter((r) => r.conflict).map((r) => r.id));
  for (let more = true; more;) {
    more = false;
    proposals.forEach((p, i) => {
      if (
        !reviews[i].conflict &&
        p.references.some((ref) => ref.create && blocked.has(ref.id))
      ) {
        blocked.add(p.source.id);
        reviews[i] = {
          ...reviews[i],
          conflict: "Resolve the conflict in the linked proposal first.",
        };
        more = true;
      }
    });
  }
  return reviews;
}

// A revision can refer to an object from a previous turn. Rebuild that
// combined preview in one transaction without reviving stale suggestions.
export function reviseProposals(
  site: Site,
  catalogue: ModelTarget[],
  previous: Proposal[],
  changes: ChatChange[],
  origin: "assistant" | "editor" = "assistant",
) {
  if (!changes.length) return previous;
  if (origin === "assistant") {
    const reviews = reviewProposals(catalogue, previous);
    changes = changes.map((change) => {
      if (!("fields" in change)) return change;
      if (change.fields.some((f) => scrapFields.some((k) => k === f.key))) {
        const label = change.fields.find((f) => f.key === "recipe")?.value;
        const target = catalogue.find(
          (t) => t.id === change.id && t.field === "equipment",
        );
        const machine =
          target?.assetId && site.assets.find((a) => a.id === target.assetId);
        const row = machine && label && scrapRecipe(site, machine, label);
        if (!row)
          throw Error(
            "Choose one unique recipe or output on this machine before setting scrap.",
          );
        if (row.name !== label)
          change = rebindOperation(
            change,
            change.fields.map((f) =>
              f.key === "recipe" ? { ...f, value: row.name } : f,
            ),
          );
      }
      const index = previous.findIndex((p) => p.source.id === change.id);
      const prior = previous[index];
      if (!prior || reviews[index].conflict || !("fields" in prior.change))
        return change;
      // A terse follow-up must not silently erase the second gate or pack.
      const omitted = prior.change.fields.some(
        ({ key }) =>
          /^(gate|pack|component)#/.test(key) &&
          !change.fields.some((f) => f.key === key),
      );
      if (omitted)
        throw Error(
          "Keep all proposed entries together. Revise individual rows in the editor or decline the group first.",
        );
      // A personal rate is deliberately absent from the model's context.
      // Preserve a local correction when the reply changes e.g. the shift.
      const rate = prior.change.fields.find((f) => f.key === "absencePct");
      if (
        rate &&
        prior.source.personId &&
        !change.fields.some((f) =>
          ["absencePct", "remove", "profiles"].includes(f.key),
        )
      )
        return { ...change, fields: [...change.fields, rate] };
      return change;
    });
  }
  const keep = mergeProposals(previous, changes, []);
  const reviews = reviewProposals(catalogue, keep);
  const blocked = keep.filter((_, i) => reviews[i].conflict);
  const existing = keep.filter((_, i) => !reviews[i].conflict);
  const order = new Set([
    ...previous.map((p) => p.change.id),
    ...changes.map((c) => c.id),
  ]);
  const batch = [...existing.map((p) => p.change), ...changes];
  const preview = previewChanges(site, catalogue, batch).map((p) => ({
    ...p,
    draft: existing.find((o) => o.change.id === p.change.id)?.draft,
  }));
  const combined = mergeProposals(blocked, changes, preview);
  const byId = new Map(combined.map((p) => [p.source.id, p]));
  return [...order].flatMap((id) => byId.get(id) ?? []);
}

function sameResult(a: Proposal, b?: Proposal) {
  if (!b || a.resultId !== b.resultId || a.result !== b.result) return false;
  // The text sent to the model is deliberately incomplete, e.g. two
  // different absence rates both read "Personal absence override". Compare
  // the actual local values the owner reviewed, including nested entries.
  const details = (p: Proposal) => {
    const box = p.previewAsset;
    return JSON.stringify([
      p.previewPerson,
      p.previewResource,
      p.previewMaterial,
      p.previewRotation,
      p.previewBreaks,
      p.source.field === "breaks" && p.review.after,
      // Accepting just the recipe must not change the quantities and timing
      // shown for a linked pack edit that is still awaiting review.
      box?.recipes?.some((r) => r.filling) &&
        "fields" in p.change &&
        p.change.fields.some((f) => f.key === "recipe") &&
        p.review.after,
      box && [
        box.x,
        box.y,
        box.width,
        box.height,
        box.parts,
        box.gates,
        box.storage,
        box.place,
        box.recipes,
        box.changeovers,
        box.changeEvents,
      ],
    ]);
  };
  return details(a) === details(b);
}

// Re-evaluate the exact selection against the current site. Never restore
// a copy captured at request time over the planner's later edits.
export function acceptChanges(site: Site, selected: Proposal[]) {
  if (selected.some((p) => p.draft?.error || p.review.inputError))
    throw Error("Correct the highlighted entries before accepting.");
  const catalogue = assistantTargets(
    site,
    new Set(selected.filter((p) => p.process).map((p) => p.source.id)),
  );
  if (
    !selected.length ||
    reviewProposals(catalogue, selected).some((c) => c.conflict)
  )
    throw Error(
      "The plant changed. Review the affected suggestions before accepting.",
    );
  const changes = selected.map((p) => p.change);
  const applied = stageAssistant(site, changes);
  const check = previewChanges(site, catalogue, changes, applied);
  if (check.some((p) => p.review.inputError))
    throw Error(
      "Check the material units and accept linked corrections together.",
    );
  if (selected.some((p, i) => !sameResult(p, check[i])))
    throw Error(
      "The preview changed. Check the placement and review linked changes together.",
    );
  return applied.site;
}

// A creation slot is temporary. Once accepted, replace references with its
// canonical id. Never silently attach a dependent to a later reuse of a slot.
export function remainingProposals(
  previous: Proposal[],
  decided: Proposal[],
  accepted?: Site,
  unchanged?: Site,
): Proposal[] {
  const rest = previous.filter((p) => !decided.includes(p));
  if (!rest.length) return rest;
  const ids = new Map(
    decided
      .filter((p) => p.source.create)
      .map((p) => [p.change.id, p.resultId]),
  );
  // The action just approved can affect any linked target, e.g. the team
  // list on a rotation, the name in a qualification or a material's uses.
  // Only refresh if it was current immediately before this decision and
  // we can reproduce the same result. Deletions can reassign roster codes.
  const prior =
    accepted && unchanged && decided.every((p) => p.review.kind !== "remove")
      ? reviewProposals(assistantTargets(unchanged, new Set()), rest)
      : undefined;
  // Declining a rename restores the old label on an assignment. A declined
  // link can also remove a unit constraint without consuming a creation slot.
  const linkedToDecision = (p: Proposal) =>
    p.references.some((t) => decided.some((d) => d.source.id === t.id));
  if (
    !ids.size &&
    !prior &&
    !rest.some(linkedToDecision) &&
    !decided.some(
      (p) => p.source.field === "location" || p.source.field === "material",
    )
  )
    return rest;
  const next = accepted ?? unchanged;
  const current =
    next &&
    assistantTargets(
      next,
      new Set(rest.filter((p) => p.process).map((p) => p.source.id)),
    );
  const invalid = (p: Proposal) => ({
    ...p,
    review: {
      ...p.review,
      conflict:
        "A linked proposal changed. Revise this suggestion or decline it.",
    },
  });
  const rebind = (key: string, value: string) => {
    if (key === "shift" && value.includes("/")) {
      const [model, team] = value.trim().split("/");
      return (ids.get(model) ?? model) + "/" + team;
    }
    return objectLinks.has(key)
      ? value
          .split(",")
          .map((part) => ids.get(part.trim()) ?? part.trim())
          .join(",")
      : value;
  };
  const rebindChange = (c: ChatChange): ChatChange =>
    "fields" in c
      ? rebindOperation(
          c,
          c.fields.map((f) => ({ ...f, value: rebind(f.key, f.value) })),
        )
      : c;
  const mapped = rest.map((p, i) => {
    if (!("fields" in p.change)) return p;
    const linked = p.references.some((t) => ids.has(t.id));
    if (
      linked &&
      (!accepted || !current || p.review.conflict || prior?.[i].conflict)
    )
      return invalid(p);
    if (!accepted || !current) {
      // Reset must never point at a slot whose owner was declined. A user
      // who detached this draft can keep their independent, valid edit.
      if (p.draft) {
        const lost = linkedIds(p.draft.original).some((id) => ids.has(id));
        if (lost)
          return {
            ...p,
            draft: p.draft.error
              ? { original: p.change, input: {}, error: p.draft.error }
              : undefined,
          };
      }
      return p;
    }
    const draft = p.draft && {
      ...p.draft,
      original: rebindChange(p.draft.original),
      input: Object.fromEntries(
        Object.entries(p.draft.input).map(([k, v]) => [
          k,
          v === undefined ? v : rebind(k, v),
        ]),
      ),
    };
    const refresh = !!prior && !prior[i].conflict && p.review.kind !== "remove";
    function updated(t: ModelTarget) {
      const id = ids.get(t.id) ?? (refresh ? t.id : undefined);
      return current?.find((candidate) => candidate.id === id) ?? t;
    }
    const references = p.references.map(updated);
    const source = refresh ? updated(p.source) : p.source;
    return { ...p, source, references, change: rebindChange(p.change), draft };
  });
  if (!current || !next) return mapped;
  const checks = reviewProposals(current, mapped);
  const valid = mapped.filter((_, i) => !checks[i].conflict);
  try {
    const revised = previewChanges(
      next,
      current,
      valid.map((p) => p.change),
    );
    return mapped.map((p) => {
      if (!valid.includes(p)) return p;
      const updated = revised.find((v) => v.source.id === p.source.id);
      // Declining an independent footprint frees its space. Show the
      // new suggested position before a later explicit confirmation.
      const changedByDecline =
        !accepted &&
        (linkedToDecision(p) || (p.source.create && p.previewAsset));
      return updated && (changedByDecline || sameResult(p, updated))
        ? { ...updated, draft: p.draft }
        : invalid(p);
    });
  } catch {
    return mapped.map((p) =>
      p.references.some((t) => [...ids.values()].includes(t.id))
        ? invalid(p)
        : p,
    );
  }
}

function pendingValue({ change, result }: Proposal) {
  if ("operations" in change) return JSON.stringify(change.operations);
  if ("values" in change)
    return [
      result,
      change.assumption ? "Assumption" : "Proposal",
      change.reason,
    ]
      .join(" · ")
      .slice(0, 300);
  const fields = JSON.stringify(
    // A follow-up may refer to other edited fields, but a locally corrected
    // individual absence rate stays in the private review.
    Object.fromEntries(
      change.fields
        .filter((f) => f.key !== "absencePct" || change.id === "breaks:policy")
        .map((f) => [f.key, f.value]),
    ),
  );
  return fields.length <= 1200 ? fields : result;
}

export function sharedTargets(
  catalogue: ModelTarget[],
  proposals: Proposal[],
  focusId?: string,
  focus?: ProcessFocus,
  peoplePage?: string,
  message?: string,
  section?: string,
  priorMessage?: string,
): ChatTarget[] {
  const reviews = reviewProposals(catalogue, proposals);
  // Only these display fields are shared. Technical IDs refer to editable
  // inputs, never to named employees, orders or private project documents.
  const priority = new Set(
    proposals.flatMap((p) => [p.source.id, ...p.references.map((t) => t.id)]),
  );
  const activeProcess = focus
    ? processId(focus.modelId)
    : catalogue.find((t) => t.kind === "process")?.id;
  const teamFields = peoplePage?.startsWith("Shift settings")
    ? ["breaks", "department"]
    : peoplePage?.startsWith("Lab")
      ? ["device", "labstaff"]
      : peoplePage?.startsWith("Warehouse") ||
          peoplePage?.startsWith("Transport")
        ? ["vehicle", "warehouse"]
        : ["operator", "equipment"];
  const rank = (t: ModelTarget) =>
    t.field === "control" || priority.has(t.id)
      ? 0
      : peoplePage &&
          (t.field === "rotation" ||
            teamFields.includes(t.field) ||
            (t.field === "location" && t.current.includes(" · Lab · ")))
        ? 1
        : t.id === activeProcess || (focusId && t.assetId === focusId)
          ? 1
          : t.create
            ? 2
            : 3;
  const ordered = catalogue
    .filter(
      (t) =>
        t.kind !== "process" || t.id === activeProcess || priority.has(t.id),
    )
    .toSorted((a, b) => rank(a) - rank(b));
  const subset = (
    message?.trim()
      ? focusedTargets(
          ordered,
          priority,
          message,
          section,
          peoplePage,
          focusId,
          priorMessage,
        )
      : ordered
  ).slice(0, 320);
  const encoder = new TextEncoder();
  let budget = 125000;
  return subset
    .map(({ id, label, kind, current, unit, impact, processBlocks }) => {
      if (focus?.blockId && id === activeProcess) {
        const index = processBlocks?.indexOf(focus.blockId) ?? -1;
        if (index >= 0 && current.length < 47965)
          current = JSON.stringify({
            ...JSON.parse(current),
            focus: "b" + (index + 1),
          });
      }
      const p = proposals.findIndex((p) => p.change.id === id);
      return {
        id,
        label,
        kind,
        current,
        unit,
        impact,
        ...(p >= 0 &&
          !id.startsWith("control:") &&
          !reviews[p].conflict &&
          !reviews[p].inputError && {
            pending: pendingValue(proposals[p]),
          }),
      };
    })
    .filter((t) => {
      // Preserve space for the request and its most recent conversation.
      // The local preview shows exactly this same bounded selection.
      const bytes = encoder.encode(JSON.stringify(t)).length + 1;
      if (bytes > budget) return false;
      budget -= bytes;
      return true;
    });
}

export function historyFor(messages: Message[], includeContext: boolean) {
  // Turning off sharing starts a fresh context boundary. No filenames,
  // attachments, or old assistant quotes from shared turns cross it.
  const first = includeContext
    ? 0
    : messages.findLastIndex((m) => m.shared) + 1;
  const history = messages
    .slice(Math.max(first, messages.length - 12))
    .filter((message) => !message.local)
    .map(({ role, text, questions }) => ({
      role,
      text: [text, ...(questions ?? [])].join("\n").slice(0, 6000),
    }));
  const encoder = new TextEncoder();
  while (
    history.length &&
    encoder.encode(JSON.stringify(history)).length > 35000
  )
    history.shift();
  return history;
}

const failures: Record<number, string> = {
  401: "Sign in as the plant owner to use the assistant.",
  403: "Only the plant owner can use the assistant.",
  413: "Choose a smaller image or shorten the message.",
  422: "Check your message and the selected plant context.",
  429: "The assistant is busy. Please try again in a moment.",
  503: "The assistant is unavailable in this workspace.",
};

export class AssistantUnavailable extends Error {
  constructor(
    message: string,
    readonly accessDenied = false,
  ) {
    super(message);
  }
}
export async function chat(
  request: {
    message: string;
    image?: string;
    history: ReturnType<typeof historyFor>;
    simulation?: import("./assistant-types").SimulationRequest;
    context: string;
    targets: ChatTarget[];
    focus?: string;
    allowLookup?: boolean;
  },
  signal: AbortSignal,
) {
  let res: Response;
  try {
    res = await fetch("/api/lean-or-leave/assistant/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(160000)]),
    });
  } catch {
    throw new AssistantUnavailable(
      "The assistant could not be reached. Check the connection and try again.",
    );
  }
  if (!res.ok) {
    const cause = res.headers.get("X-Twin-Error");
    const detail =
      cause === "provider-access"
        ? "The model provider denied access. Check the workspace’s model credentials and permissions."
        : cause === "invalid-reply"
          ? "The model returned an invalid proposal. No changes were made."
          : cause === "timeout" || res.status === 504
            ? "The model timed out. No second request was sent."
            : cause === "provider"
              ? "The model service did not return a response. Your draft is unchanged."
              : (failures[res.status] ??
                "The assistant service did not complete the request. Your plant is unchanged.");
    if (res.status >= 500 || res.status === 429)
      throw new AssistantUnavailable(detail, cause === "provider-access");
    throw Error(detail);
  }
  try {
    return assistantReply(
      await res.json(),
      request.targets,
      request.focus,
      !!request.simulation,
      request.allowLookup,
    );
  } catch {
    throw Error(
      "The response could not be verified. Your plant and suggestions are unchanged.",
    );
  }
}
