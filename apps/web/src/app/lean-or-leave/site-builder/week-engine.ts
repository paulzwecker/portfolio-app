import type { Asset, Material, Site, Step } from "./model";
import { packBatch, drumPacking, mouldPacking } from "./packaging";
import { weekRoutes } from "./week-routes";
import { WeekCalendar, minutes } from "./week-calendar";
import {
  WEEK,
  MAX_BATCHES,
  isSale,
  type ProductionRoute,
  type WeekItem,
  type WeekResult,
  type WeekOrder,
  type WeekLot,
  type WeekRoute,
  type WeekOptions,
  type WeekPlan,
} from "./week-model";

type Call = () => void;
type Demand = {
  lot: WeekLot;
  route: ProductionRoute;
  order: WeekOrder;
  pairs: number;
  rolls: number;
  length: number;
};
type Hold = { asset: Asset; since: number; lot: WeekLot };
const until = (m: Material) =>
  m.outtime === undefined ? Infinity : m.outtime * 60;

function filmDemand(route: WeekRoute) {
  const length = route.slitRecipe.inputs.find(
    (i) => i.materialId === route.rollMaterial.id,
  )!.amount;
  const metres = (m: Material) =>
    route.tapeRecipe.inputs.find((i) => i.materialId === m.id)!.amount;
  const pairLength = Math.min(
    metres(route.upperMaterial),
    metres(route.lowerMaterial),
  );
  const rolls = Math.floor(pairLength / length + 1e-9);
  const pairs = Math.floor(
    route.upper.kg / (route.upper.demand + route.lower.demand) + 1e-9,
  );
  return { pairs, rolls, length };
}

function materialDemand(
  order: WeekOrder,
  route: ProductionRoute,
  opt: WeekOptions,
  index: number,
): Demand {
  const b = route.upper;
  const size =
    opt.packaging === "recipe"
      ? b.mixRecipe.packaging
      : opt.packaging === "drums"
        ? drumPacking
        : mouldPacking;
  const packed = packBatch(b.kg, b.material.quantity, size);
  const sale = isSale(route);
  const { pairs, rolls, length } = sale
    ? { pairs: 0, rolls: 0, length: 0 }
    : filmDemand(route);
  const id = order.id + "-" + (index + 1);
  const lot: WeekLot = {
    id,
    orderId: order.id,
    routeId: route.id,
    product: b.product.name,
    kg: b.kg,
    packs: packed.summary,
    units: [],
    items: [],
    area: 0,
    plannedArea: 0,
    ...(sale ? { plannedSaleKg: b.kg, saleKg: 0 } : {}),
    usedKg: 0,
    status: "open",
    reason: "Auftrag wartet auf Freigabe",
  };
  if (
    !Number.isSafeInteger(packed.slots) ||
    packed.slots < 1 ||
    packed.slots > 200 ||
    (!sale &&
      (pairs * rolls > 160 ||
        !Number.isSafeInteger(pairs * rolls) ||
        rolls < 1 ||
        pairs < 1))
  ) {
    lot.status = "blocked";
    lot.reason = sale
      ? "Abfüllung prüfen. Ein Los benötigt 1–200 Ladeeinheiten."
      : "Rezept prüfen. Ein Los benötigt 1–200 Ladeeinheiten und 1–160 vollständige Mutterrollen.";
  } else {
    const perSlot =
      size?.kind === "drums"
        ? size.kgPerDrum * size.drumsPerPallet
        : (size?.kgPerBox ?? b.material.quantity);
    lot.units = Array.from({ length: packed.slots }, (_, i) => ({
      id: id + "-LE" + (i + 1),
      slots: 1,
      usedKg: 0,
      kg: i === packed.slots - 1 ? packed.lastSlotKg : perSlot,
    }));
    lot.plannedArea = pairs * rolls * length * opt.width;
  }
  return { lot, order, route, pairs, rolls, length };
}

