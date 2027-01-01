import { demandReached, DemandTotal } from "./demand-quantity";
import type { CargoStockEvent } from "./cargo-stock";
import type { CargoTransfer } from "./process-cargo";
import type { ProcessBlock, ProcessResult } from "./process-v7";
import type { processResources } from "./process-v7-resources";

type Place = { locationId: string; free(): void };
type Carrier = {
  carrierId: string;
  sourceId: string;
  units: string[];
  amount: DemandTotal;
  availableAt?: number;
  materialId: string;
  exception: boolean;
  quality: CargoStockEvent["quality"];
  state: CargoStockEvent["state"];
  place?: Place;
  reserved?: true;
};

// Keys belong to one physical run. A second delivery of the same manifest can
// reuse all of its labels, but cannot take ownership of these storage claims.
export function cargoStockRuntime(
  result: ProcessResult,
  resources: ReturnType<typeof processResources>,
) {
  const sources = new Map<string, Map<string, Carrier>>();
  const active = new Map<string, Carrier[]>();
  // The same carrier can be seen through a manifest or through material
  // demand. Both indexes point at the same reservation and stock state.
  const byMaterial = new Map<string, Carrier[]>();
  const supplied = new Map<string, DemandTotal>();
  // A putaway started on a given manifest must finish its own pending work.
  const puttingAway = new Map<string, string>();

  function record(carrier: Carrier, blockId: string, at: number) {
    const { sourceId, quality, state, place, reserved } = carrier;
    for (const unitId of carrier.units)
      (result.stock ??= []).push({
        sourceId,
        unitId,
        blockId,
        at,
        quality,
        state,
        ...(place && { locationId: place.locationId }),
        ...(reserved && { reserved }),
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
        units: [],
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
    carrier.units.push(row.id);
    carrier.amount = carrier.amount.plus(row.actual);
    (result.stock ??= []).push({
      sourceId: blockId,
      unitId: row.id,
      blockId,
      at,
      quality: carrier.quality,
      state: carrier.state,
    });
  }

  function loadsFor(b: ProcessBlock) {
    if (b.cargoAction === "supply")
      return (byMaterial.get(b.materialId!) ?? []).filter(
        (c) => c.units.length && c.state !== "issued" && c.state !== "removed",
      );
    const source = sources.get(b.cargoSource!);
    if (!source) return;
    return [...source.values()].filter(
      (c) => c.units.length && (!b.materialId || b.materialId === c.materialId),
    );
  }

  function emptyPutaway(b: ProcessBlock) {
    return b.cargoAction === "store" && loadsFor(b)?.length === 0;
  }

  function tripLoad(b: ProcessBlock) {
    const loads = active.get(b.id)!;
    return {
      carrierIds: loads.map((c) => c.carrierId),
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

  // A shipment can still be in transit or fail inspection. Only observed
  // carriers contribute to the reason and only eligible ones can be taken.
  function supplyTrip(b: ProcessBlock, pending: Carrier[]) {
    const loads: Carrier[] = [];
    let amount = supplied.get(b.id) ?? DemandTotal.zero;
    // Stable sort preserves receipt order for simultaneous availability.
    const ready = pending
      .filter((c) => !c.reserved && c.availableAt !== undefined)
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
          !c.reserved &&
          c.quality === (b.cargoAction === "remove" ? "blocked" : "released"),
    );
  }

  // Invoked only once personnel, equipment and the calendar are all ready.
  // If a capacity or stock gate fails, the scheduler commits nothing.
  function begin(b: ProcessBlock, now: number) {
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
        for (const c of loads) c.reserved = true;
        break;
      }
      case "issue":
      case "remove": {
        const remove = b.cargoAction === "remove";
        loads = loads.filter(
          (c) => c.state !== "issued" && c.state !== "removed",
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
    const loads = active.get(b.id);
    if (!loads) return;
    active.delete(b.id);
    for (const c of loads) {
      switch (b.cargoAction) {
        case "store":
          c.state = cancelled ? "dock" : "stored";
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
          if (!cancelled) {
            if (b.cargoAction === "supply")
              supplied.set(
                b.id,
                (supplied.get(b.id) ?? DemandTotal.zero).plus(c.amount),
              );
            c.state = b.cargoAction === "remove" ? "removed" : "issued";
            c.place!.free();
            delete c.place;
          }
          break;
      }
      if (c.state === "stored" && c.quality === "released")
        c.availableAt ??= now;
      record(c, b.id, now);
    }
  }

  return { receive, begin, finish, emptyPutaway, tripLoad, more };
}
