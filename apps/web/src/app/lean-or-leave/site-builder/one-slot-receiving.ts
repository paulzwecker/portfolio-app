import type { ProcessComponent, ProcessBlock } from "./process-v7";
import type { CargoUnit } from "./process-cargo";

// Specialise a fresh copy of the visit using only ordinary library settings.
// The fixed times make the single-slot counterexample reproducible in any trial.
export function palletLoad(pack: CargoUnit): CargoUnit[] {
  return [1, 2, 3].flatMap((p) =>
    [1, 2].map((n) => ({
      ...pack,
      id: pack.id + "-" + p + "-" + n,
      carrierId: "PAL-" + p,
    })),
  );
}

export function oneSlotReceiving(def: ProcessComponent) {
  const { graph } = def;
  const step = (key: string) => graph.blocks.find((b) => b.id === key)!;
  const put = step("putaway");
  const lift = step("unload").assetId!;
  const resources = graph.resources!.filter(
    (r) =>
      r.id === put.to ||
      graph.blocks.some((b) => b !== put && b.assetId === r.id),
  );
  resources.find((r) => r.id === put.to)!.capacity = 1;
  resources.find((r) => r.id === lift)!.name = "Shared forklift";
  graph.resources = resources;
  delete step("dock").maxMinutes;
  delete step("unload").maxMinutes;
  step("lab").minutes = 18;
  put.assetId = lift;
  // The handover confirms physical completion. A separate hold on the
  // rejection branch prevents the weekly order from releasing this lot.
  step("receipt").name = "All pallets handled";

  const transfer: ProcessBlock = {
    id: "issue",
    name: "Supply production",
    kind: "activity",
    owner: "Warehouse",
    assetId: lift,
    minutes: 5,
    people: 1,
    cargoAction: "issue",
    cargoSource: "unload",
    carriersPerTrip: 1,
  };
  graph.blocks.push(
    {
      id: "returns",
      name: "Move empty pallets",
      kind: "activity",
      assetId: lift,
      owner: "Warehouse",
      people: 1,
      minutes: 3,
      repeatCount: 2,
    },
    { id: "quality", name: "Lab result", kind: "decision" },
    { id: "rejected", name: "Rejected lot removed", kind: "event", hold: true },
    transfer,
    {
      ...transfer,
      id: "remove",
      name: "Collect rejected pallets",
      cargoAction: "remove",
    },
  );
  graph.edges = graph.edges.filter((e) => e.from !== "lab");
  graph.edges.push(
    { from: "complete", to: "returns", kind: "control" },
    { from: "returns", to: "receipt", kind: "control" },
    { from: "lab", to: "quality", kind: "information" },
    { from: "quality", to: "issue", kind: "control", when: "released" },
    { from: "quality", to: "remove", kind: "control", when: "rejected" },
    { from: "issue", to: "receipt", kind: "control" },
    { from: "remove", to: "rejected", kind: "control" },
    { from: "rejected", to: "receipt", kind: "control" },
  );
  def.parameters!.push(
    { key: "returns", field: "minutes" },
    { key: "returns", field: "repeatCount" },
    { key: "issue", field: "minutes" },
    { key: "issue", field: "carriersPerTrip" },
    { key: "remove", field: "minutes" },
    { key: "remove", field: "carriersPerTrip" },
  );
  return def;
}
