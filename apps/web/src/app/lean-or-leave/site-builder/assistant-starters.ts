import { guide } from "./assistant-guides";
import { machinesWithBaseRecipes } from "./assistant-gaps";
import { codedRoster } from "./coded-roster";
import { rosterCoverage, type Role } from "./team-coverage";
import { isMachine, shiftName, type Site } from "./model";
import { selectionLabel, type RackSelection } from "./rack-selection";
import { isRoom } from "./storage-layout";
import { sketchPrompt } from "./assistant-sketch-example";
import { targetId, type ChatTarget } from "./assistant-types";
import { planningRoutes } from "./week-defaults";

type Starter = {
  kind:
    "guide" | "add" | "details" | "recipe" | "matrix" | "sketch" | "materials";
  title: string;
  detail?: string;
  message: string;
};

export const sampleMaterialsRequest =
  "Use sample materials for the M1 mixing hall.";

// The disconnected sketch has four named anchors. Do not offer its canned
// material assignment for an unrelated imported map or after acceptance.
export function sampleAnchors(targets: ChatTarget[]) {
  if (targets.some((t) => t.id.startsWith("material:") || t.pending)) return;
  function find(label: string, kind: string) {
    const matches = targets.filter(
      (t) => t.label === label && t.current.includes(" · " + kind + " · "),
    );
    return matches.length === 1 ? matches[0].id : undefined;
  }
  const mixer = find("Equipment · M1", "Mixer");
  const store =
    find("Location · Raw store", "Room") ??
    find("Location · Raw store", "Room temperature");
  const delivery = find("Location · M1 delivery", "Delivery point");
  const pickup = find("Location · M1 pickup", "Pickup point");
  if (mixer && store && delivery && pickup)
    return { mixer, store, delivery, pickup };
}

function resourceStarters(
  site: Site,
  targets: ChatTarget[],
  preview: boolean,
  vehicle: boolean,
) {
  const list = (vehicle ? site.vehicles : site.labDevices) ?? [];
  const field = vehicle ? "vehicle" : "device";
  const result: Starter[] = [guide(vehicle ? "fleet" : "devices")];
  const off = list.find(
    (r) =>
      r.status === "maintenance" &&
      targets.some((t) => t.id === targetId(field, r.id)),
  );
  if (off)
    result.push({
      kind: "details",
      title: "Return to service",
      detail: off.name,
      message: preview
        ? "Return “" + off.name + "” to service."
        : "Help me return a " +
          field +
          " from maintenance to service. Confirm which one and check its shift coverage.",
    });
  if (targets.some((t) => t.id.startsWith("create:" + field + ":"))) {
    const names = new Set(list.map((r) => r.name.toLowerCase()));
    const prefix = vehicle ? "Forklift " : "Bench ";
    let n = 1;
    while (names.has(prefix.toLowerCase() + String(n).padStart(2, "0"))) n++;
    const name = prefix + String(n).padStart(2, "0");
    result.push({
      kind: "add",
      title: vehicle ? "Add a vehicle" : "Add a lab device",
      detail: preview
        ? name
        : vehicle
          ? "Type, status and slots"
          : "Status and lab",
      message: preview
        ? vehicle
          ? "Add forklift " + name + " with 1 slot."
          : "Add lab device " + name + "."
        : vehicle
          ? "Help me add a vehicle. Ask for its name, type, status, pallet slots and transport limits."
          : "Help me add lab equipment. Ask for the device name, status and lab on the map.",
    });
  }
  return result;
}

