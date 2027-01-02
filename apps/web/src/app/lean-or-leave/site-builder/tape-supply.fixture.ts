import { baselineV7Study } from "./baseline-v7";
import { storedRecipe } from "./recipes";
import { weekRoutes } from "./week-routes";

// The same 1,000 m commitment in every supply case, one shared T2 window.
// Fixed bookings isolate a late film from a disruption at the creeler.
export function tapeStudy(
  late?: "O1" | "U1",
  delay = 0,
  scrap = false,
  filmAt = 3850,
) {
  const study = baselineV7Study();
  const { site, plan } = study;
  const [order] = plan.orders;
  plan.orders = [order];
  order.batches = 1;
  order.target = 1000;
  order.filmM = 1200;
  order.filmRolls = {
    dailyM: 12000,
    packMinutes: 5,
    labelMinutes: 2,
    directMinutes: 5000,
  };
  order.filmCampaign = {
    mode: "alternate",
    setSize: 2,
    minLeadMinutes: 60,
    crossBatch: true,
    rollChangeMinutes: 3,
  };
  const r = weekRoutes(site).routes.find((a) => a.id === order.routeId)!;
  order.bookings = [{ assetId: r.tape.id, step: "T1", batch: 1, at: 4000 }];
  if (late)
    order.bookings.push({
      assetId: r.upper.film.id,
      step: late,
      batch: 1,
      at: filmAt,
    });
  Object.assign(site.support!.creel, { delay, delayedStation: 1 });
  if (scrap) {
    const product = r.upper.product.id;
    Object.assign(storedRecipe(r.upper.mixer, product, r.upper.mixStep.id)!, {
      startupScrapKg: 2,
      changeoverScrapKg: 3,
    });
    for (const side of [r.upper, r.lower])
      Object.assign(storedRecipe(side.film, product, side.filmStep.id)!, {
        startupScrapM: 20,
        changeoverScrapM: 10,
      });
    Object.assign(storedRecipe(r.tape, product, r.tapeStep.id)!, {
      startupScrapM: 20,
      changeoverScrapM: 30,
    });
    Object.assign(storedRecipe(r.slitter, product, r.slitStep.id)!, {
      startupScrapM: 5,
      changeoverScrapM: 5,
    });
  }
  return study;
}
