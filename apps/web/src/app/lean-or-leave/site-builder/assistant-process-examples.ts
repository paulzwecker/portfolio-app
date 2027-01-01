import { isCargoAction, type CargoAction } from "./cargo-stock";
import type { CargoUnit } from "./process-cargo";
import type { ModuleDescription } from "@/app/api/lean-or-leave/assistant-contract";
import type { ProcessGraph } from "./process-v7";
import type {
  ChatTarget,
  GraphOperation,
  ProcessChange,
} from "./assistant-types";

// Disconnected examples only. Find the anchors in the supplied, current
// process exactly as a connected chat must do. Never assume a block index.
type Summary = {
  focus?: string;
  modules?: ModuleDescription[];
  blocks: [
    string,
    string,
    string,
    string | null,
    {
      minutes?: number;
      maxMinutes?: number;
      asset?: string;
      alternatives?: string[];
      cargo?: CargoUnit[];
      cargoAction?: CargoAction;
      demandQuantity?: number;
      locked?: boolean;
      cargoSource?: string;
      carriersPerTrip?: number;
      role?: string;
      material?: string;
      to?: string;
    },
  ][];
  edges: [string, string, string, string, string | null, object][];
};
function op(
  op: GraphOperation["op"],
  ref: string,
  fields: Record<string, string>,
): GraphOperation {
  return {
    op,
    ref,
    fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
  };
}
export function localProcess(
  targets: ChatTarget[],
  minutes: string,
  receipt: boolean,
): ProcessChange {
  const routes = targets
    .filter((t) => t.kind === "process")
    .map((t) => ({ t, graph: JSON.parse(t.current) as Summary }))
    .filter(({ graph }) =>
      graph.blocks.some(
        ([, name, , , b]) =>
          name === "Make resin" && b.asset === "equipment:M2",
      ),
    );
  if (routes.length !== 1)
    throw Error(
      "Open the Boreal process on M2, or return to the plant map for this example.",
    );
  const { t, graph } = routes[0];
  if (t.pending)
    throw Error(
      "Review the current process or use Discuss to adjust it first.",
    );
  function find(name: string) {
    const matches = graph.blocks.filter((b) => b[1] === name);
    if (matches.length !== 1)
      throw Error(
        "This example needs a unique “" + name + "” step in the M2 process.",
      );
    return matches[0];
  }
  const mix = find("Make resin");
  if (!receipt) {
    const inputs = graph.edges.filter((e) => e[2] === mix[0]);
    if (
      inputs.length !== 1 ||
      graph.blocks.some((b) => b[1] === "Verify lot identity")
    )
      throw Error("Review the existing checks and connections at M2 first.");
    return {
      id: t.id,
      reason: "Verify the staged lot before charging M2.",
      assumption: false,
      operations: [
        op("insert", "B1", {
          edge: inputs[0][0],
          kind: "activity",
          name: "Verify lot identity",
          minutes,
          people: "1",
          owner: "Production",
          skill: "equipment:M2",
          ...(mix[3] ? { group: mix[3] } : {}),
        }),
      ],
    };
  }
  if (graph.blocks.some((b) => b[4].role === "receipt"))
    throw Error(
      "This process already has a goods receipt. Review it before adding another one.",
    );
  const material = graph.blocks.find(
    ([, name, , , b]) => name === "Stage directly" && b.to === "equipment:M2",
  )?.[4].material;
  if (!material || !targets.some((o) => o.id === material))
    throw Error("Check the material supplied to M2 in this process.");
  const block = (
    ref: string,
    name: string,
    kind: string,
    role: string,
    props: Record<string, string> = {},
  ) =>
    op("block", ref, {
      name,
      kind,
      group: "G1",
      ...(role ? { role } : {}),
      ...props,
    });
  let count = 0;
  const edge = (from: string, to: string, kind = "control", when?: string) =>
    op("edge", "E" + ++count, { from, to, kind, ...(when ? { when } : {}) });
  return {
    id: t.id,
    assumption: true,
    reason:
      "One scheduled delivery with a 60 min wait. Lab defaults are illustrative. Picking requires both a released order and approved stock.",
    operations: [
      block("B1", "Goods receipt", "activity", "receipt", {
        minutes,
        material,
      }),
      block("B2", "Take sample", "activity", "sample"),
      block("B3", "Check incoming lot", "activity", "laboratory"),
      block("B4", "Inspection result", "decision", ""),
      block("B5", "Release stock", "message", "release"),
      block("B6", "Quarantine lot", "message", "quarantine"),
      block("B7", "Put away approved stock", "activity", "putaway", {
        material,
      }),
      block("B8", "Call off approved material", "event", "released"),
      block("B9", "Pick for M2", "activity", "pick", { material }),
      block("B10", "Material ready for M2", "event", "ready"),
      block("B11", "Wait for scheduled delivery", "wait", "await", {
        minutes: "60",
      }),
      op("group", "G1", { name: "Incoming material · M2" }),
      edge(find("Order scheduled")[0], "B11", "information"),
      edge("B11", "B1"),
      edge("B1", "B2", "material"),
      edge("B2", "B3", "material"),
      edge("B3", "B4", "information"),
      edge("B4", "B5", "control", "passed"),
      edge("B4", "B6", "control", "failed"),
      edge("B4", "B3", "control", "inconclusive"),
      edge("B5", "B7", "information"),
      edge("B7", "B8", "material"),
      edge(find("Order released")[0], "B8", "information"),
      edge("B8", "B9", "information"),
      edge("B9", "B10", "material"),
      edge("B10", find("Request raw material")[0], "information"),
      edge("B10", find("Mixer and material ready")[0]),
    ],
  };
}

