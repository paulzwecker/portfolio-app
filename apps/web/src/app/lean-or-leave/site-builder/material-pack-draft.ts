import {
  carrierPresets,
  containersPerSlot,
  netMassKg,
  withGrossWeight,
} from "./material-policy";
import type { Material, MaterialCarrier, MaterialPack, Site } from "./model";

export function numeric(raw: string) {
  const input = raw.trim().replace(",", ".");
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(input) ? Number(input) : NaN;
}

const optional = (raw: string) => (raw.trim() ? numeric(raw) : undefined);

export function packDraft(
  p: MaterialPack,
  unit: string,
  count = p.containersPerSlot ?? 1,
) {
  const { carrier } = p;
  const mass = netMassKg(p, unit);
  const legacy = carrier && carrier.tareKg === undefined;
  // A measured gross on a roll without a mass cannot be split. Preserve it
  // through unrelated edits rather than inventing either component.
  const inferred =
    legacy && mass !== undefined
      ? Math.max(0, carrier.grossKg - mass * count)
      : undefined;
  return {
    container: p.container,
    quantityUnit: unit.trim().toLowerCase(),
    quantity: String(p.quantity),
    massKg: String(p.massKg ?? ""),
    spoolLengthM: String(p.spoolLengthM ?? ""),
    twoSigmaPct: p.twoSigmaPct?.toString(),
    kind: carrier?.kind ?? ("" as const),
    count: String(count),
    widthMm: String(carrier?.widthMm ?? ""),
    depthMm: String(carrier?.depthMm ?? ""),
    heightMm: String(carrier?.heightMm ?? ""),
    tareKg: String(carrier?.tareKg ?? inferred ?? ""),
    inferred,
    measured:
      legacy && mass === undefined
        ? { grossKg: carrier.grossKg, count, unit, quantity: p.quantity }
        : undefined,
  };
}

export type PackDraft = ReturnType<typeof packDraft>;

export function materialPacks(m: Material) {
  return [
    packDraft(m, m.unit, containersPerSlot(m)),
    ...(m.packVariants ?? []).map((p) => packDraft(p, m.unit)),
  ];
}

// When a roll already has both measures, changing the catalogue unit simply
// switches which one is the quantity. Never reinterpret its metres as kg.
export function packInUnit(p: PackDraft, unit: string): PackDraft {
  const quantityUnit = unit.trim().toLowerCase();
  if (quantityUnit === p.quantityUnit) return p;
  if (quantityUnit === "kg" && p.massKg.trim())
    return {
      ...p,
      quantityUnit,
      quantity: p.massKg,
      massKg: "",
      spoolLengthM: p.quantityUnit === "m" ? p.quantity : p.spoolLengthM,
    };
  if (quantityUnit === "m" && p.spoolLengthM.trim())
    return {
      ...p,
      quantityUnit,
      quantity: p.spoolLengthM,
      spoolLengthM: "",
      massKg: p.quantityUnit === "kg" ? p.quantity : p.massKg,
    };
  return { ...p, quantityUnit };
}

export function packValues(draft: PackDraft, unit: string): MaterialPack {
  const { kind, measured } = draft;
  const quantity = numeric(draft.quantity);
  const containersPerSlot = Number(draft.count);
  const massKg =
    unit.trim().toLowerCase() === "kg" ? undefined : optional(draft.massKg);
  const preserve =
    measured &&
    measured.unit === unit &&
    measured.quantity === quantity &&
    measured.count === containersPerSlot &&
    !draft.tareKg.trim() &&
    massKg === undefined;
  return withGrossWeight(
    {
      container: draft.container.trim(),
      quantity,
      massKg,
      spoolLengthM: optional(draft.spoolLengthM),
      twoSigmaPct:
        draft.twoSigmaPct === undefined
          ? undefined
          : numeric(draft.twoSigmaPct),
      containersPerSlot,
      carrier: kind
        ? {
            kind,
            widthMm: numeric(draft.widthMm),
            depthMm: numeric(draft.depthMm),
            heightMm: numeric(draft.heightMm),
            ...(preserve
              ? { grossKg: measured.grossKg }
              : { tareKg: numeric(draft.tareKg), grossKg: NaN }),
          }
        : undefined,
    },
    unit,
  );
}

