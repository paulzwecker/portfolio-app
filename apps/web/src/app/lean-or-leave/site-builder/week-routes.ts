import { validTapeProduction } from "./tape-progress";
import {
  fittingRolls,
  productionRecipe,
  resizeProduction,
  scrapMetres,
} from "./web-scrap";
import { trayKg } from "./film-rolls";
import { coatingIndex } from "./week-coating";
import { mixingIssue } from "./mixing-program";
import { roomForMaterial } from "./storage-layout";
import { transferLocation } from "./places";
import { resinSystem } from "./materials-resin";
import { batchRoutes, type BatchRoute } from "./batch-routes";
import { createAsset, exampleSite } from "./example";
import {
  isMachine,
  type Asset,
  type Flow,
  type Material,
  type Product,
  type Recipe,
  type Site,
  type Step,
} from "./model";
import { drumPacking, mouldPacking } from "./packaging";
import { copyRecipe, recipeFor } from "./recipes";
import { exampleSample } from "./sample-plan";
import type { SaleRoute, WeekRoute } from "./week-model";

type Move = { to: Asset; material: Material; minutes: number; id: string };
const metres = (unit: string) => unit.trim().toLowerCase() === "m";

// A process link grants permission. Only a physical material flow can carry
// a specific input to the consuming plant. A notification never moves stock.
function movements(site: Site, product: Product) {
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const outgoing = new Map<string, Move[]>();
  for (const f of product.flows ?? []) {
    if (
      f.kind !== "material" ||
      !("assetId" in f.from) ||
      !("assetId" in f.to) ||
      !f.materialId
    )
      continue;
    const target = assets.get(f.to.assetId);
    const material = materials.get(f.materialId);
    if (!target || !material || !metres(material.unit)) continue;
    const to =
      target.kind === "rack" || target.kind === "buffer"
        ? transferLocation(site, target, f.from.assetId, material.id)
        : target;
    if (!to) continue;
    const row = outgoing.get(f.from.assetId) ?? [];
    row.push({
      id: f.id,
      to: roomForMaterial(site, to, material),
      material,
      minutes: f.minutes ?? 0,
    });
    outgoing.set(f.from.assetId, row);
  }
  return (a: Asset) => outgoing.get(a.id) ?? [];
}

function recipe(asset: Asset, p: Product, step: Step) {
  const r = recipeFor(asset, p.id, step.id) ?? copyRecipe(asset, p.id, step);
  if (
    !r.phases.length ||
    mixingIssue(r, asset.kind === "mixer") ||
    !r.phases.every((phase) => phase.minutes > 0) ||
    !Number.isFinite(r.phases.reduce((n, phase) => n + phase.minutes, 0))
  )
    return;
  return r;
}

function bindings(r: Recipe, moves: Move[], count: number) {
  const inputs = r.inputs.filter((i) => metres(i.unit));
  if (
    inputs.length !== count ||
    new Set(inputs.map((i) => i.materialId)).size !== count
  )
    return;
  const found: Move[] = [];
  for (const input of inputs) {
    const move = moves.find((m) => m.material.id === input.materialId);
    if (!move || !(input.amount > 0) || !Number.isFinite(input.amount)) return;
    found.push(move);
  }
  return found;
}

// A pair must come from the very same resin path, including any alternative
// transfer durations. Equivalent paths share one planning choice.
function pairCandidates(routes: BatchRoute[]) {
  const groups = new Map<string, Map<string, BatchRoute>>();
  for (const r of routes) {
    const key = JSON.stringify([
      r.mixer.id,
      r.mixStep.id,
      r.material.id,
      r.outbound.id,
      r.freezer.id,
      r.thaw.id,
      r.film.id,
      r.unload,
      r.inbound,
      r.outboundMinutes,
      r.feed,
    ]);
    const group = groups.get(key) ?? new Map<string, BatchRoute>();
    if (!group.has(r.filmStep.id)) group.set(r.filmStep.id, r);
    groups.set(key, group);
  }
  return groups.values();
}

function approved(p: Product, from: Step, to: Step, a: Asset, b: Asset) {
  return (
    from.machines.includes(a.id) &&
    to.machines.includes(b.id) &&
    p.links.some(
      (l) =>
        l.from === from.id &&
        l.to === to.id &&
        l.pairs.some(([x, y]) => x === a.id && y === b.id),
    )
  );
}

