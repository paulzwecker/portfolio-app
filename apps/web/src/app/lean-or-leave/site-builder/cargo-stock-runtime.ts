import { demandReached, DemandTotal } from "./demand-quantity";
import {
  isPreparation,
  preparationSupply,
  type CargoStockEvent,
} from "./cargo-stock";
import type { CargoTransfer } from "./process-cargo";
import type { ProcessBlock, ProcessGraph, ProcessResult } from "./process-v7";
import type { processResources } from "./process-v7-resources";

type Place = { locationId: string; free(): void };
type Carrier = {
  carrierId: string;
  sourceId: string;
  units: Map<string, number>;
  amount: DemandTotal;
  availableAt?: number;
  materialId: string;
  exception: boolean;
  partial?: true;
  quality: CargoStockEvent["quality"];
  state: CargoStockEvent["state"];
  place?: Place;
  reserved?: true;
  reservedFor?: string;
  staging?: Place;
};

// Keys belong to one physical run. A second delivery of the same manifest can
// reuse all of its labels, but cannot take ownership of these storage claims.
export function cargoStockRuntime(
  result: ProcessResult,
  resources: ReturnType<typeof processResources>,
  graph: ProcessGraph,
) {
  const sources = new Map<string, Map<string, Carrier>>();
  const active = new Map<string, Carrier[]>();
  // The same carrier can be seen through a manifest or through material
  // demand. Both indexes point at the same reservation and stock state.
  const byMaterial = new Map<string, Carrier[]>();
  const supplied = new Map<string, DemandTotal>();
  // Keep the original issue order. After weighing, only the unconsumed
  // units can return to inventory, still on their own identified carriers.
  const deliveries = new Map<string, Carrier[]>();
  const supplies = new Map<string, ProcessBlock>();
  const staged = new Map<string, Carrier[]>();
  const consumers = new Map<string, string[]>();
  for (const b of graph.blocks) {
    if (isPreparation(b.cargoAction))
      supplies.set(b.id, preparationSupply(graph, b)!);
    if (b.cargoAction !== "supply" || !b.to) continue;
    const target = graph.edges.find(
      (e) => e.from === b.id && e.kind === "material",
    )!.to;
    const inputs = consumers.get(target) ?? [];
    inputs.push(b.id);
    consumers.set(target, inputs);
  }
  // A putaway started on a given manifest must finish its own pending work.
  const puttingAway = new Map<string, string>();

  function record(
    carrier: Carrier,
    blockId: string,
    at: number,
    credit?: "delivered" | "returned",
  ) {
    const { sourceId, quality, state, place, reserved } = carrier;
    for (const [unitId, remaining] of carrier.units)
      (result.stock ??= []).push({
        sourceId,
        unitId,
        remaining,
        ...(credit && { [credit]: remaining }),
        blockId,
        at,
        quality,
        state,
        ...(place && { locationId: place.locationId }),
        ...(reserved && { reserved }),
        ...(carrier.reservedFor &&
          !carrier.staging && { awaitingPickup: true }),
        ...(carrier.staging && { deliveryPointId: carrier.staging.locationId }),
      });
  }

  function receive(row: CargoTransfer) {
    const { blockId, materialId, at } = row;
    const manifest = sources.get(blockId) ?? new Map<string, Carrier>();
    sources.set(blockId, manifest);
    const key = row.carrierId.trim();
    let carrier = manifest.get(key);
    if (!carrier) {
      carrier = {
        carrierId: key,
        sourceId: blockId,
        materialId,
        units: new Map(),
        amount: DemandTotal.zero,
        exception: false,
        state: "dock",
        quality: "unchecked",
      };
      manifest.set(key, carrier);
      if (!byMaterial.has(materialId)) byMaterial.set(materialId, []);
      byMaterial.get(materialId)!.push(carrier);
    }
    // A missing pack cannot occupy space, but a short pallet still needs review.
    if (row.status !== "matched") carrier.exception = true;
    if (!row.actual) return;
    carrier.units.set(row.id, row.actual);
    carrier.amount = carrier.amount.plus(row.actual);
    (result.stock ??= []).push({
      sourceId: blockId,
      unitId: row.id,
      blockId,
      at,
      quality: carrier.quality,
      state: carrier.state,
      remaining: row.actual,
    });
  }

  function loadsFor(b: ProcessBlock) {
    if (b.cargoAction === "supply")
      return (byMaterial.get(b.materialId!) ?? []).filter(
        (c) =>
          c.units.size &&
          c.state !== "issued" &&
          c.state !== "removed" &&
          c.state !== "remaining",
      );
    const source = sources.get(b.cargoSource!);
    if (!source) return;
    return [...source.values()].filter(
      (c) => c.units.size && (!b.materialId || b.materialId === c.materialId),
    );
  }

  function remainder(b: ProcessBlock) {
    return deliveries
      .get(supplies.get(b.id)!.id)!
      .filter((c) => c.units.size > 0);
  }

  // Commit once, at successful completion. Never alter the original
  // receipt or subtract the full nominal pack from a partial withdrawal.
  function weigh(b: ProcessBlock, now: number) {
    const supply = supplies.get(b.id)!;
    const target = supply.demandQuantity!;
    let total = DemandTotal.zero;
    for (const carrier of deliveries.get(supply.id)!) {
      carrier.amount = DemandTotal.zero;
      for (const [unitId, amount] of carrier.units) {
        const needed = demandReached(total.value, target)
          ? 0
          : target - total.value;
        // Compare cumulative quantities, not a subtraction magnifying the
        // error in the last, much smaller pack (e.g. 1 + 0.001 kg).
        const weighed = demandReached(target, total.plus(amount).value)
          ? amount
          : Math.min(amount, needed);
        const remaining = amount - weighed;
        total = total.plus(weighed);
        if (weighed > 0) carrier.partial = true;
        (result.stock ??= []).push({
          sourceId: carrier.sourceId,
          unitId,
          blockId: b.id,
          at: now,
          quality: carrier.quality,
          state: remaining ? "remaining" : "consumed",
          weighed,
          remaining,
        });
        if (remaining > 0) {
          carrier.units.set(unitId, remaining);
          carrier.amount = carrier.amount.plus(remaining);
        } else carrier.units.delete(unitId);
      }
      carrier.state = carrier.units.size ? "remaining" : "consumed";
      delete carrier.availableAt;
    }
  }

  function emptyPutaway(b: ProcessBlock) {
    return b.cargoAction === "return"
      ? remainder(b).length === 0
      : b.cargoAction === "store" && loadsFor(b)?.length === 0;
  }

  function tripLoad(b: ProcessBlock) {
    const loads = active.get(b.id)!;
    return {
      carrierIds: loads.map((c) => c.carrierId),
      ...(loads.some((c) => c.partial) && {
        carrierAmounts: loads.map((c) => c.amount.value),
      }),
      ...(b.cargoAction === "supply" && {
        sourceIds: loads.map((c) => c.sourceId),
      }),
    };
  }

  function blockingActions(loads: Carrier[]) {
    const pending = new Set(loads);
    return [...active]
      .filter(([, carriers]) => carriers.some((c) => pending.has(c)))
      .map(([id]) => id);
  }

  // Reserve observed, eligible carriers in request order, independently of
  // lift and destination availability. No reservation ever covers future stock.
  function earmark(b: ProcessBlock, now: number) {
    const pending = loadsFor(b)!;
    let amount = supplied.get(b.id) ?? DemandTotal.zero;
    for (const c of pending)
      if (c.reservedFor === b.id) amount = amount.plus(c.amount);
    for (const c of pending
      .filter((c) => !c.reserved && c.availableAt !== undefined)
      .sort((a, b) => a.availableAt! - b.availableAt!)) {
      if (demandReached(amount.value, b.demandQuantity!)) break;
      c.reserved = true;
      c.reservedFor = b.id;
      amount = amount.plus(c.amount);
      record(c, b.id, now);
    }
  }

  function cancelRequests(now: number) {
    for (const carriers of byMaterial.values())
      for (const c of carriers) {
        if (!c.reservedFor) continue;
        const owner = c.reservedFor;
        delete c.reservedFor;
        delete c.reserved;
        record(c, owner, now);
      }
  }

  // The receiving operation takes all of its staged carriers together.
  // A different request using the same point retains its own slots.
  function take(id: string, now: number) {
    let freed = false;
    for (const request of consumers.get(id) ?? []) {
      for (const c of staged.get(request) ?? []) {
        c.staging!.free();
        delete c.staging;
        record(c, request, now);
        freed = true;
      }
      staged.delete(request);
    }
    return freed;
  }

  // A shipment can still be in transit or fail inspection. Only observed
  // carriers contribute to the reason and only eligible ones can be taken.
  function supplyTrip(b: ProcessBlock, pending: Carrier[]) {
    const loads: Carrier[] = [];
    let amount = supplied.get(b.id) ?? DemandTotal.zero;
    // Stable sort preserves receipt order for simultaneous availability.
    const ready = pending
      .filter(
        (c) =>
          (b.to ? c.reservedFor === b.id : !c.reserved) &&
          c.availableAt !== undefined,
      )
      .sort((a, b) => a.availableAt! - b.availableAt!);
    for (const c of ready) {
      loads.push(c);
      amount = amount.plus(c.amount);
      if (
        loads.length === b.carriersPerTrip ||
        demandReached(amount.value, b.demandQuantity!)
      )
        break;
    }
    if (loads.length) return loads;
    const wait = pending.some(
      (c) => c.quality === "testing" || c.quality === "unchecked",
    )
      ? "Waiting for quality release."
      : pending.some((c) => c.quality === "released" && c.state !== "stored")
        ? "Waiting for cargo to reach storage."
        : pending.some((c) => c.reserved && c.quality === "released")
          ? "Cargo already reserved for withdrawal."
          : pending.length
            ? "Cargo blocked by quality control."
            : "Waiting for additional cargo.";
    return { wait, blockers: blockingActions(pending) };
  }

  // Inspect covers the whole manifest. By the time the first withdrawal
  // starts, its disposition is known for both stored and pending carriers.
  function more(b: ProcessBlock) {
    if (b.cargoAction === "supply")
      return !demandReached(supplied.get(b.id)?.value ?? 0, b.demandQuantity!);
    return loadsFor(b)!.some((c) =>
      b.cargoAction === "store"
        ? c.state === "dock"
        : c.state !== "issued" &&
          c.state !== "removed" &&
          c.state !== "remaining" &&
          !c.reserved &&
          c.quality === (b.cargoAction === "remove" ? "blocked" : "released"),
    );
  }

  // Invoked only once personnel, equipment and the calendar are all ready.
  // If a capacity or stock gate fails, the scheduler commits nothing.
  function begin(b: ProcessBlock, now: number) {
    if (isPreparation(b.cargoAction)) {
      const supply = supplies.get(b.id)!;
      if (
        !demandReached(
          supplied.get(supply.id)?.value ?? 0,
          supply.demandQuantity!,
        )
      )
        return { wait: "Waiting for all released carriers at preparation." };
      if (b.cargoAction !== "return") return;
      const loads = remainder(b);
      const slots = resources.claimCargo(
        b.to!,
        loads.map((c) => c.materialId),
      );
      if ("wait" in slots) return slots;
      active.set(b.id, loads);
      loads.forEach((c, i) => {
        c.place = slots[i];
        c.state = "moving";
        record(c, b.id, now);
      });
      return;
    }
    const manifest = loadsFor(b);
    if (!manifest) return { wait: "Waiting for cargo at the dock." };
    let loads = manifest;
    const limit = b.carriersPerTrip;
    switch (b.cargoAction) {
      case "store": {
        const owner = puttingAway.get(b.cargoSource!);
        if (owner && owner !== b.id)
          return { wait: "Cargo already moving or in storage." };
        if (limit) loads = loads.filter((c) => c.state === "dock");
        const slots = resources.claimCargo(
          b.to!,
          loads.map((c) => c.materialId),
          limit,
        );
        if ("wait" in slots) return slots;
        if (loads.length) puttingAway.set(b.cargoSource!, b.id);
        loads = loads.slice(0, slots.length);
        loads.forEach((c, i) => {
          c.place = slots[i];
          c.state = "moving";
        });
        break;
      }
      case "inspect":
        if (loads.some((c) => c.quality !== "unchecked"))
          return { wait: "Cargo already under inspection or checked." };
        for (const c of loads) c.quality = "testing";
        break;
      case "supply": {
        const trip = supplyTrip(b, loads);
        if ("wait" in trip) return trip;
        loads = trip;
        if (b.to) {
          const slots = resources.claimCargo(
            b.to,
            loads.map((c) => c.materialId),
            limit,
            true,
            b,
          );
          if ("wait" in slots) return slots;
          loads = loads.slice(0, slots.length);
          loads.forEach((c, i) => {
            c.staging = slots[i];
          });
        }
        for (const c of loads) c.reserved = true;
        break;
      }
      case "issue":
      case "remove": {
        const remove = b.cargoAction === "remove";
        loads = loads.filter(
          (c) =>
            c.state !== "issued" &&
            c.state !== "removed" &&
            c.state !== "remaining",
        );
        // Preserve the causal link on the critical path even when withdrawal
        // was requested on a separate branch before putaway or inspection.
        const blockers = blockingActions(loads);
        if (!loads.length)
          return {
            wait: remove
              ? "No blocked cargo to remove."
              : "No matching cargo to issue.",
          };
        if (
          limit
            ? !loads.some((c) => c.state === "stored")
            : loads.some((c) => c.state !== "stored")
        )
          return { wait: "Waiting for cargo to reach storage.", blockers };
        if (
          loads.some(
            (c) => c.quality === "testing" || c.quality === "unchecked",
          )
        )
          return {
            wait: remove
              ? "Waiting for quality control."
              : "Waiting for quality release.",
            blockers,
          };
        // One shipment may include both released and held carriers, even
        // for the same material. Each exit takes only its own disposition.
        loads = loads.filter(
          (c) => c.quality === (remove ? "blocked" : "released"),
        );
        if (!loads.length)
          return {
            wait: remove
              ? "No blocked cargo to remove."
              : "Cargo blocked by quality control.",
          };
        if (limit) {
          loads = loads
            .filter((c) => c.state === "stored" && !c.reserved)
            .slice(0, limit);
          if (!loads.length)
            return {
              wait: "Waiting for available cargo in storage.",
              blockers,
            };
        }
        if (loads.some((c) => c.reserved))
          return { wait: "Cargo already reserved for withdrawal." };
        for (const c of loads) c.reserved = true;
        break;
      }
    }
    active.set(b.id, loads);
    for (const c of loads) record(c, b.id, now);
  }

  function finish(
    b: ProcessBlock,
    now: number,
    outcome?: string,
    cancelled = false,
  ) {
    if (b.cargoAction === "weigh" && !cancelled) weigh(b, now);
    const loads = active.get(b.id);
    if (!loads) return;
    active.delete(b.id);
    for (const c of loads) {
      switch (b.cargoAction) {
        case "return":
        case "store":
          c.state = cancelled
            ? b.cargoAction === "return"
              ? "remaining"
              : "dock"
            : "stored";
          if (cancelled) {
            c.place!.free();
            delete c.place;
          }
          break;
        case "inspect":
          c.quality = cancelled
            ? "unchecked"
            : outcome === "released" && !c.exception
              ? "released"
              : "blocked";
          break;
        case "supply":
        case "issue":
        case "remove":
          delete c.reserved;
          delete c.reservedFor;
          if (c.staging) {
            if (cancelled) {
              c.staging.free();
              delete c.staging;
            } else {
              const list = staged.get(b.id) ?? [];
              list.push(c);
              staged.set(b.id, list);
            }
          }
          if (!cancelled) {
            if (b.cargoAction === "supply") {
              const issued = deliveries.get(b.id) ?? [];
              issued.push(c);
              deliveries.set(b.id, issued);
              supplied.set(
                b.id,
                (supplied.get(b.id) ?? DemandTotal.zero).plus(c.amount),
              );
            }
            c.state = b.cargoAction === "remove" ? "removed" : "issued";
            c.place!.free();
            delete c.place;
          }
          break;
      }
      if (c.state === "stored" && c.quality === "released")
        c.availableAt ??= now;
      record(
        c,
        b.id,
        now,
        cancelled
          ? undefined
          : b.cargoAction === "supply"
            ? "delivered"
            : b.cargoAction === "return"
              ? "returned"
              : undefined,
      );
    }
  }

  return {
    receive,
    begin,
    finish,
    emptyPutaway,
    tripLoad,
    more,
    earmark,
    cancelRequests,
    take,
  };
}
