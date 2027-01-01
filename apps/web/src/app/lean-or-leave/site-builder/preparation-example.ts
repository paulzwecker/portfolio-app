import { uid } from "./model";
import type {
  ProcessComponent,
  ProcessGraph,
  ProcessBlock,
} from "./process-v7";

// The two materials may travel independently. Heating can overlap the
// second inspection. Dispensing requires both ingredients at the station.
export function withPreparation(
  graph: ProcessGraph,
  def: ProcessComponent,
  groupId: string,
  resin: string,
  filler: string,
  staged = false,
): ProcessGraph {
  const lift = def.graph.blocks.find((b) => b.id === "unload")!.assetId!;
  const store = def.graph.blocks.find((b) => b.id === "putaway")!.to!;
  const parent = graph.groups.find((g) => g.id === groupId)?.parentId;
  const staging = uid(),
    oven = uid(),
    scale = uid(),
    mixer = uid();
  const request = uid(),
    a = uid(),
    b = uid(),
    heat = uid(),
    weighA = uid(),
    weighB = uid(),
    back = uid(),
    ready = uid(),
    mix = uid();
  const supply = {
    groupId,
    kind: "activity",
    minutes: 5,
    people: 1,
    owner: "Warehouse",
    assetId: lift,
    to: staging,
    cargoAction: "supply",
    carriersPerTrip: 1,
  } as const;
  const weigh = {
    groupId,
    kind: "activity",
    owner: "Warehouse",
    people: 1,
    assetId: scale,
    cargoAction: "weigh",
    inputRequired: true,
  } as const;
  const steps: ProcessBlock[] = [
    {
      id: request,
      groupId,
      name: "Scheduled call-off",
      kind: "activity",
      minutes: 60,
    },
    {
      ...supply,
      id: a,
      name: "Supply ingredient A",
      materialId: resin,
      demandQuantity: 405,
    },
    {
      ...supply,
      id: b,
      name: "Supply ingredient B",
      materialId: filler,
      demandQuantity: 80,
    },
    {
      id: heat,
      groupId,
      kind: "activity",
      name: "Preheat ingredient A",
      minutes: 480,
      owner: "Production",
      assetId: oven,
      materialId: resin,
      cargoAction: "preheat",
      inputRequired: true,
    },
    {
      ...weigh,
      id: weighA,
      name: "Weigh ingredient A",
      materialId: resin,
      minutes: 10,
    },
    {
      ...weigh,
      id: weighB,
      name: "Weigh ingredient B",
      materialId: filler,
      minutes: 5,
    },
    {
      id: back,
      groupId,
      kind: "activity",
      name: "Return remaining A",
      minutes: 10,
      owner: "Warehouse",
      people: 1,
      assetId: lift,
      materialId: resin,
      to: store,
      cargoAction: "return",
      inputRequired: true,
    },
  ];
  const common: ProcessGraph = {
    ...graph,
    resources: [
      ...(graph.resources ?? []),
      { id: staging, name: "Preparation staging", capacity: 3 },
      { id: oven, name: "Preheating oven", capacity: 1 },
      { id: scale, name: "Dispensing scale", capacity: 1 },
    ],
    blocks: [...graph.blocks, ...steps],
    edges: [
      ...graph.edges,
      { from: request, to: a, kind: "control" },
      { from: request, to: b, kind: "control" },
      { from: a, to: heat, kind: "material" },
      { from: heat, to: weighA, kind: "material" },
      { from: b, to: weighB, kind: "material" },
      { from: weighA, to: back, kind: "material" },
    ],
  };
  if (staged) {
    // The recipe owns the machine. Keep one physical release per portion
    // so the weekly calendar can wait at the corresponding addition.
    for (const [weigh, name] of [
      [weighA, "Release A to mixer"],
      [weighB, "Release B to mixer"],
    ]) {
      const id = uid();
      common.blocks.push({
        id,
        groupId,
        name,
        kind: "event",
        inputRequired: true,
      });
      common.edges.push({ from: weigh, to: id, kind: "material" });
    }
    return common;
  }
  common.resources!.push({ id: mixer, name: "Demo mixer", capacity: 1 });
  common.blocks.push(
    { id: ready, groupId, kind: "join", name: "Ingredients weighed" },
    {
      id: mix,
      groupId: parent,
      kind: "activity",
      name: "Mix batch",
      owner: "Production",
      minutes: 30,
      assetId: mixer,
      inputRequired: true,
    },
  );
  common.edges.push(
    { from: b, to: weighA, kind: "control" },
    { from: weighA, to: weighB, kind: "control" },
    { from: weighA, to: ready, kind: "material" },
    { from: weighB, to: ready, kind: "material" },
    { from: ready, to: mix, kind: "material" },
  );
  return common;
}
