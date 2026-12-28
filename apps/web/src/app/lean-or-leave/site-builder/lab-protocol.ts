import type { LabWork } from "./model";
import type { ProcessGraph } from "./process-v7";

// Explicit, editable examples. Stored workflows do not inherit either.
export const incomingMinutes = { min: 150, mode: 180, max: 210 } as const;
export const automaticInspection: LabWork = {
  people: 1,
  preparation: 15,
  attended: false,
  review: 15,
};
export const exampleLabWork: LabWork = {
  people: 1,
  preparation: 5,
  attended: false,
  review: 5,
};

export function validLabWork(value: unknown): value is LabWork {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { people, preparation, attended, review } = value as LabWork;
  return (
    Object.keys(value).length === 4 &&
    Number.isInteger(people) &&
    people >= 1 &&
    people <= 30 &&
    [preparation, review].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 1_000_000,
    ) &&
    typeof attended === "boolean" &&
    (attended || preparation + review > 0)
  );
}

// Preparation and review each reserve the Lab team only. The measuring
// instrument is reserved together with its crew, or on its own if automatic.
export function inspectionSteps(
  labId: string,
  work: LabWork | undefined,
  minutes: number,
  label: string,
  incoming?: number[],
) {
  const blocks: ProcessGraph["blocks"] = [];
  const edges: ProcessGraph["edges"] = [];
  if (work?.preparation) {
    blocks.push({
      id: "lab-prep",
      name: "Prepare sample for measurement",
      kind: "activity",
      owner: "Lab",
      minutes: work.preparation,
      people: work.people,
      ...(incoming && { inputRequired: true }),
    });
    edges.push({ from: "lab-prep", to: "inspect", kind: "material" });
  }
  blocks.push({
    id: "inspect",
    name: label,
    kind: "activity",
    owner: "Lab",
    ...(incoming || work?.preparation ? { inputRequired: true } : {}),
    assetId: labId,
    minutes,
    ...(work && { people: work.attended ? work.people : 0 }),
    ...(incoming && {
      durationDistribution: {
        kind: "triangular",
        params: incoming,
        origin: "assumption",
      },
    }),
  });
  if (work?.review) {
    blocks.push({
      id: "lab-review",
      name: "Review test result",
      kind: "activity",
      owner: "Lab",
      minutes: work.review,
      people: work.people,
    });
    edges.push({ from: "inspect", to: "lab-review", kind: "information" });
  }
  return {
    blocks,
    edges,
    start: blocks[0].id,
    release: blocks[blocks.length - 1].id,
  };
}

export function exampleInspectionSteps(
  labId: string,
  work: LabWork = { people: 1, preparation: 0, attended: true, review: 0 },
) {
  // Keep the 150–210 min range for the whole inspection, even when some
  // of the work is done before the bench is booked or after it is freed.
  if (
    !validLabWork(work) ||
    work.preparation + work.review >= incomingMinutes.min
  )
    throw Error(
      "The shortest incoming test must leave at least one minute for measurement.",
    );
  const { min, mode, max } = incomingMinutes;
  const measurement = [min, mode, max].map(
    (t) => t - work.preparation - work.review,
  );
  return inspectionSteps(
    labId,
    work,
    measurement[1],
    "Inspect incoming sample",
    measurement,
  );
}
