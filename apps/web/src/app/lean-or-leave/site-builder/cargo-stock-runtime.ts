import type { CargoStockEvent } from "./cargo-stock";
import type { CargoTransfer } from "./process-cargo";
import type { ProcessBlock, ProcessResult } from "./process-v7";
import type { processResources } from "./process-v7-resources";

type Place = { locationId: string; free(): void };
type Carrier = {
  sourceId: string;
  units: string[];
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
        sourceId: blockId,
        materialId,
        units: [],
        exception: false,
        state: "dock",
        quality: "unchecked",
      };
      manifest.set(key, carrier);
    }
    // A missing pack cannot occupy space, but a short pallet still needs review.
    if (row.status !== "matched") carrier.exception = true;
    if (!row.actual) return;
    carrier.units.push(row.id);
    (result.stock ??= []).push({
      sourceId: blockId,
      unitId: row.id,
      blockId,
      at,
      quality: carrier.quality,
      state: carrier.state,
    });
  }

  // Invoked only once personnel, equipment and the calendar are all ready.
  // If a capacity or stock gate fails, the scheduler commits nothing.
  function begin(b: ProcessBlock, now: number) {
    const source = sources.get(b.cargoSource!);
    if (!source) return { wait: "Waiting for cargo at the dock." };
    let loads = [...source.values()].filter(
      (c) => c.units.length && (!b.materialId || b.materialId === c.materialId),
    );
    switch (b.cargoAction) {
      case "store": {
        if (loads.some((c) => c.state !== "dock"))
          return { wait: "Cargo already moving or in storage." };
        const slots = resources.claimCargo(
          b.to!,
          loads.map((c) => c.materialId),
        );
        if ("wait" in slots) return slots;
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
      case "issue":
      case "remove": {
        const remove = b.cargoAction === "remove";
        loads = loads.filter(
          (c) => c.state !== "issued" && c.state !== "removed",
        );
        // Preserve the causal link on the critical path even when withdrawal
        // was requested on a separate branch before putaway or inspection.
        const blockers = [...active]
          .filter(([, carriers]) => carriers.some((c) => loads.includes(c)))
          .map(([id]) => id);
        if (!loads.length)
          return {
            wait: remove
              ? "No blocked cargo to remove."
              : "No matching cargo to issue.",
          };
        if (loads.some((c) => c.state !== "stored"))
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
        case "issue":
        case "remove":
          delete c.reserved;
          if (!cancelled) {
            c.state = b.cargoAction === "issue" ? "issued" : "removed";
            c.place!.free();
            delete c.place;
          }
          break;
      }
      record(c, b.id, now);
    }
  }

  return { receive, begin, finish };
}
