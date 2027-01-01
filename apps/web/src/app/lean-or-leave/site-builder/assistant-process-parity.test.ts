import { describe, expect, it } from "vitest";
import {
  assistantReply,
  type ModuleDescription,
} from "@/app/api/lean-or-leave/assistant-contract";
import { addTruckArrivals, type ArrivalVariant } from "./arrival-module";
import { cargoValue } from "./assistant-cargo";
import { editProposal } from "./assistant-input";
import { previewReply } from "./assistant-local";
import { assistantTargets } from "./assistant-model";
import { moduleMember } from "./assistant-modules";
import { processId } from "./assistant-process";
import {
  acceptChanges,
  previewChanges,
  reviewProposals,
  sharedTargets,
  type Proposal,
} from "./assistant-review";
import { conversationStarters, staleStockStarter } from "./assistant-starters";
import { targetId } from "./assistant-types";
import { type CargoAction } from "./cargo-stock";
import { usesManifest } from "./cargo-options";
import { arrivalExamples, arrivalVariant } from "./component-catalog";
import { emptySite } from "./example";
import { demoMix, mixerTrial } from "./mixer-trial";
import type { Site } from "./model";
import { availableFields, fieldLabels } from "./module-interface";
import {
  simulateProcess,
  validateProcess,
  type Binding,
  type ModuleField,
  type ProcessGraph,
} from "./process-v7";
import { bindStep, insertShared, detach } from "./shared-process";
import { stagedCharges } from "./staged-charges";
import { parseProject } from "./storage";

const empty: ProcessGraph = { groups: [], edges: [], blocks: [] };
const modelId = "inbound";
const id = processId(modelId);

function example(variant: ArrivalVariant) {
  const sample = addTruckArrivals(
    emptySite(),
    empty,
    undefined,
    undefined,
    variant,
  );
  if (typeof sample === "string") throw Error(sample);
  return sample;
}

function editor(plant: Site, graph: ProcessGraph, blockId?: string) {
  const site: Site = {
    ...plant,
    workflows: [{ id: modelId, name: "Receiving", graph }],
  };
  const catalogue = assistantTargets(site, new Set([id]));
  const targets = sharedTargets(catalogue, [], undefined, { modelId, blockId });
  const starters = conversationStarters(
    site,
    targets,
    undefined,
    true,
    "Processes",
  );
  function propose(title: string) {
    const message = starters.find((s) => s.title === title)!.message;
    const { changes } = previewReply({
      message,
      history: [],
      context: "Processes",
      targets,
    });
    return previewChanges(site, catalogue, changes);
  }
  return { site, catalogue, targets, starters, propose };
}

function review(
  { site, catalogue }: ReturnType<typeof editor>,
  draft: Proposal[],
  expected: ProcessGraph,
) {
  const before = JSON.stringify(site);
  expect(validateProcess(site, expected)).toEqual([]);
  expect(draft[0].process!.graph).toEqual(expected);
  const op = draft[0].process!.operations[0];
  const field = op.ref + "." + op.fields[0].key;
  const invalid = editProposal(site, catalogue, draft, id, { [field]: "-1" });
  expect(reviewProposals(catalogue, invalid)[0].inputError).toBeTruthy();
  expect(() => acceptChanges(site, invalid)).toThrow(/Correct/);
  const reset = editProposal(site, catalogue, invalid, id);
  const stale = structuredClone(site);
  stale.workflows![0].graph.blocks.reverse();
  expect(
    reviewProposals(assistantTargets(stale), reset)[0].conflict,
  ).toBeTruthy();
  expect(() => acceptChanges(stale, reset)).toThrow(/changed/);
  const accepted = parseProject(JSON.stringify(acceptChanges(site, reset)));
  expect(accepted.workflows![0].graph).toEqual(expected);
  expect(JSON.stringify(site)).toBe(before);
  return accepted;
}

// Start from the actual shared process palette. Each example needs a named
// comparison in the local assistant and an independent editor-side edit.
const titles = {
  "Truck arrivals": "Correct a short delivery",
  "One-slot receiving": "Try a longer lab check",
  "Receiving to production": "Try a smaller order",
  "Competing orders": "Try an earlier start",
  "Material preparation": "Delay the second inspection",
  "Staged mixing": "Delay the second inspection",
} satisfies Record<(typeof arrivalExamples)[number]["name"], string>;

