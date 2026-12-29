import type { Person, Shift, Site } from "./model";
import { codeFor, type TeamKind } from "./resources";

// Only new copies of the demonstration receive illustrative resources.
// Keep the two existing department positions per shift in both teams.
export function exampleResources(): Pick<
  Site,
  "teams" | "vehicles" | "labDevices"
> {
  function roster(team: TeamKind, stations: string[]): Person[] {
    const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
    return shifts.flatMap((shift, i) =>
      stations.map((station, j) => {
        const id = codeFor(team, 2 * i + j + 1);
        const skills =
          team === "Warehouse" && j === 0 ? [station, "lift"] : [station];
        return { id, name: id, shift, skills, assignment: station };
      }),
    );
  }
  return {
    vehicles: [
      {
        id: "train",
        name: "Tugger 01",
        type: "tugger",
        slots: 4,
        payloadKg: 3200,
        speedKmh: 8,
        status: "available",
      },
      {
        id: "shuttle",
        name: "Cold shuttle",
        type: "truck",
        slots: 4,
        payloadKg: 2700,
        speedKmh: 10,
        refrigerated: true,
        status: "available",
      },
      {
        id: "lift",
        name: "Forklift 01",
        type: "forklift",
        slots: 1,
        payloadKg: 2000,
        speedKmh: 6,
        status: "maintenance",
      },
    ],
    labDevices: [
      {
        id: "bench-a",
        name: "Test bench A",
        status: "available",
        labId: "lab",
      },
      {
        id: "bench-b",
        name: "Test bench B",
        status: "available",
        labId: "lab",
      },
    ],
    teams: {
      Warehouse: roster("Warehouse", ["train", "shuttle"]),
      Lab: roster("Lab", ["bench-a", "bench-b"]),
    },
  };
}
