import type { Person } from "./model";
import type { Role } from "./team-coverage";

export const rosterPrefix = {
  Production: "P",
  Warehouse: "W",
  Lab: "L",
} as const satisfies Record<Role, string>;

// Keep existing codes stable through edits, reorderings and deletions. Only
// operational fields ever travel with a person in a saved plant.
export function codedRoster(rows: Person[], prefix: "P" | "W" | "L"): Person[] {
  const allowed = (id: string) =>
    id.startsWith(prefix) && /^[PWL][0-9]{3,8}$/.test(id);
  const taken = new Set(rows.filter((p) => allowed(p.id)).map((p) => p.id));
  let index = 1;
  return rows.map(
    ({ id, skills, training, absence, shift, rotation, assignment }) => {
      if (!allowed(id)) {
        do {
          id = prefix + String(index++).padStart(3, "0");
        } while (taken.has(id));
        taken.add(id);
      }
      return {
        id,
        name: id,
        skills,
        ...(training?.length ? { training } : {}),
        ...(absence ? { absence } : {}),
        shift,
        ...(rotation ? { rotation } : {}),
        ...(assignment ? { assignment } : {}),
      };
    },
  );
}

// Keep local identities out of assistant catalogues, including their revision
// keys. Imported non-code IDs can map to a different code after reordering.
export function rosterRevision(id: string) {
  let n = 2166136261;
  for (let i = 0; i < id.length; i++)
    n = Math.imul(n ^ id.charCodeAt(i), 16777619);
  return n;
}