function teamStarters(
  site: Site,
  targets: ChatTarget[],
  preview: boolean,
  team: Role,
  shift?: string,
) {
  const label =
    team === "Warehouse"
      ? "a warehouse worker"
      : team === "Lab"
        ? "a lab technician"
        : "an operator";
  const kind =
    team === "Warehouse"
      ? "warehouse"
      : team === "Lab"
        ? "labstaff"
        : "operator";
  const station =
    team === "Warehouse" ? "vehicle" : team === "Lab" ? "device" : "equipment";
  const result: Starter[] = [
    guide(
      team === "Warehouse"
        ? "warehouseTeam"
        : team === "Lab"
          ? "labTeam"
          : "crew",
    ),
  ];
  const first = targets.find((t) => t.id === "create:" + kind + ":1");
  if (first?.current.startsWith("Planned positions")) {
    result.push({
      kind: "add",
      title: "Create profiles",
      detail: "Keep planned shift totals",
      message:
        "Create " + team.toLowerCase() + " profiles from planned positions.",
    });
  } else if (first && shift) {
    const model = rosterCoverage(site, team);
    const row = model.coverage.find(
      (r) => shiftName[r.shift] + " shift" === shift,
    );
    if (!row) return result;
    const vacancy = row.gaps.find(({ station: r }) =>
      targets.some((t) => t.id === targetId(station, r.id)),
    )?.station;
    // Coverage can already use a qualified person without a fixed assignment.
    // Pinning such a match is useful, but must not be presented as filling a gap.
    const match =
      !vacancy &&
      model.machines.find(
        (m) =>
          row.assigned.get(m.id)?.some((p) => !p.assignment) &&
          targets.some((t) => t.id === targetId(station, m.id)),
      );
    const member =
      match && row.assigned.get(match.id)?.find((p) => !p.assignment);
    const candidate =
      member &&
      codedRoster(
        model.roster,
        team === "Warehouse" ? "W" : team === "Lab" ? "L" : "P",
      )[model.roster.indexOf(member)];
    if (
      candidate &&
      match &&
      targets.some((t) => t.id === targetId(kind, candidate.id))
    )
      result.push({
        kind: "details",
        title: "Confirm assignment",
        detail: candidate.id + " · " + match.name,
        message: preview
          ? "Assign " + candidate.id + " to “" + match.name + "”."
          : "Check the selected shift. Suggest a fixed assignment for a qualified person currently covering a station without an assignment.",
      });
    else
      result.push({
        kind: "add",
        title: vacancy ? "Add shift cover" : "Add a person",
        detail: shift + (vacancy ? " · " + vacancy.name : ""),
        message: preview
          ? "Add " +
            label +
            " on " +
            shift.toLowerCase() +
            (vacancy ? " for “" + vacancy.name + "”" : "") +
            "."
          : "Help me add " +
            label +
            " to the selected shift. Check for coverage gaps and confirm qualifications before suggesting an assignment.",
      });
  }
  if (team !== "Production")
    result.push(guide(team === "Warehouse" ? "fleet" : "devices"));
  return result;
}

