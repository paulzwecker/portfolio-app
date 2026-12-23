import {
  baselineV7Study,
  forecastLoad,
  forecastWeeks,
} from "../../lean-or-leave/site-builder/baseline-v7";
import { planningRoutes } from "../../lean-or-leave/site-builder/week-defaults";

// Read the frozen public example on the server. One H2 lot per week gives
// the marginal cost of a repeat lot without removing a whole resin campaign.
export function annualPlan() {
  const { site } = baselineV7Study();
  const loads = forecastLoad(site);
  const shifted = forecastLoad(site, 1);
  const { routes } = planningRoutes(site);
  function mixer(id: "M1" | "M2") {
    const before = loads.find((m) => m.id === id)!;
    const after = shifted.find((m) => m.id === id)!;
    const { kg, mixRecipe } = routes.find(
      (r) => r.upper.mixer.id === id && r.upper.product.id === "h2-a-c",
    )!.upper;
    const change = Math.abs(after.setup - before.setup) / forecastWeeks;
    const batch = Math.abs(after.work - before.work) / forecastWeeks;
    const cleaning = mixRecipe.phases.find(
      (p) => p.name === "Cleaning",
    )!.minutes;
    return {
      kg,
      batch,
      cleaning,
      change,
      booked: before.work + before.setup,
      capacity: before.capacity,
      cycles: before.cycles,
      setup: before.setup,
    };
  }
  const source = mixer("M2"),
    target = mixer("M1");
  // The example uses the same routine clean on every M2 batch. The forecast
  // includes those minutes inside work, in addition to the changeover matrix.
  const stoppage = source.setup + source.cleaning * source.cycles;
  const gap = source.booked - source.capacity;
  const illustrativeOee = (source.booked - stoppage) / source.booked;
  return {
    source,
    target,
    stoppage,
    gap,
    illustrativeOee,
    weeks: forecastWeeks,
  };
}
export type AnnualPlan = ReturnType<typeof annualPlan>;