// Offer the disconnected example only for the material actually staged for M2.
// A connected discussion always opens with the user's editable question.
export function previewCheckPrompt(graph: ProcessGraph, rule: string) {
  if (graph.blocks.some((b) => b.flowRole === "receipt")) return;
  if (
    graph.blocks.some(
      (b) =>
        b.kind === "transport" &&
        b.to === "M2" &&
        b.materialId &&
        rule === "receipt:" + b.materialId,
    )
  )
    return "Add goods receipt to M2 with 10 minutes for receiving.";
}

// Resolve the selected module member against the same scoped catalogue that
// the connected assistant receives. The suggestion names the use explicitly.
function parameterExamples(
  targets: ChatTarget[],
  parameter: "alternatives" | "minutes" | "cargo" | "carriersPerTrip",
) {
  return targets.flatMap((t) => {
    if (t.kind !== "process" || t.pending) return [];
    const graph = JSON.parse(t.current) as Summary;
    const byId = new Map(graph.blocks.map((b) => [b[0], b[4]]));
    return (graph.modules ?? []).flatMap((def) =>
      Object.entries(def.uses).flatMap(([ref, ids], n) =>
        def.parameters.flatMap(([p, name, field], i) => {
          if (field !== parameter) return [];
          const step = byId.get(ids[i]);
          const cargo = step?.cargo;
          const short = cargo?.find(
            (u) =>
              u.actual !== undefined &&
              u.actual > 0 &&
              u.actual < u.expected &&
              !u.damaged,
          );
          if (
            (field === "minutes" && step?.maxMinutes !== undefined) ||
            (field === "cargo" && (!short || /[“”]/.test(short.id))) ||
            (field === "alternatives" && !step?.alternatives?.length) ||
            (field === "carriersPerTrip" &&
              (step?.cargoAction !== "store" ||
                step.carriersPerTrip !== 1 ||
                new Set(
                  byId
                    .get(step.cargoSource ?? "")
                    ?.cargo?.filter((u) => (u.actual ?? u.expected) > 0)
                    .map((u) => u.carrierId.trim()),
                ).size < 2)) ||
            !name ||
            /[“”]/.test(name + def.name) ||
            def.parameters.filter((row) => row[1] === name && row[2] === field)
              .length !== 1
          )
            return [];
          const minutes = step?.minutes ?? 0;
          return [
            {
              id: t.id,
              ref,
              p,
              name,
              short,
              cargo,
              moduleName: def.name,
              use: n + 1,
              minutes,
              inspection: step?.cargoAction === "inspect",
              preparing: graph.blocks.some(
                (row) => row[4].cargoAction === "preheat",
              ),
              focused: ids[i] === graph.focus,
            },
          ];
        }),
      ),
    );
  });
}