export function conversationStarters(
  site: Site,
  targets: ChatTarget[],
  assetId?: string,
  preview = false,
  section = "Plant map",
  location = "",
  rackSelection?: RackSelection,
): Starter[] {
  if (targets.some((t) => t.pending)) return [];
  const machines = site.assets.filter(isMachine);
  const active = site.assets.find((a) => a.id === assetId);
  const map = section === "Plant map";
  if (section === "Equipment" && location.startsWith("Recipe library"))
    return [
      {
        ...guide("library"),
        detail: location.split(" · ")[1] ?? "By equipment type",
      },
      guide("material"),
    ];
  if (section === "Processes")
    return [guide(site.products.length ? "process" : "operations")];
  if (section === "People") {
    const [page, shift] = location.split(" · ");
    switch (page) {
      case "Production":
      case "Warehouse":
      case "Lab":
        return teamStarters(site, targets, preview, page, shift);
      case "Transport vehicles":
      case "Lab equipment":
        return resourceStarters(
          site,
          targets,
          preview,
          page === "Transport vehicles",
        );
      case "Shift settings":
        return [
          guide("shifts"),
          ...(targets.some((t) => t.id === "breaks:policy")
            ? [
                {
                  kind: "details" as const,
                  title: "Edit break rules",
                  detail: "Production shifts",
                  message: site.shiftPolicy?.enabled
                    ? "Disable breaks"
                    : "Enable staggered breaks",
                },
              ]
            : []),
        ];
      default:
        return [guide("crew")];
    }
  }
  if (section === "Plan")
    return [guide(planningRoutes(site).routes.length ? "orders" : "route")];
  if (section === "Simulate") return [guide("simulation")];
  if (section === "Intake") return [guide("data")];
  if (
    section === "Equipment" &&
    (location === "Add equipment" || !machines.length)
  )
    return [guide("equipment")];
  const selected = active && isMachine(active) ? active : undefined;
  const machine = selected ?? (machines.length === 1 ? machines[0] : undefined);
  const sample = preview && !site.materials?.length && sampleAnchors(targets);
  const sampleMaterials: Starter = {
    kind: "materials",
    title: "Try sample materials",
    detail: "Two inputs and a resin",
    message: sampleMaterialsRequest,
  };
  if (section === "Materials") {
    if (sample) return [sampleMaterials, guide("material")];
    return site.materials?.length
      ? [guide("links"), guide("fit"), guide("material")]
      : [guide("material")];
  }
  const starters: Starter[] = [];
  if (map) {
    const used = new Set(site.assets.map((a) => a.name.trim().toLowerCase()));
    let n = 1;
    while (used.has("m" + n)) n++;
    starters.push({
      kind: "add",
      title: machines.length ? "Add another machine" : "Add first machine",
      detail: preview ? "Mixer M" + n : "Capacity and crew",
      message: preview
        ? "Add mixer M" + n + "."
        : "Help me add " +
          (machines.length ? "another machine" : "my first machine") +
          ". Ask for its type, name, capacity and crew before proposing it on the map.",
    });
    if (active?.kind === "hall") starters.unshift(guide("room"));
    else if (active && isRoom(active)) {
      starters.unshift(
        {
          kind: "add",
          title: "Add a gate",
          detail: active.name,
          message: "Add a gate to the selected room.",
        },
        guide("gate"),
        guide("rack"),
      );
    } else if (active?.kind === "rack" || active?.kind === "buffer") {
      const rack = active.kind === "rack";
      const assignments: Starter[] = [];
      if (!rack || rackSelection?.length) {
        const area = rack ? "selected slots" : "selected buffer";
        const detail = rack ? selectionLabel(rackSelection!) : active.name;
        for (const usage of ["delivery", "pickup"])
          assignments.push({
            kind: "details",
            title: "Shared " + usage,
            detail,
            message: "Use the " + area + " for shared " + usage + ".",
          });
        if (rack && site.materials?.length) {
          const material = site.materials.find((m) =>
            targets.some((t) => t.id === targetId("material", m.id)),
          );
          if (material)
            assignments.push({
              kind: "materials",
              title: "Shared Kanban",
              detail: preview ? material.name : detail,
              message: preview
                ? "Use the selected slots for shared Kanban with “" +
                  material.name +
                  "”."
                : "Use the selected slots for shared Kanban. Ask which material to reserve.",
            });
        }
      }
      starters.unshift(...assignments, guide(rack ? "slots" : "buffer"));
    } else if (
      active?.kind === "inbound" ||
      active?.kind === "outbound" ||
      active?.kind === "kanban"
    )
      starters.push(guide("handoff"));
    else if (site.assets.length && !active && !machine) {
      starters.push(
        guide(
          site.assets.some(isRoom)
            ? "rack"
            : site.assets.some((a) => a.kind === "hall")
              ? "room"
              : "building",
        ),
      );
    }
    if (sample) starters.push(sampleMaterials);
    if (!site.assets.length)
      starters.push({
        kind: "sketch",
        title: preview ? "Sketch a mixing hall" : "Start from a floor plan",
        detail: preview ? "Sample layout with M1" : "Scale a sketch",
        message: preview
          ? sketchPrompt
          : "Help me map a floor plan. What reference length and layout details do you need?",
      });
  }
  // A multi-machine map needs a real selection before offering to edit
  // a specific machine. Never silently choose the last one on the map.
  if (!machine || (map && active && !selected)) return starters;
  if (
    preview &&
    !targets.some((t) => t.id === targetId("equipment", machine.id))
  )
    return starters.length ? starters : [guide("equipment")];
  // Connected starters never insert local names or model values into a
  // message. The current selection is part of the opt-in plant context.
  const subject = preview
    ? "“" + machine.name + "”"
    : selected
      ? "the selected machine"
      : "the only machine";
  const detail = machine.name;
  starters.push({
    kind: "details",
    title: "Check equipment details",
    detail,
    message: preview
      ? "Check equipment details for " + subject + "."
      : "Check the capacity, crew and route approvals for " +
        subject +
        ". Ask me for missing data before proposing changes.",
  });
  if (!preview && machine.kind === "mixer") {
    starters.push({
      kind: "materials",
      title: site.materials?.length
        ? "Check material links"
        : "Set up materials",
      detail: "Storage, delivery and pickup",
      message:
        "Help me link the raw materials and output resin for " +
        subject +
        " to storage, delivery and pickup. Reuse existing entries. Ask about missing package sizes, units and storage conditions.",
    });
  }
  const recipes =
    !!machine.recipes?.length || machinesWithBaseRecipes(site).has(machine.id);
  const matrix = !!(
    machine.changeovers?.length || machine.changeEvents?.times.length
  );
  starters.push(
    {
      kind: "recipe",
      title: recipes ? "Review recipes" : "Set up a recipe",
      detail,
      message:
        "How do I " +
        (recipes ? "review the recipes" : "set up a recipe") +
        " for " +
        subject +
        "?",
    },
    {
      kind: "matrix",
      title: matrix ? "Review changeovers" : "Set up changeovers",
      detail,
      message:
        "How do I " +
        (matrix ? "review" : "set up") +
        " the changeover matrix for " +
        subject +
        "?",
    },
  );
  if (section === "Equipment") {
    const priority =
      location === "Changeover matrix"
        ? "matrix"
        : location === "Equipment details"
          ? "details"
          : "recipe";
    starters.sort(
      (a, b) => Number(b.kind === priority) - Number(a.kind === priority),
    );
    if (sample && machine.name === "M1") starters.push(sampleMaterials);
  }
  return starters;
}