function manual(
  { graph, def }: ReturnType<typeof example>,
  variant: ArrivalVariant,
) {
  if (variant === "demand" || variant === "competing") {
    const next = structuredClone(graph);
    if (variant === "demand")
      next.blocks.find((b) => b.cargoAction === "supply")!.demandQuantity = 800;
    else
      next.blocks.find((b) => b.name === "Planned mixing start A")!.minutes =
        100;
    return next;
  }
  const uses = graph.groups.filter((g) => g.shared);
  const use = uses[typeof variant === "boolean" ? 0 : 1];
  let binding: Binding;
  if (variant === false) {
    const cargo = structuredClone(
      use.shared!.bindings!.find((b) => b.key === "unload")!.cargo!,
    );
    const drum = cargo.find((c) => c.id === "DRUM-02")!;
    drum.actual = drum.expected;
    binding = { key: "unload", cargo };
  } else binding = { key: "lab", minutes: variant === true ? 48 : 600 };
  const next = bindStep(graph, use, def, binding);
  if (typeof next === "string") throw Error(next);
  return next;
}

describe("Receiving through staged handover in editor and assistant", () => {
  it.each(arrivalExamples)(
    "$name · review, reopen and run both inspection outcomes",
    ({ arrivals, name }) => {
      const variant = arrivalVariant(arrivals)!;
      const sample = example(variant);
      const { site, graph } = sample;
      expect(graph.groups.find((g) => g.id === sample.root)?.name).toBe(name);
      const current = editor(site, graph);
      const expected = manual(sample, variant);
      const saved = review(current, current.propose(titles[name]), expected);
      const active = saved.workflows![0].graph;
      const use = graph.groups.filter((g) => g.shared)[
        typeof variant === "boolean" ? 0 : 1
      ];
      const lab = moduleMember(use, "lab")!;
      for (const outcome of ["released", "rejected"]) {
        const options = { seed: 1, forcedOutcomes: { [lab]: outcome } };
        const hand = simulateProcess(site, expected, options);
        const trial = simulateProcess(saved, active, options);
        if (
          outcome === "rejected" &&
          (variant === "competing" ||
            variant === "preparation" ||
            variant === "mixing")
        ) {
          expect(trial.complete).toBe(false);
          expect(trial.issues).toEqual([
            expect.stringContaining("Waiting for additional cargo"),
          ]);
        } else expect(trial.issues).toEqual([]);
        expect(trial).toEqual(hand);
        expect(trial.steps.find((s) => s.blockId === lab)?.outcome).toBe(
          outcome,
        );
        if (variant === "mixing") {
          const ports = stagedCharges(active)!;
          const batch = mixerTrial(
            active,
            trial,
            ports,
            demoMix(saved, ports, 0),
          )!.lots[0];
          expect(batch.start).toBe(582);
          expect(batch.batchEnd).toBe(outcome === "released" ? 698 : undefined);
        }
      }
    },
  );
});

// A single visit with a call-off and an internal transfer exercises every
// parameter family, including local handles, plant references and manifests.
function parameterFixture() {
  const { site, def } = example(false);
  const [gate, dock, other, lift] = def.graph.resources!;
  const cargo = def.graph.blocks.find((b) => b.id === "unload")!.cargo!;
  def.graph.blocks.push(
    {
      id: "feed",
      name: "Feed",
      kind: "activity",
      minutes: 3,
      cargoAction: "supply",
      materialId: cargo[0].materialId,
      demandQuantity: 500,
      carriersPerTrip: 1,
    },
    {
      id: "move",
      name: "Transfer",
      kind: "transport",
      from: gate.id,
      to: dock.id,
      inputRequired: true,
      minutes: 3,
      materialId: cargo[0].materialId,
    },
  );
  def.graph.edges.push(
    { from: "receipt", to: "feed", kind: "control" },
    { from: "feed", to: "move", kind: "material" },
  );
  const material = site.materials![1].id;
  const manifest = [{ ...cargo[0], lot: "R-103" }];
  const cases = {
    from: ["move", other.id, "r3"],
    to: ["move", other.id, "r3"],
    materialId: ["move", material, targetId("material", material)],
    assetId: ["papers", lift.id, "r4"],
    alternatives: ["dock", [other.id], "r3"],
    minutes: ["lab", 54, "54"],
    cargo: ["unload", manifest, cargoValue(manifest)],
    demandQuantity: ["feed", 850.5, "850.5"],
    carriersPerTrip: ["feed", 2, "2"],
    repeatCount: ["clarify", 2, "2"],
  } satisfies { [K in ModuleField]: [string, NonNullable<Binding[K]>, string] };
  const fields = Object.keys(cases) as ModuleField[];
  def.parameters = fields.map((field) => ({ key: cases[field][0], field }));
  const inserted = insertShared(empty, def);
  if (typeof inserted === "string") throw Error(inserted);
  return { site, def, cases, graph: inserted.graph };
}