export function copyPack(p: PackDraft): PackDraft {
  return {
    ...p,
    quantity: "",
    massKg: "",
    spoolLengthM: "",
    heightMm: "",
    measured: undefined,
    inferred: undefined,
  };
}

export function carrierChoices(site: Site) {
  const choices = new Map<string, MaterialCarrier>();
  for (const m of site.materials ?? []) {
    for (const { carrier } of [m, ...(m.packVariants ?? [])]) {
      if (carrier?.tareKg === undefined) continue;
      const { kind, widthMm, depthMm, tareKg } = carrier;
      const preset = carrierPresets[kind];
      if (
        preset.widthMm === widthMm &&
        preset.depthMm === depthMm &&
        preset.tareKg === tareKg
      )
        continue;
      const label = `${preset.name} · ${widthMm} × ${depthMm} mm · ${tareKg} kg`;
      choices.set(label, carrier);
    }
  }
  return choices;
}

export function selectCarrier(
  kind: PackDraft["kind"],
  count: string,
  saved?: MaterialCarrier,
): Partial<PackDraft> {
  const preset = saved ?? (kind ? carrierPresets[kind] : undefined);
  return {
    kind,
    count:
      kind === "ibc" ||
      (kind === "euro-pallet" && ![1, 2, 3, 4].includes(Number(count)))
        ? "1"
        : count,
    widthMm: String(preset?.widthMm ?? ""),
    depthMm: String(preset?.depthMm ?? ""),
    tareKg: String(preset?.tareKg ?? ""),
    heightMm: "",
    measured: undefined,
    inferred: undefined,
  };
}

// A shared edit is opt-in. Match only a saved, explicitly weighed carrier
// with the same footprint and old tare. Never propagate the loaded height.
export function sharedTareUpdate(
  site: Site,
  initial: Material,
  edited: Material,
) {
  const before = initial.carrier;
  const after = edited.carrier;
  if (
    !before ||
    !after ||
    before.tareKg === undefined ||
    after.tareKg === undefined ||
    before.tareKg === after.tareKg ||
    !Number.isFinite(after.tareKg) ||
    after.tareKg < 0 ||
    before.kind !== after.kind ||
    before.widthMm !== after.widthMm ||
    before.depthMm !== after.depthMm
  )
    return;
  const { kind, widthMm, depthMm, tareKg: previousTare } = before;
  const tareKg = after.tareKg;
  let count = 0;
  let overflow = false;
  function replace<T extends MaterialPack>(pack: T, unit: string): T {
    const { carrier } = pack;
    if (
      !carrier ||
      carrier.kind !== kind ||
      carrier.widthMm !== widthMm ||
      carrier.depthMm !== depthMm ||
      carrier.tareKg !== previousTare
    )
      return pack;
    count++;
    const next = withGrossWeight(
      { ...pack, carrier: { ...carrier, tareKg } },
      unit,
    );
    if (next.carrier.grossKg > 1_000_000_000) overflow = true;
    return next;
  }
  const variants = (m: Material) =>
    m.packVariants?.map((p) => replace(p, m.unit));
  const names: string[] = [];
  const packVariants = variants(edited);
  if (count) names.push(initial.name);
  const materials = site.materials?.map((m) => {
    if (m.id === initial.id) return m;
    const previous = count;
    const change = replace(m, m.unit);
    const packs = variants(m);
    if (previous === count) return m;
    names.push(m.name);
    return { ...change, packVariants: packs };
  });
  if (!count || overflow) return;
  return { count, names, tareKg, packVariants, site: { ...site, materials } };
}