type Outgoing = ReturnType<typeof movements>;
type Problem = (message: string) => void;

function resolveFilmPair(
  group: Map<string, BatchRoute>,
  tape: Asset,
  tapeStep: Step,
  outgoing: Outgoing,
  problem: Problem,
) {
  const first = group.values().next().value;
  if (!first) return;
  const { film, product } = first;
  // Legacy routes follow process order. Explicit outputs must match the two film inputs.
  const pair = product.steps.flatMap((s) =>
    group.has(s.id) && approved(product, s, tapeStep, film, tape)
      ? [group.get(s.id)!]
      : [],
  );
  if (pair.length !== 2) return;
  if (pair[0].filmStep.bottom) pair.reverse();
  const [upper, lower] = pair;
  for (const side of pair)
    if (
      coatingIndex(side.filmRecipe.phases) < 0 ||
      (scrapMetres(side.filmRecipe) && !validTapeProduction(side.filmRecipe))
    ) {
      problem(
        "Add a Production phase for " +
          side.filmRecipe.name +
          " before running the film line.",
      );
      return;
    }
  if (
    upper.filmRecipe.web &&
    lower.filmRecipe.web &&
    (upper.filmRecipe.web.lengthM !== lower.filmRecipe.web.lengthM ||
      upper.filmRecipe.web.rolls !== lower.filmRecipe.web.rolls)
  ) {
    problem(
      "Top and bottom films must have the same target length and roll count.",
    );
    return;
  }
  // Each film has to fit a single batch (checked by batchRoutes). The
  // order decides whether its two films have to fit the same batch.
  let tapeRecipe = recipe(tape, product, tapeStep);
  if (
    !tapeRecipe ||
    !tapeRecipe.inputs.some(
      (i) => i.unit.trim().toLowerCase() === "kg" && i.amount > 0,
    )
  ) {
    problem("Check the phases and fibre quantity in kg for " + tape.name + ".");
    return;
  }
  if (
    upper.demand + lower.demand > upper.kg + 1e-8 &&
    (!upper.filmRecipe.web ||
      !lower.filmRecipe.web ||
      !tapeRecipe.web ||
      !trayKg(upper))
  ) {
    problem(
      "There is too little resin in the batch for a full film pair on " +
        film.name +
        ".",
    );
    return;
  }
  let needsOrderLength = false;
  if (scrapMetres(tapeRecipe)) {
    if (!validTapeProduction(tapeRecipe)) {
      problem("Define one Production phase for the tape scrap calculation.");
      return;
    }
    if (!tapeRecipe.web || !upper.filmRecipe.web || !lower.filmRecipe.web) {
      problem(
        "Define web dimensions for both films and tape before adding scrap.",
      );
      return;
    }
    const available = upper.filmRecipe.web.lengthM * upper.filmRecipe.web.rolls;
    const { web } = tapeRecipe;
    const projected = productionRecipe(tapeRecipe);
    const ids = projected.inputs
      .filter((i) => metres(i.unit))
      .map((i) => i.materialId!);
    const rolls = Math.min(
      web.rolls,
      fittingRolls(projected, ids, available, web.lengthM),
    );
    if (rolls < 1) {
      // The reference length can be too short even though a longer film
      // or shorter master roll within the order limits works.
      const maxFilm = Math.min(
        upper.filmRecipe.web.maxM,
        lower.filmRecipe.web.maxM,
      );
      if (fittingRolls(projected, ids, maxFilm, web.minM) < 1) {
        problem(
          "Allow enough top and bottom film for a complete tape roll including startup and changeover scrap.",
        );
        return;
      }
      needsOrderLength = true;
    }
    tapeRecipe =
      rolls === web.rolls
        ? projected
        : resizeProduction(projected, { ...web, rolls: Math.max(1, rolls) });
  }
  const films = bindings(
    tapeRecipe,
    outgoing(film).filter((m) => m.to.id === tape.id),
    2,
  );
  if (!films) {
    problem(
      "Check both film lengths in metres in the bill of materials and value stream for " +
        film.name +
        " → " +
        tape.name +
        ".",
    );
    return;
  }
  const bound = [upper, lower].map((r) => r.filmStep.outputMaterialId);
  if (
    (bound[0] && films[1].material.id === bound[0]) ||
    (bound[1] && films[0].material.id === bound[1])
  )
    films.reverse();
  if (bound.some((id, i) => id && id !== films[i].material.id)) {
    problem(
      "Match the film line’s output materials to the tape line’s inputs.",
    );
    return;
  }
  if (
    [upper, lower].some((r, i) => {
      const web = r.filmRecipe.web;
      const demand = tapeRecipe.inputs.find(
        (item) => item.materialId === films[i].material.id,
      )!.amount;
      return (
        web &&
        ((!needsOrderLength && demand > web.lengthM * web.rolls + 1e-8) ||
          (tapeRecipe.web && tapeRecipe.web.widthM > web.widthM + 1e-8))
      );
    })
  ) {
    problem(
      "The reference run must provide enough film length and web width for the tape line.",
    );
    return;
  }
  return {
    upper,
    lower,
    tape,
    tapeStep,
    tapeRecipe,
    upperMaterial: films[0].material,
    lowerMaterial: films[1].material,
    resin: resinSystem(upper.material),
    filmMove: Math.max(films[0].minutes, films[1].minutes),
  };
}

