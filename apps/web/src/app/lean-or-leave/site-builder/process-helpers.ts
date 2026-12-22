import {
  bindRecipe,
  recipeUses,
  uid,
  type Asset,
  type Product,
  type Site,
  type Step,
} from "./model";

export type Connection = Product["links"][number];

// Read-only mass balance for the recipe preview, independent of production times.
export function mixerProjection(step: Step, assets: Asset[]) {
  if (
    step.kind !== "mixer" ||
    !step.inputs.length ||
    step.inputs.some(
      (item) =>
        item.unit.trim().toLowerCase() !== "kg" ||
        !Number.isFinite(item.amount) ||
        item.amount <= 0,
    )
  )
    return null;
  const baseline = step.inputs.reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isFinite(baseline)) return null;
  const mixers = assets
    .filter((a) => a.kind === "mixer" && step.machines.includes(a.id))
    .map((a) => ({
      id: a.id,
      name: a.name,
      capacity: a.capacity,
      amounts: step.inputs.map((item) => (item.amount / baseline) * a.capacity),
    }));
  return { baseline, mixers };
}

export function copyProduct(product: Product, name: string): Product {
  const ids = new Map(product.steps.map((s) => [s.id, uid()]));
  return {
    id: uid(),
    name,
    ...(product.shippingId ? { shippingId: product.shippingId } : {}),
    ...(product.flows
      ? {
          flows: product.flows.map((f) => ({
            ...structuredClone(f),
            id: uid(),
          })),
        }
      : {}),
    steps: product.steps.map((s) => ({
      ...structuredClone(s),
      id: ids.get(s.id)!,
    })),
    links: product.links.map((l) => ({
      ...structuredClone(l),
      from: ids.get(l.from)!,
      to: ids.get(l.to)!,
    })),
  };
}

export function assignMachines(
  product: Product,
  step: Step,
  machines: string[],
): Product {
  // A new machine is not automatically authorised for every prior delivery route.
  const allowed = new Set(machines);
  return {
    ...product,
    steps: product.steps.map((s) =>
      s.id === step.id ? { ...s, machines } : s,
    ),
    links: product.links.map((l) => ({
      ...l,
      pairs: l.pairs.filter(
        ([from, to]) =>
          (l.from !== step.id || allowed.has(from)) &&
          (l.to !== step.id || allowed.has(to)),
      ),
    })),
  };
}

export function connect(
  product: Product,
  from: string,
  to: string,
): Product | string {
  if (from === to) return "Wähle einen anderen Arbeitsgang.";
  if (product.links.some((l) => l.from === from && l.to === to))
    return "Diese Verbindung besteht bereits.";
  // The main production route is acyclic. Rework is a separate step attribute.
  const seen = new Set<string>([to]);
  for (const id of seen) {
    for (const l of product.links) {
      if (l.from === id) seen.add(l.to);
    }
  }
  if (seen.has(from))
    return "Das ergäbe einen Kreislauf. Pflege Nacharbeit unter „Anlagen“.";
  return { ...product, links: [...product.links, { from, to, pairs: [] }] };
}

export function layout(product: Product, compact: boolean, viewport = 0) {
  // Group independent branches by depth; a join waits for the longest input path.
  const next = new Map(product.steps.map((s) => [s.id, [] as string[]]));
  const degree = new Map(product.steps.map((s) => [s.id, 0]));
  const depth = new Map(product.steps.map((s) => [s.id, 0]));
  for (const { from, to } of product.links) {
    next.get(from)!.push(to);
    degree.set(to, degree.get(to)! + 1);
  }
  const queue = product.steps.filter((s) => !degree.get(s.id)).map((s) => s.id);
  for (const id of queue) {
    for (const to of next.get(id)!) {
      depth.set(to, Math.max(depth.get(id)! + 1, depth.get(to)!));
      degree.set(to, degree.get(to)! - 1);
      if (!degree.get(to)) queue.push(to);
    }
  }
  const rows: Step[][] = [];
  for (const step of product.steps) {
    (rows[depth.get(step.id)!] ??= []).push(step);
  }
  const width = compact
      ? Math.min(205, Math.max(140, Math.floor((viewport - 28) / 2)))
      : 224,
    height = compact ? 80 : 88,
    gutter = compact ? 12 : 30,
    margin = compact ? 8 : 28;
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const inset = Math.max(
    margin,
    Math.floor((viewport - columns * (width + gutter) + gutter) / 2),
  );
  const points = new Map<string, { x: number; y: number }>();
  rows.forEach((row, i) =>
    row.forEach((s, j) => {
      const x = inset + ((columns - row.length) / 2 + j) * (width + gutter);
      const y = margin + i * (height + (compact ? 34 : 52));
      points.set(s.id, compact ? { x, y } : (s.position ?? { x, y }));
    }),
  );
  return { points, width, height };
}

// Copy local overrides together with the base process. copyProduct preserves step order.
export function duplicateProduct(site: Site, source: Product, name: string) {
  const product = copyProduct(source, name);
  const stepIds = new Map(
    source.steps.map((s, i) => [s.id, product.steps[i].id]),
  );
  const assets = site.assets.map((a) => {
    if (!a.recipes) return a;
    const recipes = a.recipes.flatMap((r) => {
      const uses = recipeUses(r);
      const extra = uses
        .filter((u) => u.productId === source.id)
        .map((u) => ({
          productId: product.id,
          stepId: stepIds.get(u.stepId)!,
        }));
      if (!extra.length) return [r];
      if (site.recipeVersion === 6 && (a.kind === "mixer" || a.kind === "film"))
        return [bindRecipe(r, [...uses, ...extra])];
      return [r, bindRecipe(structuredClone(r), extra)];
    });
    return { ...a, recipes };
  });
  return { ...site, assets, products: [...site.products, product] };
}