// Deterministic event calendar. Full-lot reservations avoid circular waits
// created by filling a freezer with several batches that cannot finish entry.
export function simulateWeek(
  site: Site,
  plan: WeekPlan,
  options: WeekOptions,
): WeekResult {
  const result: WeekResult = {
    events: [],
    lots: [],
    area: 0,
    plannedArea: 0,
    plannedSaleKg: 0,
    saleKg: 0,
    onTime: 0,
    totalOrders: plan.orders.length,
    issues: [],
    capacity: Object.create(null),
    peak: Object.create(null),
    setup: 0,
  };
  const { routes, sales } = weekRoutes(site);
  const choices = [...routes, ...sales];
  const calendar = new WeekCalendar(site, options, result, plan.campaign);
  const pending: { need: Hold; allocate: Call }[] = [];
  const held: Hold[] = [];
  const demands: Demand[] = [];
  const free = (asset: Asset) =>
    result.capacity[asset.id] -
    held
      .filter((h) => h.asset === asset)
      .reduce((n, h) => n + h.lot.units.length, 0);
  const crewLab = site.assets.find((a) => a.kind === "lab");
  if (
    plan.orders.some(
      (o) =>
        !Number.isInteger(o.batches) ||
        o.batches < 1 ||
        o.release < 0 ||
        o.release >= WEEK ||
        o.due <= o.release ||
        o.due > WEEK,
    ) ||
    plan.orders.reduce((n, o) => n + o.batches, 0) > MAX_BATCHES ||
    new Set(plan.orders.map((o) => o.id)).size !== plan.orders.length ||
    [options.vehicles, options.labSlots, options.vehicleSlots].some(
      (n) => !Number.isInteger(n) || n < 1 || n > 200,
    ) ||
    options.width <= 0 ||
    !Number.isFinite(options.width) ||
    options.crewBonus > 30 ||
    !Number.isInteger(options.crewBonus) ||
    options.crewBonus < 0 ||
    [options.labMinutes, options.returnMinutes, options.coldMinutes].some(
      (n) => !Number.isFinite(n) || n < 0,
    )
  ) {
    result.issues.push(
      "Eingaben prüfen. Maximal " +
        MAX_BATCHES +
        " Lose, positive Kapazitäten und gültige Zeitfenster erforderlich.",
    );
    return result;
  }
  for (const order of plan.orders) {
    const route = choices.find((r) => r.id === order.routeId);
    if (!route) {
      result.issues.push(
        "Auftrag " + order.id + " hat keine freigegebene Route.",
      );
      continue;
    }
    const b = route.upper;
    result.capacity[b.freezer.id] = options.freezerSlots ?? b.freezer.capacity;
    const destination = isSale(route) ? route.shipping : route.upper.thaw;
    result.capacity[destination.id] = isSale(route)
      ? destination.capacity
      : (options.thawSlots ?? destination.capacity);
    for (let i = 0; i < order.batches; i++) {
      const demand = materialDemand(order, route, options, i);
      const { lot } = demand;
      demands.push(demand);
      result.lots.push(lot);
      result.plannedArea += lot.plannedArea;
      result.plannedSaleKg += lot.plannedSaleKg ?? 0;
      if (lot.status === "blocked") continue;
      const small = [b.freezer, destination].find(
        (a) => lot.units.length > result.capacity[a.id],
      );
      const full = b.outbound.capacity <= (b.outbound.place?.occupied ?? 0);
      if (
        small ||
        full ||
        !crewLab ||
        (b.sample && b.sample.people > b.mixer.crew)
      ) {
        lot.status = "blocked";
        lot.reason = small
          ? small.name +
            " benötigt " +
            lot.units.length +
            " Plätze für das Los."
          : full
            ? b.outbound.name + " ist voll."
            : !crewLab
              ? "Kein Labor vorhanden."
              : "Zu wenig Personal für die Probenahme.";
      }
    }
  }
  const log = calendar.log.bind(calendar);
  const now = () => calendar.now;
  function assign() {
    const queued = new Set<Asset>();
    for (let i = 0; i < pending.length;) {
      const {
        need: { asset, since, lot },
        allocate,
      } = pending[i];
      if (lot.status !== "open") {
        pending.splice(i, 1);
        continue;
      }
      if (queued.has(asset) || free(asset) < lot.units.length) {
        if (!options.bypass) queued.add(asset);
        i++;
        continue;
      }
      pending.splice(i, 1);
      log(
        lot,
        asset.id,
        "wait",
        "Keine freie Fläche · " + asset.name,
        since,
        now(),
      );
      held.push({ lot, asset, since: now() });
      result.peak[asset.id] = Math.max(
        result.peak[asset.id] ?? 0,
        result.capacity[asset.id] - free(asset),
      );
      allocate();
    }
  }
  function occupy(lot: WeekLot, asset: Asset, allocate: Call) {
    pending.push({ need: { lot, asset, since: now() }, allocate });
    assign();
  }
  function release(lot: WeekLot, asset: Asset) {
    const index = held.findIndex((h) => h.lot === lot && h.asset === asset);
    if (index < 0) return;
    const [reservation] = held.splice(index, 1);
    log(
      lot,
      asset.id,
      asset.kind === "freezer" || lot.plannedSaleKg !== undefined
        ? "storage"
        : "thaw",
      "Reserviert · " + lot.units.length + " Plätze",
      reservation.since,
      now(),
      { units: lot.units.length },
    );
    if (now() < WEEK) assign();
  }

  function schedule({ lot, order, route: r, pairs, rolls, length }: Demand) {
    const b = r.upper;
    const { mixer, freezer } = b;
    const destination = isSale(r) ? r.shipping : r.upper.thaw;
    const { priority } = order;
    const n = lot.units.length;
    let released = 0,
      draws = 0;
    function after(delay: number, call: Call) {
      calendar.at(now() + minutes(delay), () => {
        if (lot.status === "open") call();
      });
    }
    function failAt(at: number, reason: string, asset: Asset) {
      if (lot.status !== "open") return;
      lot.status = "expired";
      lot.end = at;
      lot.reason = reason;
      if (lot.batchEnd !== undefined && lot.mixerFree === undefined) {
        log(
          lot,
          mixer.id,
          "blocked",
          "Warten auf Abholung · " + b.outbound.name,
          lot.batchEnd,
          at,
        );
        calendar.held.delete(mixer.id);
        lot.mixerFree = at;
      }
      const index = pending.findIndex((h) => h.need.lot === lot);
      if (index !== -1) {
        const { need } = pending.splice(index, 1)[0];
        log(
          lot,
          need.asset.id,
          "wait",
          "Keine freie Fläche · " + need.asset.name,
          need.since,
          at,
        );
        asset = need.asset;
      }
      release(lot, freezer);
      release(lot, destination);
      if (index !== -1 && now() < WEEK) assign();
      log(lot, asset.id, "loss", reason, at, at + 1);
    }
    const limit = until(b.material);
    function checkAge() {
      if (lot.status !== "open" || lot.batchEnd === undefined) return;
      // While frozen a unit has no running expiry timer. Re-evaluate the
      // remaining budget on every departure. A shared lot uses the shortest.
      let at = Infinity;
      for (const u of lot.units) {
        if (u.frozen !== undefined && u.exit === undefined) continue;
        at = Math.min(
          at,
          lot.batchEnd + limit + ((u.exit ?? 0) - (u.frozen ?? 0)),
        );
      }
      if (!Number.isFinite(at)) return;
      if (at <= now()) {
        failAt(
          now(),
          "Outtime des Harzloses überschritten",
          lot.units.some((u) => u.frozen === undefined)
            ? b.outbound
            : lot.ready === undefined || isSale(r)
              ? destination
              : r.upper.film,
        );
        return;
      }
      if (at !== lot.expires) {
        lot.expires = at;
        calendar.at(at, checkAge, true);
      }
    }
    function qc(asset: Asset, step: Step, done: Call, item?: WeekItem) {
      const sample = step.sample;
      const lab = sample?.labId
        ? site.assets.find((a) => a.id === sample.labId && a.kind === "lab")
        : (b.lab ?? crewLab);
      if (!lab) {
        lot.reason = "Ziellabor fehlt";
        return;
      }
      if (sample) {
        const t = now() + minutes(sample.sampling);
        log(lot, asset.id, "sample", "Probe vorbereiten", now(), t, {
          itemId: item?.id,
        });
        log(
          lot,
          asset.id,
          "sample",
          "Probe an " + lab.name,
          t,
          t + minutes(sample.transport),
          { from: asset.id, to: lab.id, itemId: item?.id },
        );
        log(
          lot,
          asset.id,
          "sample",
          "Meldung · " + sample.channel,
          t,
          t + minutes(sample.notification),
          { itemId: item?.id },
        );
      }
      after(
        sample
          ? sample.sampling +
              Math.max(sample.transport, sample.notification) +
              sample.scheduling
          : 0,
        () => {
          calendar.service(
            lot,
            "lab",
            lab,
            Math.min(options.labSlots, lab.capacity),
            sample?.measurement ?? options.labMinutes,
            "Prüfen · " + asset.name,
            () =>
              after(sample?.feedback ?? 0, () => {
                if (item) item.release = now();
                done();
              }),
            undefined,
            item?.id,
          );
        },
      );
    }
    function item(
      kind: WeekItem["kind"],
      id: string,
      asset: Asset,
      material: Material,
      parents: string[],
      area: number,
    ) {
      const row: WeekItem = {
        kind,
        id,
        parents,
        assetId: asset.id,
        at: now(),
        area,
        expires: Math.min(lot.expires ?? Infinity, now() + until(material)),
      };
      lot.items.push(row);
      if (row.expires < (lot.expires ?? Infinity))
        calendar.at(
          row.expires,
          () => {
            if (
              !row.release ||
              (!lot.items.some((x) => x.parents.includes(row.id)) &&
                row.kind !== "slit")
            )
              failAt(now(), "Outtime · " + id, asset);
          },
          true,
        );
      return row;
    }
    function transport(
      from: Asset,
      to: Asset,
      row: WeekItem,
      travel: number,
      done: Call,
    ) {
      log(
        lot,
        from.id,
        "move",
        row.id + " → " + to.name,
        now(),
        now() + minutes(travel),
        { itemId: row.id, from: from.id, to: to.id, units: 1 },
      );
      after(travel, done);
    }
    function cut(r: WeekRoute, mother: WeekItem) {
      const { slitter } = r;
      const id = mother.id + "-S";
      calendar.enqueue({
        lot,
        priority,
        machine: slitter,
        recipe: r.slitRecipe,
        resin: r.resin,
        itemId: id,
        label: "Slit Tapes",
        begin: () => {},
        done: () => {
          const bundle = item(
            "slit",
            id,
            slitter,
            r.slitMaterial,
            [mother.id],
            mother.area,
          );
          qc(
            slitter,
            r.slitStep,
            () => {
              lot.area += bundle.area;
              if (++released === pairs * rolls) {
                lot.end = now();
                lot.status = "complete";
                lot.reason = "Alle Slit Tapes freigegeben";
              }
            },
            bundle,
          );
        },
      });
    }
    function impregnate(r: WeekRoute, index: number, parents: string[]) {
      const { tape, slitter } = r;
      const id = lot.id + "-T" + index;
      calendar.enqueue({
        lot,
        priority,
        machine: tape,
        recipe: r.tapeRecipe,
        resin: r.resin,
        label: "Imprägnieren",
        itemId: id,
        begin: () => {},
        done: () => {
          for (let j = 1; j <= rolls; j++) {
            const mother = item(
              "tape",
              id + "." + j,
              tape,
              r.rollMaterial,
              parents,
              length * options.width,
            );
            qc(
              tape,
              r.tapeStep,
              () =>
                transport(tape, slitter, mother, r.rollMove, () =>
                  cut(r, mother),
                ),
              mother,
            );
          }
        },
      });
    }
    function makePair(r: WeekRoute, index: number) {
      const { tape } = r;
      const { film, thaw } = r.upper;
      const pair: string[] = [];
      for (const stage of ["upper", "lower"] as const) {
        const part = r[stage];
        const material = stage === "upper" ? r.upperMaterial : r.lowerMaterial;
        const id = lot.id + (stage === "upper" ? "-O" : "-U") + index;
        const parents: string[] = [];
        calendar.enqueue({
          lot,
          priority,
          machine: film,
          resin: r.resin,
          recipe: part.filmRecipe,
          itemId: id,
          label: part.filmStep.name,
          begin: () => {
            lot.filmStart ??= now();
            let need = part.demand;
            for (const u of lot.units) {
              if (need <= 1e-8) break;
              const take = Math.min(need, u.kg - u.usedKg);
              if (take <= 0) continue;
              parents.push(u.id);
              need -= take;
              u.usedKg += take;
              lot.usedKg += take;
              if (u.kg - u.usedKg < 1e-8) u.consumed = now();
            }
            if (++draws === pairs * 2) after(0, () => release(lot, thaw));
          },
          done: () => {
            const roll = item(
              stage,
              id,
              film,
              material,
              parents,
              length * rolls * options.width,
            );
            qc(
              film,
              part.filmStep,
              () =>
                transport(film, tape, roll, r.filmMove, () => {
                  pair.push(id);
                  if (pair.length === 2)
                    impregnate(r, index, [
                      lot.id + "-O" + index,
                      lot.id + "-U" + index,
                    ]);
                }),
              roll,
            );
          },
        });
      }
    }
    function releaseGate() {
      if (lot.ready === undefined || lot.labEnd === undefined) return;
      log(
        lot,
        isSale(r) ? freezer.id : r.upper.film.id,
        "wait",
        "Harz bereit · Laborfreigabe fehlt",
        lot.ready,
        now(),
      );
      if (isSale(r)) {
        lot.reason = "Freigegeben · Versand wartet auf Abholung";
        occupy(lot, destination, () => transfer(false));
      } else {
        lot.reason = "Filmaufträge bereit";
        for (let i = 1; i <= pairs; i++) makePair(r, i);
      }
    }
    function transfer(inbound: boolean) {
      const from = inbound ? b.outbound : freezer;
      const to = inbound ? freezer : destination;
      const per = Math.min(
        options.vehicleSlots,
        inbound ? from.capacity - (from.place?.occupied ?? 0) : n,
      );
      let arrived = 0,
        departed = 0;
      for (let i = 0; i < n; i += per) {
        const group = lot.units.slice(i, i + per);
        calendar.service(
          lot,
          "logistics",
          from,
          options.vehicles,
          inbound ? b.inbound : b.outboundMinutes,
          from.name + " → " + to.name,
          () => {
            for (const u of group)
              if (inbound) u.frozen = now();
              else u.arrived = now();
            arrived += group.length;
            if (arrived !== n) return;
            if (inbound) {
              lot.expires = undefined;
              lot.reason = isSale(r)
                ? "Im Freezer · Direktverkauf"
                : "Im Freezer · Auftauplatz benötigt";
              after(options.coldMinutes, () => {
                if (isSale(r)) {
                  lot.ready = now();
                  lot.reason = "Im Freezer · Warten auf Laborfreigabe";
                  releaseGate();
                } else {
                  occupy(lot, destination, () => transfer(false));
                }
              });
            } else if (isSale(r)) {
              // The customer handover is a full-lot event. Pallets on earlier
              // trips remain at dispatch until the final pallet arrives.
              for (const unit of lot.units) {
                unit.usedKg = unit.kg;
                unit.consumed = now();
              }
              lot.saleKg = lot.usedKg = lot.kg;
              lot.end = now();
              lot.status = "complete";
              lot.reason =
                "Direktverkauf · vollständiges Los an " +
                destination.name +
                " übergeben";
              release(lot, destination);
            } else {
              const { thaw, film, feed } = r.upper;
              lot.reason = "Auftauen und Bereitstellen";
              const delay = (b.material.thaw + b.material.warm) * 60;
              after(delay, () => {
                log(
                  lot,
                  thaw.id,
                  "move",
                  "Zur Film Line",
                  now(),
                  now() + minutes(feed),
                  { from: thaw.id, to: film.id, units: n },
                );
                after(feed, () => {
                  lot.ready = now();
                  lot.reason = "Warten auf Laborfreigabe";
                  releaseGate();
                });
              });
            }
          },
          {
            from: from.id,
            to: to.id,
            units: group.length,
            depart: () => {
              for (const u of group)
                if (inbound) u.pickup = now();
                else u.exit = now();
              departed += group.length;
              if (!inbound) checkAge();
              if (departed !== n) return;
              if (inbound) {
                calendar.held.delete(mixer.id);
                lot.mixerFree = now();
                log(
                  lot,
                  mixer.id,
                  "blocked",
                  "Warten auf letzte Abholung · " + b.outbound.name,
                  lot.batchEnd!,
                  now(),
                );
              } else release(lot, freezer);
            },
          },
        );
      }
    }
    calendar.at(order.release, () => {
      lot.reason = "Warten auf " + mixer.name;
      calendar.enqueue({
        lot,
        priority,
        machine: mixer,
        recipe: b.mixRecipe,
        resin: r.resin,
        label: b.mixStep.name,
        begin: () => {
          lot.reason = "Harzproduktion läuft";
        },
        done: () => {
          lot.batchEnd = now();
          lot.reason = "Los wartet auf Abholung";
          calendar.held.add(mixer.id);
          checkAge();
          qc(mixer, b.mixStep, () => {
            lot.labEnd = now();
            releaseGate();
          });
          after(b.unload, () => occupy(lot, freezer, () => transfer(true)));
        },
      });
    });
  }
  for (const d of demands) if (d.lot.status === "open") schedule(d);
  calendar.run();
  for (const h of held.slice()) release(h.lot, h.asset);
  for (const {
    need: { asset, since, lot },
  } of pending)
    log(
      lot,
      asset.id,
      "wait",
      "Keine freie Fläche · " + asset.name,
      since,
      lot.end ?? WEEK,
    );
  for (const lot of result.lots) {
    if (lot.batchEnd !== undefined && lot.mixerFree === undefined)
      log(
        lot,
        demands.find((d) => d.lot === lot)!.route.upper.mixer.id,
        "blocked",
        "Warten auf Abholung",
        lot.batchEnd,
        WEEK,
      );
    if (lot.status === "open" && lot.items.length)
      lot.reason =
        "Im Werk · " +
        lot.items.filter((i) => i.kind === "slit" && i.release !== undefined)
          .length +
        " Schneidaufträge freigegeben";
    result.area += lot.area;
    result.saleKg += lot.saleKg ?? 0;
  }
  for (const order of plan.orders) {
    const lots = result.lots.filter((l) => l.orderId === order.id);
    if (
      lots.length === order.batches &&
      lots.every((l) => l.status === "complete" && l.end! <= order.due)
    )
      result.onTime++;
  }
  result.events.sort((a, b) => a.start - b.start || a.end - b.end);
  return result;
}