export function cargoExamples(targets: ChatTarget[]) {
  const materials = new Set(
    targets
      .filter((t) => t.kind === "object" && t.id.startsWith("material:"))
      .map((t) => t.id),
  );
  return parameterExamples(targets, "cargo").flatMap((item) => {
    const { cargo, short } = item;
    if (!cargo || !short || cargo.some((u) => !materials.has(u.materialId)))
      return [];
    const next = cargo.map((u) =>
      u === short ? { ...u, actual: u.expected } : u,
    );
    const operations = [
      op("module", item.ref, { [item.p]: JSON.stringify(next) }),
    ];
    return JSON.stringify(operations).length <= 32000
      ? [{ ...item, short, operations }]
      : [];
  });
}

export function previewCargoCorrection(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(
      /^Set the actual quantity of “([^“”]+)” to the expected amount for “([^“”]+)” in use (\d+) of “([^“”]+)”$/i,
    ) ??
    text.match(
      /^Setze die Istmenge von „([^„“]+)“ auf die Sollmenge für „([^„“]+)“ in Verwendung (\d+) von „([^„“]+)“$/i,
    );
  if (!request) return;
  const [, unit, step, index, definition] = request;
  const matches = cargoExamples(targets).filter(
    (v) =>
      v.name === step &&
      v.use === Number(index) &&
      v.moduleName === definition &&
      v.short.id === unit,
  );
  if (matches.length !== 1)
    throw Error("Choose one unit with a short delivery on a linked use.");
  const { id, short, operations } = matches[0];
  return {
    id,
    reason:
      "Change " +
      short.id +
      " from " +
      short.actual +
      " to " +
      short.expected +
      " " +
      short.unit +
      " on this linked use only.",
    assumption: false,
    operations,
  };
}

export const durationExamples = (targets: ChatTarget[]) =>
  parameterExamples(targets, "minutes");
export const largerTripExamples = (targets: ChatTarget[]) =>
  parameterExamples(targets, "carriersPerTrip");

// Only offer the offline comparison for a scheduled input to a consumer
// whose staging area also serves another order. Resolve every ID from the
// current graph again when the user sends the suggestion.
export function earlierStarts(targets: ChatTarget[]) {
  return targets.flatMap((t) => {
    if (t.kind !== "process" || t.pending) return [];
    const { blocks, edges } = JSON.parse(t.current) as Summary;
    const supplies = blocks.filter(
      ([, , , , b]) => b.cargoAction === "supply" && b.to,
    );
    const shared = new Set(
      supplies
        .filter(([id, , , , b]) =>
          supplies.some(([other, , , , c]) => other !== id && b.to === c.to),
        )
        .map(([id]) => id),
    );
    if (!shared.size) return [];
    const consumers = new Set(
      edges
        .filter(([, from, , kind]) => shared.has(from) && kind === "material")
        .map(([, , to]) => to),
    );
    return blocks.flatMap(([ref, name, kind, , b]) =>
      kind === "activity" &&
      !b.locked &&
      b.minutes === 140 &&
      b.maxMinutes === undefined &&
      !/[“”]/.test(name) &&
      !edges.some(([, , to]) => to === ref) &&
      edges.some(
        ([, from, to, edge]) =>
          from === ref && edge === "control" && consumers.has(to),
      )
        ? [{ id: t.id, ref, name }]
        : [],
    );
  });
}

