import type { Asset, Flow, Material, Product, Recipe, Step } from "./model";
import { drumPacking, mouldPacking } from "./packaging";
import { exampleSample } from "./sample-plan";

// One row per coating grade. Rates are fixed so that resetting the example
// reproduces the exact same week. Both sides use the same grade and batch.
const grades = [
  // Resin, grade, kg per side, film by line, tape by fibre, slitting by fibre on S1.
  ["h1", "a", 40, [25, 24], [12, 11], [28, 25]],
  ["h1", "b", 50, [22, 23], [10, 12], [24, 27]],
  ["h2", "a", 48, [24, 22], [11, 10], [26, 22]],
  ["h2", "b", 60, [20, 21], [9, 11], [21, 23]],
  ["h3", "a", 55, [23, 20], [10, 9], [20, 18]],
  ["h3", "b", 65, [10, 10], [8, 9], [14, 16]],
] as const;

// Component shares in percent. Each batch specifies mass (kg) and cycle (h).
const systems = {
  h1: {
    name: "Comet",
    base: 78,
    additive: 3,
    batches: { M1: [200, 7], M2: [250, 7], M3: [1000, 13] },
  },
  h2: {
    name: "Boreal",
    base: 76,
    additive: 4,
    batches: { M1: [240, 8], M2: [275, 8], M3: [1000, 14] },
  },
  h3: {
    name: "Eclipse",
    base: 74,
    additive: 5,
    batches: { M1: [280, 9], M2: [300, 9], M3: [1000, 16] },
  },
  h4: { name: "Titan", base: 80, additive: 2, batches: { M3: [1000, 17] } },
};
type Resin = keyof typeof systems;

function move(
  from: string,
  to: string,
  materialId: string,
  name: string,
  minutes: number,
  method: "direct" | "jit" | "kanban" = "direct",
): Flow {
  return {
    id: [from, to, materialId].join("-"),
    kind: "material",
    from: { assetId: from },
    to: { assetId: to },
    materialId,
    name,
    minutes,
    method,
    people: 1,
  };
}

function sampling(measurement: number) {
  return {
    ...exampleSample("lab"),
    recipients: "Lab and shift supervisor",
    measurement,
    notification: 5,
    feedbackChannel: "digital" as const,
  };
}

function rollPhases(
  length: number,
  speed: number,
  setup: number,
  clean: number,
) {
  return [
    { name: "Setup", minutes: setup },
    { name: "Production", minutes: length / speed },
    { name: "Cleaning", minutes: clean },
  ];
}