function resolveSlitter(
  product: Product,
  tape: Asset,
  tapeStep: Step,
  roll: Move,
  slitStep: Step,
  outgoing: Outgoing,
  problem: Problem,
) {
  const slitter = roll.to;
  if (
    tapeStep.outputMaterialId &&
    tapeStep.outputMaterialId !== roll.material.id
  )
    return;
  if (!approved(product, tapeStep, slitStep, tape, slitter)) return;
  const slitRecipe = recipe(slitter, product, slitStep);
  if (!slitRecipe || !bindings(slitRecipe, [roll], 1)) return;
  const web = recipe(tape, product, tapeStep)?.web;
  if (
    web &&
    Math.abs(
      web.lengthM -
        slitRecipe.inputs.find((i) => i.materialId === roll.material.id)!
          .amount,
    ) > 1e-8
  ) {
    problem("Match the reference length per master roll to the slitter input.");
    return;
  }
  const finish = outgoing(slitter).find(
    (m) =>
      !isMachine(m.to) &&
      m.material.id !== roll.material.id &&
      (!slitStep.outputMaterialId ||
        slitStep.outputMaterialId === m.material.id),
  );
  if (!finish) {
    problem(
      "For " +
        slitter.name +
        ", connect an output flow for slit tapes measured in metres.",
    );
    return;
  }
  return {
    slitter,
    slitStep,
    slitRecipe,
    rollMaterial: roll.material,
    slitMaterial: finish.material,
    rollMove: roll.minutes,
    dispatch: finish.to,
    dispatchMove: finish.minutes,
  };
}

export function weekRoutes(site: Site): {
  routes: WeekRoute[];
  sales: SaleRoute[];
  issues: string[];
} {
  const routes: WeekRoute[] = [];
  const sales: SaleRoute[] = [];
  const issues = new Set<string>();
  // Bound expansion for imported plants with many parallel alternatives.
  let budget = 20_000;
  for (const product of site.products) {
    const start = routes.length;
    const problem = (message: string) =>
      issues.add(product.name + " · " + message);
    const upstream = batchRoutes(site, product);
    for (const delivery of upstream.deliveries) {
      const { upper } = delivery;
      sales.push({
        ...delivery,
        kind: "sale",
        id: JSON.stringify(["sale", upper.id]),
        resin: resinSystem(upper.material),
      });
    }
    if (!upstream.routes.length) {
      for (const message of upstream.issues) problem(message);
      continue;
    }
    const outgoing = movements(site, product);
    const tapes = product.steps.filter((s) => s.kind === "tape"),
      cuts = product.steps.filter((s) => s.kind === "slitter");
    const bounded = () => {
      if (--budget >= 0) return false;
      problem("Too many variants. The route search is incomplete.");
      return true;
    };
    for (const group of pairCandidates(upstream.routes)) {
      const first = group.values().next().value;
      if (!first) continue;
      const tapeAssets = new Set(
        outgoing(first.film)
          .map((m) => m.to)
          .filter((a) => a.kind === "tape"),
      );
      for (const tape of tapeAssets)
        for (const tapeStep of tapes) {
          if (bounded()) return { routes, sales, issues: [...issues] };
          if (!tapeStep.machines.includes(tape.id)) continue;
          const pair = resolveFilmPair(
            group,
            tape,
            tapeStep,
            outgoing,
            problem,
          );
          if (!pair) continue;
          for (const roll of outgoing(tape)) {
            if (roll.to.kind !== "slitter") continue;
            for (const slitStep of cuts) {
              if (bounded()) return { routes, sales, issues: [...issues] };
              const cut = resolveSlitter(
                product,
                tape,
                tapeStep,
                roll,
                slitStep,
                outgoing,
                problem,
              );
              if (!cut) continue;
              const id = JSON.stringify([
                pair.upper.id,
                pair.lower.id,
                tapeStep.id,
                tape.id,
                slitStep.id,
                cut.slitter.id,
                roll.id,
              ]);
              routes.push({ id, ...pair, ...cut });
            }
          }
        }
    }
    if (start === routes.length)
      problem(
        "Check route approvals for both films to the tape line and for the master roll to the slitter. Check the master roll material flow too.",
      );
  }
  return { routes, sales, issues: [...issues] };
}