export function previewEarlierStart(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(/^Move “([^“”]+)” from 140 min to 100 min$/i) ??
    text.match(/^Ziehe „([^„“]+)“ von 140 min auf 100 min vor$/i);
  if (!request) return;
  const choices = earlierStarts(targets).filter((v) => v.name === request[1]);
  if (choices.length !== 1)
    throw Error("Choose one scheduled start at 140 min with shared staging.");
  const { id, ref } = choices[0];
  return {
    id,
    reason:
      "Move this start to minute 100 and check when the staging slots become available to the other order.",
    assumption: false,
    operations: [op("block", ref, { minutes: "100" })],
  };
}

// Keep the offline example tied to the user's visible material and units.
// An order can have any name, but a duplicate label is ambiguous in chat.
export function smallerOrders(targets: ChatTarget[]) {
  return targets.flatMap((t) => {
    if (t.kind !== "process" || t.pending) return [];
    const graph = JSON.parse(t.current) as Summary;
    return graph.blocks.flatMap(([ref, name, , , b]) => {
      if (
        b.locked ||
        b.cargoAction !== "supply" ||
        b.demandQuantity !== 1200 ||
        !b.material ||
        /[“”]/.test(name)
      )
        return [];
      const packs = graph.blocks
        .flatMap((row) => row[4].cargo ?? [])
        .filter((u) => u.materialId === b.material);
      return packs.length && packs.every((u) => u.unit === "kg")
        ? [{ id: t.id, ref, name }]
        : [];
    });
  });
}

export function previewSmallerOrder(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(
      /^Try a minimum of 800 kg for “([^“”]+)” instead of 1200 kg$/i,
    ) ??
    text.match(
      /^Teste einen Mindestbedarf von 800 kg für „([^„“]+)“ statt 1200 kg$/i,
    );
  if (!request) return;
  const orders = smallerOrders(targets).filter((o) => o.name === request[1]);
  if (orders.length !== 1)
    throw Error("Select one editable production request for 1200 kg.");
  const { id, ref } = orders[0];
  return {
    id,
    reason:
      "Compare 800 kg with the current 1200 kg minimum. Keep the delivery times, inspections and trip size unchanged.",
    assumption: false,
    operations: [op("block", ref, { demandQuantity: "800" })],
  };
}

export function previewLargerTrip(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(
      /^Try up to 2 carriers per trip for “([^“”]+)” in use (\d+) of “([^“”]+)”$/i,
    ) ??
    text.match(
      /^Teste bis zu 2 Ladungsträger pro Fahrt für „([^„“]+)“ in Verwendung (\d+) von „([^„“]+)“$/i,
    );
  if (!request) return;
  const [, step, index, definition] = request;
  const choices = largerTripExamples(targets).filter(
    (v) =>
      v.name === step && v.use === Number(index) && v.moduleName === definition,
  );
  if (choices.length !== 1)
    throw Error(
      "Choose one linked use that stores several carriers one at a time.",
    );
  const { id, ref, p } = choices[0];
  return {
    id,
    reason:
      "Compare up to two carriers per trip on this use. The duration applies to each trip, including the last partial load.",
    assumption: false,
    operations: [op("module", ref, { [p]: "2" })],
  };
}

export const alternativeExamples = (targets: ChatTarget[]) =>
  parameterExamples(targets, "alternatives");

// Compare the same workflow with the fallback removed. Do not invent a
// substitute asset or assume a truck fits an unconfirmed dock.
export function previewPreferredOnly(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(
      /^Use only the preferred resource for “([^“”]+)” in use (\d+) of “([^“”]+)”$/i,
    ) ??
    text.match(
      /^Nutze nur die bevorzugte Ressource für „([^„“]+)“ in Verwendung (\d+) von „([^„“]+)“$/i,
    );
  if (!request) return;
  const [, step, index, definition] = request;
  const choices = alternativeExamples(targets).filter(
    (v) =>
      v.name === step && v.use === Number(index) && v.moduleName === definition,
  );
  if (choices.length !== 1)
    throw Error("Choose one linked use with existing alternatives.");
  const { id, ref, p } = choices[0];
  return {
    id,
    reason:
      "Wait for the preferred resource on this use even if an alternative is free.",
    assumption: false,
    operations: [op("module", ref, { [p]: "empty" })],
  };
}

