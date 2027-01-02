import type { Site } from "./model";

export type SupportSettings = {
  enabled: boolean;
  intake: {
    enabled: boolean;
    batchesPerLot: number;
    labSlots: number;
    samplers: number;
    transport: number;
    notice: number;
    scheduling: number;
    feedback: number;
  };
  oven: {
    enabled: boolean;
    slots: number;
    operators: number;
    load: number;
    unload: number;
    lead: number;
  };
  creel: {
    enabled: boolean;
    slots: number;
    operators: number;
    minutes: number;
    lead: number;
    delay?: number;
    delayedStation?: number;
  };
  supply: { vehicles: number; travel: number; returnMinutes: number };
  rework: {
    enabled: boolean;
    daily: number;
    source: "tape" | "slitter" | "both";
    frozen: number;
    order: number;
    processing: number;
    firstShift: number;
    inbound: number;
    outbound: number;
  };
};

// A missing settings block on V5 means the former production-only model.
// On V6, the initial assumptions remain editable without touching templates.
export function defaultSupport(): SupportSettings {
  return {
    enabled: true,
    intake: {
      enabled: true,
      batchesPerLot: 4,
      labSlots: 2,
      samplers: 2,
      transport: 15,
      notice: 5,
      scheduling: 10,
      feedback: 5,
    },
    oven: {
      enabled: true,
      slots: 4,
      operators: 2,
      load: 10,
      unload: 10,
      lead: 900,
    },
    creel: {
      enabled: true,
      slots: 2,
      operators: 2,
      minutes: 45,
      lead: 150,
      delay: 0,
      delayedStation: 0,
    },
    supply: { vehicles: 2, travel: 60, returnMinutes: 15 },
    rework: {
      enabled: true,
      daily: 4,
      source: "both",
      frozen: 25,
      order: 15,
      processing: 75,
      firstShift: 1,
      inbound: 60,
      outbound: 60,
    },
  };
}

export function supportSettings(site: Site): SupportSettings {
  let values = site.support ?? defaultSupport();
  const { creel } = values;
  if (creel.delay === undefined || creel.delayedStation === undefined)
    values = {
      ...values,
      creel: { delay: 0, delayedStation: 0, ...creel },
    };
  return site.recipeVersion === 6 ? values : { ...values, enabled: false };
}

const integer = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;
const slots = (value: number) => integer(value, 1, 100);
const delay = (value: number) => integer(value, 0, 10080);

export function validSupport(s: SupportSettings): boolean {
  if (!s || typeof s !== "object" || Array.isArray(s)) return false;
  const { intake: i, oven: o, creel: c, supply: t, rework: r } = s;
  if (
    ![i, o, c, t, r].every(
      (x) => x && typeof x === "object" && !Array.isArray(x),
    )
  )
    return false;
  return (
    [s.enabled, i.enabled, o.enabled, c.enabled, r.enabled].every(
      (v) => typeof v === "boolean",
    ) &&
    [
      i.labSlots,
      i.samplers,
      i.batchesPerLot,
      o.slots,
      o.operators,
      c.slots,
      c.operators,
      t.vehicles,
    ].every(slots) &&
    [
      i.transport,
      i.notice,
      i.scheduling,
      i.feedback,
      o.load,
      o.unload,
      o.lead,
      c.lead,
      t.travel,
      t.returnMinutes,
      r.order,
      r.inbound,
      r.outbound,
    ].every(delay) &&
    integer(c.minutes, 1, 10080) &&
    (c.delay === undefined || delay(c.delay)) &&
    (c.delayedStation === undefined || integer(c.delayedStation, 0, c.slots)) &&
    integer(r.processing, 1, 480) &&
    integer(r.daily, 0, 24) &&
    integer(r.frozen, 0, 100) &&
    integer(r.firstShift, 0, 2) &&
    ["tape", "slitter", "both"].includes(r.source)
  );
}

export function mixerInputIds(site: Site) {
  const inputIds = new Set(
    site.assets
      .filter((a) => a.kind === "mixer")
      .flatMap(
        (a) =>
          a.recipes?.flatMap((r) => r.inputs.map((i) => i.materialId)) ?? [],
      ),
  );
  for (const p of site.products)
    for (const step of p.steps)
      if (step.kind === "mixer")
        for (const item of step.inputs) inputIds.add(item.materialId);
  return inputIds;
}