// A fresh, explicitly selectable fixture. Never patch a user's saved site.
export function weekExample(): Site {
  const site = exampleSite();
  const asset = (id: string) => site.assets.find((a) => a.id === id)!;
  const [comet, boreal] = site.products;
  const mixer = asset("M2");
  function pickup(id: string, x: number, materialId: string) {
    const material = site.materials!.find((m) => m.id === materialId)!;
    site.assets.push({
      ...createAsset("outbound", site.assets, id),
      name: id,
      x,
      y: 188,
      width: 7,
      place: {
        machineId: mixer.id,
        materialId,
        material: material.name,
        occupied: 0,
        incoming: materialId === "h1" ? 3 : 2,
      },
    });
  }
  asset("AN1").x = 292;
  pickup("AB2", 306, "h1");
  pickup("AB3", 315, "h2");
  mixer.recipes = site.products.map((p) => ({
    ...copyRecipe(mixer, p.id, p.steps[0]),
    packaging: { ...(p === comet ? drumPacking : mouldPacking) },
  }));
  const move = (
    id: string,
    from: string,
    to: string,
    materialId: string,
    name: string,
    minutes = 0,
  ): Flow => ({
    id,
    kind: "material",
    from: { assetId: from },
    to: { assetId: to },
    materialId,
    name,
    minutes,
    method: "direct",
  });
  for (const p of site.products) {
    const h1 = p === comet;
    const ab = h1 ? "AB2" : "AB3",
      resin = h1 ? "h1" : "h2";
    p.flows ??= [];
    p.flows.push(
      move("unload2", "M2", ab, resin, "Fill containers"),
      move("freeze2", ab, "TK", resin, "Put away", 60),
      ...(!h1 ? [move("thaw2", "TK", "RT", resin, "To thawing", 60)] : []),
      move("feed2", "RT", "F2", resin, "Stage resin"),
      move("paper2", "res", "F2", "paper", "Stage paper"),
      move("top2", "F2", "T2", "upper", "Feed top film", 60),
      move("bottom2", "F2", "T2", "lower", "Feed bottom film", 60),
      move("fibers2", "res", "T2", h1 ? "fiber" : "fiber-b", "Refill fibres"),
      move("slit2", "T2", "S2", "roll", "To slitting", 60),
      move("store2", "S2", "ship", "slit", "Store finished goods"),
    );
  }
  for (const f of comet.flows!)
    if (["top", "bottom", "slit", "thaw"].includes(f.id)) f.minutes = 60;
  boreal.steps[0].sample = exampleSample("lab");
  for (const a of site.assets) {
    if (!["mixer", "film", "tape", "slitter"].includes(a.kind)) continue;
    a.changeovers ??= [];
    for (const from of ["H1", "H2"])
      for (const to of ["H1", "H2"]) {
        if (
          a.changeovers.some(
            (r) => r.from === from && r.to === to && r.people === a.crew,
          )
        )
          continue;
        const same = from === to;
        a.changeovers.push({
          from,
          to,
          people: a.crew,
          setup: same ? 5 : 20,
          cleaning: same ? 10 : from === "H1" ? 40 : 50,
        });
      }
  }
  return site;
}
