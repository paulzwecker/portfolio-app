import { baselineV7Study } from "./baseline-v7";
import type { WeekOrder } from "./week-model";

export function filmReuseStudy() {
  const study = baselineV7Study();
  const { plan } = study;
  const [first] = plan.orders;
  Object.assign(first, {
    batches: 1,
    filmM: 1600,
    tapeM: 900,
    target: 900,
    due: 8800,
    filmRolls: {
      dailyM: 24000,
      packMinutes: 5,
      labelMinutes: 2,
      directMinutes: 360,
    },
    filmCampaign: {
      mode: "alternate",
      setSize: 4,
      minLeadMinutes: 45,
      crossBatch: true,
      rollChangeMinutes: 5,
    },
  });
  const next: WeekOrder = {
    ...structuredClone(first),
    id: "B01",
    release: 2600,
    filmM: 1000,
    tapeM: 600,
    target: 600,
  };
  plan.orders = [first, next];
  return study;
}
