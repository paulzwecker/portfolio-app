import type { Asset, Person, Shift } from "./model";

type Station = Pick<Asset, "id" | "crew">;

// Snapshot at full load. Use augmenting paths so a multi-skilled operator can
// move to another station instead of blocking a colleague's only assignment.
export function staffing(stations: Station[], team: Person[], shift: Shift) {
  const people = team.filter((person) => person.shift === shift);
  const assigned = new Map(stations.map(({ id }) => [id, [] as Person[]]));
  const required = stations.reduce((total, station) => total + station.crew, 0);

  function place(person: Person, visited: Set<string>): boolean {
    const choices = stations.filter(
      ({ id }) => person.skills.includes(id) && !visited.has(id),
    );
    for (const { id, crew } of choices) {
      const current = assigned.get(id)!;
      if (current.length < crew) {
        current.push(person);
        return true;
      }
    }

    for (const { id } of choices) {
      if (visited.has(id)) continue;
      visited.add(id);
      const current = assigned.get(id)!;
      const index = current.findIndex((other) => place(other, visited));
      if (index >= 0) {
        current[index] = person;
        return true;
      }
    }
    return false;
  }

  const available: Person[] = [];
  for (const person of people) {
    if (!place(person, new Set())) available.push(person);
  }
  return {
    people,
    assigned,
    available,
    filled: people.length - available.length,
    required,
    shift,
  };
}