export function previewModuleDuration(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(
      /^Set “([^“”]+)” to (\d+) min for use (\d+) of “([^“”]+)” only$/i,
    ) ??
    text.match(
      /^Setze „([^„“]+)“ auf (\d+) min für Verwendung (\d+) von „([^„“]+)“$/i,
    );
  if (!request) return;
  const [, step, minutes, index, definition] = request;
  const choices = durationExamples(targets).filter(
    (v) =>
      v.name === step && v.use === Number(index) && v.moduleName === definition,
  );
  if (choices.length !== 1)
    throw Error("Choose one exposed duration and the exact linked use.");
  const { id, ref, p, inspection } = choices[0];
  return {
    id,
    reason: inspection
      ? "Change the quality check for this use. Compare stored and available quantities during the test."
      : "Update this duration on one linked use only.",
    assumption: false,
    operations: [op("module", ref, { [p]: minutes })],
  };
}

// A duration is local to the selected activity. Never infer a different
// weighing or change the plant-wide preheating policy from a step name.
export function stockDurationExample(targets: ChatTarget[]) {
  for (const target of targets) {
    if (target.kind !== "process" || target.pending) continue;
    const graph = JSON.parse(target.current) as Summary;
    const row = graph.blocks.find(([ref]) => ref === graph.focus);
    if (!row) continue;
    const [ref, name, , , step] = row;
    if (
      !isCargoAction(step.cargoAction) ||
      step.locked ||
      !step.minutes ||
      step.maxMinutes !== undefined ||
      !name ||
      /[“”]/.test(name)
    )
      continue;
    return {
      id: target.id,
      ref,
      name,
      minutes: step.minutes,
      action: step.cargoAction,
    };
  }
}

export function previewStockDuration(
  text: string,
  targets: ChatTarget[],
): ProcessChange | undefined {
  const request =
    text.match(
      /^Change the selected step “([^“”]+)” from (\d+) min to (\d+) min$/i,
    ) ??
    text.match(
      /^Ändere den gewählten Schritt „([^„“]+)“ von (\d+) min auf (\d+) min$/i,
    );
  if (!request) return;
  const step = stockDurationExample(targets);
  if (!step || step.name !== request[1] || step.minutes !== Number(request[2]))
    throw Error(
      "Select the original stock action and check its current duration.",
    );
  return {
    id: step.id,
    assumption: false,
    reason:
      "Compare the timing of this stock action. The material request and quantities stay the same.",
    operations: [op("block", step.ref, { minutes: request[3] })],
  };
}

// A p handle can also represent a material, quantity or manifest. Resolve
// the parameter on the exact linked use before accepting a reply in minutes.
export function revisedProcessDuration(target: ChatTarget, minutes: string) {
  const operations: GraphOperation[] = JSON.parse(target.pending!);
  const { modules } = JSON.parse(target.current) as Summary;
  const first =
    operations.find((o) => o.ref === "B1") ??
    (operations.length === 1 ? operations[0] : undefined);
  if (!first) return;
  const entry =
    first.op === "module"
      ? modules?.find(
          (m) =>
            m.uses[first.ref] ||
            m.ref === first.fields.find((f) => f.key === "module")?.value,
        )
      : undefined;
  const durations = first.fields.filter(
    (f) =>
      f.key === "minutes" ||
      entry?.parameters.some(
        ([key, , field]) => key === f.key && field === "minutes",
      ),
  );
  if (durations.length !== 1) return;
  durations[0].value = minutes;
  return operations;
}
