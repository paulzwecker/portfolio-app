import { uid } from "./model";
import type { ProcessComponent, ProcessGraph } from "./process-v7";
import type { CargoUnit } from "./process-cargo";
import { palletLoad } from "./one-slot-receiving";

// Reuse the same carrier labels in two deliveries. The source visit, not
// a label painted on a pallet, determines which inspection covers it.
export function incomingLoad(pack: CargoUnit, visit: number) {
  return palletLoad(pack)
    .slice(0, 4)
    .map((row) => ({ ...row, lot: "A-" + (401 + visit) }));
}

// Ordinary linked visits share a dock, a lift, a test station and two slots.
// Keep the clock predictable in a new example. Users can vary any duration.
export function receivingVisit(def: ProcessComponent) {
  const { graph } = def;
  const step = (id: string) => graph.blocks.find((b) => b.id === id)!;
  // A refused truck contributes no material. It cannot quarantine another
  // supplier's approved load or delay a batch that is already fully served.
  delete step("declined").hold;
  delete step("cancelled").hold;
  const lift = step("unload").assetId!;
  const store = step("putaway").to!;
  graph.resources = graph.resources!.filter(
    (r) =>
      r.id === store ||
      [lift, step("dock").assetId, step("papers").assetId].includes(r.id),
  );
  graph.resources.find((r) => r.id === store)!.capacity = 2;
  graph.resources.find((r) => r.id === lift)!.name = "Shared forklift";
  const station = uid();
  graph.resources.push({
    id: station,
    name: "Incoming test station",
    capacity: 1,
  });
  delete step("dock").maxMinutes;
  delete step("unload").maxMinutes;
  step("putaway").assetId = lift;
  Object.assign(step("lab"), { assetId: station, minutes: 45 });
  graph.blocks.push(
    { id: "disposition", kind: "decision", name: "Inspection result" },
    { id: "accepted", kind: "event", name: "Inspection passed" },
    {
      id: "collect",
      kind: "activity",
      name: "Arrange collection",
      minutes: 12,
    },
    {
      id: "remove",
      kind: "activity",
      name: "Collect rejected pallets",
      minutes: 5,
      assetId: lift,
      people: 1,
      owner: "Warehouse",
      cargoSource: "unload",
      cargoAction: "remove",
      carriersPerTrip: 1,
    },
  );
  graph.edges = graph.edges.filter((e) => e.from !== "lab");
  graph.edges.push(
    { from: "lab", to: "disposition", kind: "information" },
    { from: "disposition", to: "accepted", kind: "control", when: "released" },
    { from: "disposition", to: "collect", kind: "control", when: "rejected" },
    { from: "collect", to: "remove", kind: "control" },
    { from: "accepted", to: "receipt", kind: "information" },
    { from: "remove", to: "receipt", kind: "control" },
  );
  def.parameters!.push(
    { key: "collect", field: "minutes" },
    { key: "remove", field: "minutes" },
    { key: "lab", field: "assetId" },
  );
  return def;
}

// Production has two independent prerequisites. The planned slot is fixed,
// and the last physical delivery determines when the order is ready.
export function withDemand(
  graph: ProcessGraph,
  def: ProcessComponent,
  groupId: string,
  materialId: string,
  competing = false,
) {
  const lift = def.graph.blocks.find((b) => b.id === "unload")!.assetId!;
  const parent = graph.groups.find((g) => g.id === groupId)?.parentId;
  const staging = competing ? uid() : undefined;
  const resources = [...(graph.resources ?? [])];
  const result: ProcessGraph = {
    ...graph,
    resources,
    blocks: [...graph.blocks],
    edges: [...graph.edges],
  };
  if (staging)
    resources.push({ id: staging, name: "Mixer staging", capacity: 2 });
  // Each consumer has a separate mixer outside the receiving group. A
  // weekly order can use the same material output in place of its demo mixer.
  const orders = competing
    ? [
        { suffix: " A", requestAt: 60, startAt: 140, demandQuantity: 800 },
        { suffix: " B", requestAt: 95, startAt: 100, demandQuantity: 800 },
      ]
    : [{ suffix: "", requestAt: 60, startAt: 100, demandQuantity: 1200 }];
  for (const { suffix, requestAt, startAt, demandQuantity } of orders) {
    const request = uid(),
      supply = uid(),
      slot = uid(),
      mix = uid(),
      mixer = uid(),
      finished = uid();
    resources.push({ id: mixer, name: "Demo mixer" + suffix, capacity: 1 });
    result.blocks.push(
      {
        id: request,
        groupId,
        kind: "activity",
        minutes: requestAt,
        name: "Scheduled call-off" + suffix,
      },
      {
        id: supply,
        groupId,
        kind: "activity",
        name: "Supply mixing order" + suffix,
        minutes: 5,
        people: 1,
        owner: "Warehouse",
        assetId: lift,
        materialId,
        cargoAction: "supply",
        demandQuantity,
        ...(staging && { to: staging }),
        carriersPerTrip: 1,
      },
      {
        id: slot,
        groupId: parent,
        kind: "activity",
        name: "Planned mixing start" + suffix,
        minutes: startAt,
      },
      {
        id: mix,
        groupId: parent,
        kind: "activity",
        name: "Mix batch" + suffix,
        minutes: 30,
        owner: "Production",
        assetId: mixer,
        inputRequired: true,
        materialId,
      },
      {
        id: finished,
        groupId: parent,
        kind: "event",
        name: "Mixing order complete" + suffix,
      },
    );
    result.edges.push(
      { from: request, to: supply, kind: "control" },
      { from: supply, to: mix, kind: "material" },
      { from: slot, to: mix, kind: "control" },
      { from: mix, to: finished, kind: "control" },
    );
  }
  return result;
}
