import type { Person } from "./model";

// Keep existing codes stable through edits, reorderings and deletions. Only
// operational fields ever travel with a person in a saved plant.
export function codedRoster(rows: Person[], prefix: "P" | "W" | "L"): Person[] {
  const allowed = (id: string) =>
    id.startsWith(prefix) && /^[PWL][0-9]{3,8}$/.test(id);
  const taken = new Set(rows.filter((p) => allowed(p.id)).map((p) => p.id));
  let index = 1;
  return rows.map(({ id, skills, shift, assignment }) => {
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
      shift,
      ...(assignment ? { assignment } : {}),
    };
  });
}
