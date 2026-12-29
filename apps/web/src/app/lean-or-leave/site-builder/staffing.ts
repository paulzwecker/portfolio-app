import type { Asset, Person, Shift } from "./model";

type Station = Pick<Asset, "id" | "crew">;

export function qualification(person: Person, station: string) {
  if (person.assignment === station) return "Assigned";
  if (person.skills.includes(station)) return "Qualified";
  return person.training?.includes(station) ? "In training" : "Empty";
}

export function cycleQualification(person: Person, station: string): Person {
  switch (qualification(person, station)) {
    case "Empty":
      return { ...person, training: [...(person.training ?? []), station] };
    case "In training":
      return {
        ...person,
        training: person.training?.filter((id) => id !== station),
        skills: [...person.skills, station],
      };
    case "Qualified":
      // A person can be assigned to only one machine per shift. Moving
      // them leaves their qualification on the previous machine intact.
      return { ...person, assignment: station };
    case "Assigned":
      return {
        ...person,
        assignment: undefined,
        skills: person.skills.filter((id) => id !== station),
        training: person.training?.filter((id) => id !== station),
      };
  }
}

export function canStaff(person: Person, skill: string, station = skill) {
  return (
    (!person.assignment || person.assignment === station) &&
    !person.training?.includes(station) &&
    person.skills.includes(skill)
  );
}

// Reserve explicit assignments first, even when their machine is idle.
// Augmenting paths can still move a flexible operator to another station
// instead of blocking a colleague's only assignment.
export function staffing(stations: Station[], team: Person[], shift: Shift) {
  const people = team.filter((person) => person.shift === shift);
  const assigned = new Map(stations.map(({ id }) => [id, [] as Person[]]));
  const required = stations.reduce((total, station) => total + station.crew, 0);

  function place(person: Person, visited: Set<string>): boolean {
    const choices = stations.filter(
      ({ id }) => !visited.has(id) && canStaff(person, id),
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
      const index = current.findIndex(
        (other) => !other.assignment && place(other, visited),
      );
      if (index >= 0) {
        current[index] = person;
        return true;
      }
    }
    return false;
  }

  const reserve: Person[] = [];
  const available: Person[] = [];
  for (const person of people) {
    if (person.assignment && !place(person, new Set())) reserve.push(person);
  }
  for (const person of people) {
    if (!person.assignment && !place(person, new Set())) available.push(person);
  }
  return {
    people,
    assigned,
    available,
    reserve,
    filled: people.length - available.length - reserve.length,
    required,
    shift,
  };
}
