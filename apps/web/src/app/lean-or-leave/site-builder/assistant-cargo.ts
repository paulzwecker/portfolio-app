import { targetId } from "./assistant-types";
import { isCargo, type CargoUnit } from "./process-cargo";

// Only the modelling fields cross the chat boundary. Never send a process
// result or use a material name as a writable reference.
export function describeCargo(units: CargoUnit[]) {
  return units.map(
    ({
      id,
      lot,
      carrierId,
      materialId,
      container,
      unit,
      expected,
      actual,
      damaged,
    }) => ({
      id,
      lot,
      carrierId,
      materialId: targetId("material", materialId),
      container,
      unit,
      expected,
      actual,
      damaged,
    }),
  );
}

export function cargoValue(units?: CargoUnit[]) {
  return units ? JSON.stringify(describeCargo(units)) : "none";
}

export function proposedCargo(value: string, resources: Map<string, string>) {
  const units: unknown = JSON.parse(value);
  if (!isCargo(units)) throw Error("Check each cargo unit.");
  return units.map((u) => {
    const materialId = resources.get(u.materialId);
    if (!materialId)
      throw Error("Choose a confirmed material for each cargo unit.");
    return { ...u, materialId };
  });
}

// Module parameter keys are opaque p handles. A cargo manifest is the only
// parameter containing an array of objects. Its labels can contain commas.
export function processReferences(value: string) {
  if (value.trimStart().startsWith("[")) {
    const units: unknown = JSON.parse(value);
    if (!isCargo(units)) throw Error("Check the proposed cargo list.");
    return units.map((u) => u.materialId);
  }
  return value
    .split(",")
    .map((x) => x.trim())
    .filter((v) => v.includes(":"));
}