describe("Local parameters on a linked use", () => {
  it.each(Object.keys(fieldLabels) as ModuleField[])(
    "%s · override, correct, reopen and inherit",
    (field) => {
      const { site, def, cases, graph } = parameterFixture();
      const [key, value, wire] = cases[field];
      const use = graph.groups[0];
      const step = def.graph.blocks.find((b) => b.id === key)!;
      expect(availableFields(step)).toContain(field);
      const expected = bindStep(graph, use, def, { key, [field]: value });
      if (typeof expected === "string") throw Error(expected);
      const change = (current: ReturnType<typeof editor>, input: string) => {
        const process = current.targets.find((t) => t.id === id)!;
        const modules: ModuleDescription[] = JSON.parse(
          process.current,
        ).modules;
        const [p] = modules[0].parameters.find(
          (row) => row[1] === step.name && row[2] === field,
        )!;
        const operations = [
          { op: "module", ref: "g1", fields: [{ key: p, value: input }] },
        ];
        const { changes } = assistantReply(
          {
            reply: "Review this use.",
            questions: [],
            changes: [
              {
                id,
                operations,
                assumption: false,
                reason: "Update one local setting.",
              },
            ],
          },
          current.targets,
        );
        return previewChanges(current.site, current.catalogue, changes);
      };
      const current = editor(site, graph);
      const accepted = review(current, change(current, wire), expected);
      const active = accepted.workflows![0].graph;
      const options = {
        seed: 1,
        forcedOutcomes: { [moduleMember(use, "papers")!]: "missing" },
      };
      const run = simulateProcess(accepted, active, options);
      expect(run.complete).toBe(true);
      expect(run).toEqual(simulateProcess(site, expected, options));
      const reopened = editor(accepted, active);
      const reset = acceptChanges(accepted, change(reopened, "none"));
      expect(reset.workflows![0].graph).toEqual(graph);
    },
  );
});