// The process templates use the first qualified machine. Each machine also
// receives its own editable recipe snapshot with its actual batch or rate.
export function campusProgram(assets: Asset[]) {
  const materials: Material[] = [];
  const products: Product[] = [];
  function material(
    id: string,
    name: string,
    container: string,
    quantity: number,
    unit: string,
    storage: string,
    frozen = false,
  ) {
    materials.push({
      id,
      name,
      container,
      quantity,
      unit,
      storage,
      hazards: [],
      warm: 0,
      thaw: frozen ? 18 : 0,
      ...(frozen ? { outtime: 100 } : {}),
    });
  }
  function web(
    id: string,
    name: string,
    length: number,
    storage = "Direct or freezer",
  ) {
    material(id, name, "Roll", length, "m", storage, true);
  }
  function input(materialId: string, amount: number) {
    const { name, unit } = materials.find((m) => m.id === materialId)!;
    return { materialId, name, amount, unit };
  }
  function qualify(
    product: Product,
    step: Step,
    machineId: string,
    recipe: Pick<Recipe, "inputs" | "phases" | "speedMPerMinute" | "packaging">,
  ) {
    const asset = assets.find((a) => a.id === machineId)!;
    if (!step.machines.length) {
      product.steps.push(step);
      step.inputs = recipe.inputs.map((i) => ({ ...i }));
      step.phases = recipe.phases.map((p) => ({ ...p }));
    }
    step.machines.push(machineId);
    asset.recipes ??= [];
    asset.recipes.push({
      productId: product.id,
      stepId: step.id,
      name: step.name + " · " + asset.name,
      ...recipe,
    });
  }

  material("base", "Base resin", "Drum", 200, "kg", "Dry storage");
  material("add", "Additive", "Pail", 10, "kg", "Dry storage");
  for (const id of Object.keys(systems)) {
    const h = id.toUpperCase();
    material(
      "agent-" + id,
      "Hardener " + h,
      "Canister",
      25,
      "kg",
      "Cold room · 4 °C",
    );
    const sale = id === "h4";
    material(
      id,
      "Resin " + h,
      sale ? "Drum" : "Crate of moulds",
      sale ? 80 : 250,
      "kg",
      "Freezer",
      true,
    );
  }
  material("paper", "Backing paper", "Roll", 1000, "m", "Dry storage");
  material("c", "Carbon fibre", "Spool", 5, "kg", "Dry storage");
  material("g", "Glass fibre", "Spool", 10, "kg", "Dry storage");
  material("core", "Roll core", "Pallet", 20, "pcs", "Dry storage");
  material("narrow", "Narrow core", "Box", 155, "pcs", "Dry storage");

  function operation(
    product: Product,
    stepId: string,
    name: string,
    kind: "film" | "tape" | "slitter",
    inputs: Step["inputs"],
    speeds: readonly number[],
  ) {
    const { prefix, setup, cleaning } = {
      film: { prefix: "F", setup: 5, cleaning: 5 },
      tape: { prefix: "T", setup: 8, cleaning: 8 },
      slitter: { prefix: "S", setup: 6, cleaning: 4 },
    }[kind];
    const step: Step = {
      id: stepId,
      name,
      kind,
      machines: [],
      inputs: [],
      phases: [],
      rework: kind === "film" ? ["U1"] : ["U2"],
      sample: sampling(kind === "tape" ? 20 : 10),
    };
    speeds.forEach((speed, index) => {
      qualify(product, step, prefix + (index + 1), {
        inputs: inputs.map((item) => ({ ...item })),
        phases: rollPhases(
          kind === "slitter" ? 500 : 1000,
          speed,
          setup,
          cleaning,
        ),
        speedMPerMinute: speed,
      });
    });
  }

  function mix(id: string, resin: Resin, name: string) {
    const flows: Flow[] = [];
    const product: Product = { id, name, steps: [], links: [], flows };
    products.push(product);
    const system = systems[resin];
    const step: Step = {
      id: "resin",
      name: "Resin " + resin.toUpperCase() + " mixing",
      kind: "mixer",
      machines: [],
      inputs: [],
      phases: [],
      rework: [],
      sample: sampling(30),
    };
    for (const [mixer, [kg, hours]] of Object.entries(system.batches)) {
      const n = mixer[1];
      const dose = n === "3" ? 60 : 30;
      const drain = n === "3" ? 45 : 20;
      const clean = n === "3" ? 45 : 25;
      qualify(product, step, mixer, {
        inputs: [
          input("base", (kg * system.base) / 100),
          input(
            "agent-" + resin,
            (kg * (100 - system.base - system.additive)) / 100,
          ),
          input("add", (kg * system.additive) / 100),
        ],
        phases: [
          { name: "Dispense", minutes: dose },
          { name: "Production", minutes: hours * 60 - dose - drain - clean },
          { name: "Fill containers", minutes: drain },
          { name: "Cleaning", minutes: clean },
        ],
        packaging: resin === "h4" ? { ...drumPacking } : { ...mouldPacking },
      });
      flows.push(
        move("stock", "AN" + n, "base", "Stage drums", 75, "jit"),
        move("AN" + n, mixer, "base", "Dispense base resin", 5),
        move("K", mixer, "agent-" + resin, "Stage hardener", 60, "jit"),
        move("KB" + n, mixer, "add", "Refill additive", 5, "kanban"),
        move(mixer, "AB" + n, resin, "Hand over containers", 5),
        move("AB" + n, "TK", resin, "Put away", n === "3" ? 75 : 60),
      );
    }
    return { product, flows, mixers: step.machines };
  }

  for (const [resin, grade, kg, film, tape, slit] of grades) {
    const code = resin + "-" + grade;
    const label = code.toUpperCase();
    const top = code + "-upper",
      bottom = code + "-lower";
    web(top, "Top film " + label, 1000);
    web(bottom, "Bottom film " + label, 1000);
    for (const [i, fibre] of ["c", "g"].entries()) {
      const id = code + "-" + fibre;
      const variant = label + (i ? " Glass" : " Carbon");
      const roll = id + "-roll",
        finished = id + "-slit";
      web(roll, "Master roll " + variant, 500);
      web(finished, "Slit Tapes " + variant, 500, "Freezer");

      const { product, flows, mixers } = mix(
        id,
        resin,
        systems[resin].name + " · " + variant,
      );
      flows.push(move("TK", "RT", resin, "To thawing", 60));

      for (const side of ["upper", "lower"]) {
        operation(
          product,
          side,
          (side === "upper" ? "Top film " : "Bottom film ") + label,
          "film",
          [input(resin, kg), input("paper", 1000), input("core", 1)],
          film,
        );
        product.links.push(
          {
            from: "resin",
            to: side,
            pairs: mixers.flatMap((m) =>
              ["F1", "F2"].map((f): [string, string] => [m, f]),
            ),
          },
          {
            from: side,
            to: "impreg",
            pairs: [
              ["F1", "T1"],
              ["F2", "T2"],
            ],
          },
        );
      }
      operation(
        product,
        "impreg",
        "Impregnate",
        "tape",
        [
          input(top, 1000),
          input(bottom, 1000),
          input(fibre, i ? 220 : 160),
          input("core", 2),
        ],
        [tape[i], tape[i]],
      );
      operation(
        product,
        "cut",
        "Slit tapes",
        "slitter",
        [input(roll, 500), input("narrow", 155)],
        [slit[i], slit[i] - 1],
      );
      product.links.push({
        from: "impreg",
        to: "cut",
        pairs: [
          ["T1", "S1"],
          ["T2", "S2"],
        ],
      });

      for (const n of [1, 2]) {
        const f = "F" + n,
          t = "T" + n,
          s = "S" + n;
        flows.push(
          move("RT", f, resin, "Stage resin", n === 1 ? 60 : 75, "jit"),
          move(
            "paper-store",
            "KB" + f,
            "paper",
            "Replenish paper kanban",
            75,
            "kanban",
          ),
          move("KB" + f, f, "paper", "Refill paper", 5, "kanban"),
          move("cores", f, "core", "Deliver film cores", 60),
          move(f, t, top, "Feed top film", 60),
          move(f, t, bottom, "Feed bottom film", 60),
          move("fibres", t, fibre, "Stage fibres", 60, "jit"),
          move("KB" + t, t, "core", "Refill roll cores", 5, "kanban"),
          move(t, s, roll, "To slitting", 60),
          move("KB" + s, s, "narrow", "Refill narrow cores", 5, "kanban"),
          move(s, "ship", finished, "Slit tapes to shipping", 60),
        );
      }
    }
  }
  const sale = mix("h4-sale", "h4", "Titan · H4 direct sale");
  sale.product.shippingId = "ship";
  sale.flows.push(move("TK", "ship", "h4", "Ship customer order", 90));
  return { products, materials };
}
