import { filmReuseStudy } from "./week-reuse.fixture";

export function dynamicMaterialsStudy() {
  const study = filmReuseStudy();
  const { site, plan } = study;
  const second = plan.orders[1];
  plan.orders.push(
    { ...structuredClone(second), id: "C01", release: 5000 },
    { ...structuredClone(second), id: "D01", release: 6000 },
  );
  second.filmReuse = { mode: "prefer", changeMinutes: 7, beforeMix: true };

  // B01's stock has arrived when its mix is skipped. C01 and D01 still
  // have separate open purchases and compete for the same material.
  for (const id of ["base", "paper", "paper-lower"]) {
    const material = site.materials!.find((m) => m.id === id)!;
    material.deliveryLeadDays = 1;
    material.quantity = id === "base" ? 125 : 1000;
  }
  return study;
}