describe("Discussing a process duration", () => {
  function discuss(
    current: ReturnType<typeof editor>,
    draft: Proposal[],
    message: string,
  ) {
    const { site, catalogue } = current;
    const targets = sharedTargets(catalogue, draft);
    const { changes } = previewReply({
      history: [],
      context: "Processes",
      message,
      targets,
      focus: id,
    });
    return changes.length ? previewChanges(site, catalogue, changes) : [];
  }
  const actions = {
    store: ["Adjust putaway time", 9],
    inspect: ["Adjust inspection time", 23],
    issue: ["Adjust issue time", 10],
    remove: ["Adjust removal time", 10],
    supply: ["Adjust supply time", 10],
    preheat: ["Adjust preheating time", 510],
    weigh: ["Adjust weighing time", 15],
    return: ["Adjust return time", 15],
  } satisfies Record<CargoAction, [string, number]>;
  it.each(Object.keys(actions) as CargoAction[])(
    "edits only the selected %s step and preserves its stock path",
    (action) => {
      const [title, minutes] = actions[action];
      const { site, graph: original } = example(
        usesManifest(action) ? true : "preparation",
      );
      const chosen = original.blocks.find((b) => b.cargoAction === action)!;
      const group = original.groups.find((g) => g.id === chosen.groupId)!;
      // Linked internals can only be edited through their public parameters.
      const graph = group.shared ? detach(original, group) : original;
      if (group.shared)
        expect(
          editor(site, original, chosen.id).starters.map((s) => s.title),
        ).not.toContain(title);
      const current = editor(site, graph, chosen.id);
      const connected = conversationStarters(
        current.site,
        current.targets,
        undefined,
        false,
        "Processes",
      ).find((s) => s.title === title)!;
      expect(connected.message).not.toContain(chosen.name);
      const request = sharedTargets(
        current.catalogue,
        [],
        undefined,
        { modelId, blockId: chosen.id },
        undefined,
        connected.message,
        "Processes",
      );
      const context = JSON.parse(request.find((t) => t.id === id)!.current);
      expect(context.focus).toBe("b" + (graph.blocks.indexOf(chosen) + 1));
      const draft = current.propose(title);
      const { changes } = assistantReply(
        {
          reply: "Compare this duration.",
          questions: [],
          changes: [draft[0].change],
        },
        request,
      );
      const byContract = previewChanges(
        current.site,
        current.catalogue,
        changes,
      );
      const hand = structuredClone(graph);
      const manual = hand.blocks.find((b) => b.id === chosen.id)!;
      manual.minutes = minutes;
      expect(draft[0].process!.graph).toEqual(hand);
      expect(byContract[0].process!.graph).toEqual(hand);
      const next = discuss(current, draft, minutes + 2 + " min");
      manual.minutes += 2;
      const saved = review(current, next, hand);
      const lab = graph.blocks.find((b) => b.cargoAction === "inspect")!;
      const options = {
        forcedOutcomes: {
          [lab.id]: action === "remove" ? "rejected" : "released",
        },
      };
      const trial = simulateProcess(saved, saved.workflows![0].graph, options);
      expect(trial.steps.find((s) => s.blockId === chosen.id)?.state).toBe(
        "done",
      );
      expect(trial).toEqual(simulateProcess(site, hand, options));
      const renamed = structuredClone(current.site);
      const materialId =
        chosen.materialId ??
        graph.blocks.find((b) => b.id === chosen.cargoSource)!.cargo![0]
          .materialId;
      renamed.materials!.find((m) => m.id === materialId)!.name =
        "Another resin";
      expect(() => acceptChanges(renamed, next)).toThrow(/changed/);
    },
  );
  it("uses the duration of the chosen inspection and never interprets a quantity or a trip size as minutes", () => {
    const { site, graph, def } = example("mixing");
    const current = editor(site, graph);
    const pending = current.propose("Delay the second inspection");
    const next = discuss(current, pending, "Lieber 560 min");
    const visit = graph.groups.filter((g) => g.shared)[1];
    const hand = bindStep(graph, visit, def, { key: "lab", minutes: 560 });
    expect(acceptChanges(current.site, next).workflows![0].graph).toEqual(hand);
    expect(
      discuss(current, current.propose("Try larger trips"), "2 min"),
    ).toEqual([]);
    const demand = example("demand");
    const order = editor(demand.site, demand.graph);
    expect(
      discuss(order, order.propose("Try a smaller order"), "20 min"),
    ).toEqual([]);
  });
  it("keeps a stock prompt bound to its workflow, block and original duration even for identical names", () => {
    const { site, graph } = example("preparation");
    const [a, b] = graph.blocks.filter((step) => step.cargoAction === "weigh");
    b.name = a.name;
    b.minutes = a.minutes;
    const back = graph.blocks.find((step) => step.cargoAction === "return")!;
    const connected = (blockId: string, modelId = "first") => {
      const plant = {
        ...site,
        workflows: [{ id: modelId, name: "Same process", graph }],
      };
      const targets = sharedTargets(assistantTargets(plant), [], undefined, {
        modelId,
        blockId,
      });
      return conversationStarters(
        plant,
        targets,
        undefined,
        false,
        "Processes",
      );
    };
    const starters = connected(a.id);
    const chosen = starters.find((s) => s.stockSelection)!;
    expect(chosen.message).not.toContain(a.id);
    expect(staleStockStarter(chosen.stockSelection, connected(a.id))).toBe(
      false,
    );
    for (const next of [
      connected(b.id),
      connected(back.id),
      connected(a.id, "second"),
    ]) {
      expect(next.some((s) => s.message === chosen.message)).toBe(true);
      expect(staleStockStarter(chosen.stockSelection, next)).toBe(true);
    }
    a.minutes = 17;
    expect(staleStockStarter(chosen.stockSelection, connected(a.id))).toBe(
      true,
    );
    expect(staleStockStarter(chosen.stockSelection, [])).toBe(true);
    expect(staleStockStarter(undefined, [])).toBe(false);
  });
  it("requires the selected activity and its current duration when sending a preparation example", () => {
    const { site, graph } = example("mixing");
    const [a, b] = graph.blocks.filter((step) => step.cargoAction === "weigh");
    const message =
      "Ändere den gewählten Schritt „" + a.name + "“ von 10 min auf 12 min.";
    const run = (blockId?: string) =>
      previewReply({
        history: [],
        context: "Processes",
        message,
        targets: editor(site, graph, blockId).targets,
      });
    expect(run(a.id).changes).toHaveLength(1);
    expect(() => run(b.id)).toThrow(/original stock action/);
    expect(() => run()).toThrow(/original stock action/);
    a.minutes = 13;
    expect(() => run(a.id)).toThrow(/original stock action/);
  });
});
