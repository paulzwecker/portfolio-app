import { namedRecipes } from "./assistant-recipe-names";
import {
  durationExamples,
  stockDurationExample,
  largerTripExamples,
  smallerOrders,
  earlierStarts,
  cargoExamples,
  alternativeExamples,
} from "./assistant-process-examples";
import { guide } from "./assistant-guides";
import { machinesWithBaseRecipes } from "./assistant-gaps";
import { codedRoster, rosterPrefix } from "./coded-roster";
import { weekdays } from "./shift-model";
import { coverageAt, rosterCoverage, type Role } from "./team-coverage";
import { isMachine, shiftName, type Site } from "./model";
import { selectionLabel, type RackSelection } from "./rack-selection";
import { isRoom } from "./storage-layout";
import { sketchPrompt } from "./assistant-sketch-example";
import { targetId, type ChatTarget } from "./assistant-types";
import { isSale } from "./week-model";
import { planningRoutes } from "./week-defaults";
import { fillingMaterial, fillingIssue } from "./resin-filling";

type Starter = {
  kind:
    "guide" | "add" | "details" | "recipe" | "matrix" | "sketch" | "materials";
  title: string;
  detail?: string;
  // Include only these matching targets on an unedited starter. Keep names
  // out of the user's message when plant context is off.
  contextIds?: string[];
  // Local only. Identical relative prompts can refer to different activities.
  stockSelection?: string;
  message: string;
};

export function staleStockStarter(
  selection: string | undefined,
  starters: Starter[],
) {
  return (
    selection !== undefined &&
    !starters.some((s) => s.stockSelection === selection)
  );
}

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
      contextIds: [targetId(field, off.id)],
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

// The anonymous People context contains the exact time from the coverage
// picker. Never fall back to a nominal team shift when the time is missing.
function coverageMinute(week: string, dayTime?: string) {
  const match = dayTime?.match(/^(\w{3}) ([01]\d|2[0-3]):([0-5]\d)$/);
  const number = Number(week.match(/^Week ([1-9]\d?)$/)?.[1]);
  if (!match || !number || number > 52) return;
  const day = weekdays.indexOf(match[1]);
  if (day < 0) return;
  return (
    ((number - 1) * 7 + day) * 1440 +
    Number(match[2]) * 60 +
    Number(match[3]) -
    360
  );
}

// Recommend enabling optional shifts only if they increase actual coverage.
// Multiple schedules can help with the same gap. Leave the choice to the user.
function optionalCover(
  site: Site,
  { machines, roster }: ReturnType<typeof rosterCoverage>,
  at: number,
  filled: number,
) {
  const models = site.shiftModels ?? [];
  const options = models.filter((m) => {
    if (
      !m.duties.some((d) => d.days.includes("O")) ||
      !roster.some((p) => p.rotation?.modelId === m.id)
    )
      return false;
    const duties = m.duties.map((d) => ({
      ...d,
      days: d.days.replaceAll("O", "X"),
    }));
    const shiftModels = models.map((x) => (x === m ? { ...m, duties } : x));
    return (
      coverageAt({ ...site, shiftModels }, machines, roster, at).filled > filled
    );
  });
  return options.length === 1 ? options[0] : undefined;
}

function teamStarters(
  site: Site,
  targets: ChatTarget[],
  preview: boolean,
  team: Role,
  shift?: string,
  dayTime?: string,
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
  } else if (shift) {
    const model = rosterCoverage(site, team);
    const at = coverageMinute(shift, dayTime);
    const row =
      at === undefined
        ? model.coverage.find((r) => shiftName[r.shift] + " shift" === shift)
        : coverageAt(site, model.machines, model.roster, at);
    if (!row) return result;
    const visible = (id: string) => targets.some((t) => t.id === id);
    const normalized = (name: string) =>
      name.normalize("NFC").trim().toLowerCase();
    const unique = (id: string, name: string) =>
      visible(targetId(station, id)) &&
      model.machines.filter((m) => normalized(m.name) === normalized(name))
        .length === 1;
    const vacancy = row.gaps.find(({ station: r }) =>
      unique(r.id, r.name),
    )?.station;

    const extra =
      at !== undefined &&
      row.gaps.length > 0 &&
      optionalCover(site, model, at, row.filled);
    if (extra && visible("rotation:" + extra.id))
      result.push({
        kind: "details",
        title: "Enable optional shifts",
        contextIds: [targetId("rotation", extra.id)],
        detail: extra.name + " · All optional shifts",
        message: preview
          ? "Enable optional shifts for " + extra.name
          : "Check which model's optional shifts would improve coverage at the selected time. Confirm the model and all affected shifts before proposing a change.",
      });

    // Pin only a real auto-match. A rotating member in the duty snapshot
    // may be a temporary copy with a different shift from the saved profile.
    const codes = codedRoster(model.roster, rosterPrefix[team]);
    const match =
      !row.gaps.length &&
      model.machines.find(
        (m) =>
          row.assigned.get(m.id)?.some((p) => !p.assignment) &&
          unique(m.id, m.name),
      );
    const member =
      match && row.assigned.get(match.id)?.find((p) => !p.assignment);
    const candidate =
      member && codes[model.roster.findIndex((p) => p.id === member.id)];
    const fixed = shiftName[row.shift] + " shift";
    if (candidate && match && visible(targetId(kind, candidate.id)))
      result.push({
        kind: "details",
        title: "Confirm assignment",
        detail: candidate.id + " · " + match.name,
        contextIds: [targetId(kind, candidate.id), targetId(station, match.id)],
        message: preview
          ? "Assign " + candidate.id + " to “" + match.name + "”."
          : "Check the selected coverage. Suggest a fixed assignment for a qualified person currently covering a station without an assignment.",
      });
    else if (first && (vacancy || (!row.gaps.length && at === undefined)))
      result.push({
        kind: "add",
        title:
          at !== undefined
            ? "Add fixed shift cover"
            : vacancy
              ? "Add shift cover"
              : "Add a person",
        detail: fixed + (vacancy ? " · " + vacancy.name : ""),
        contextIds: [
          first.id,
          ...(vacancy ? [targetId(station, vacancy.id)] : []),
        ],
        message: preview
          ? "Add " +
            label +
            " on " +
            fixed.toLowerCase() +
            (vacancy ? " for “" + vacancy.name + "”" : "") +
            "."
          : "Help me add " +
            label +
            " on the fixed " +
            fixed.toLowerCase() +
            ". Confirm the schedule and qualifications before suggesting an assignment.",
      });
    if (at !== undefined) {
      result.push({
        ...guide("shifts"),
        detail: "Shift models, teams and absence",
      });
    }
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
  if (section === "Processes") {
    const field = targets.find(
      (t) =>
        t.id.startsWith("workflow:") &&
        t.label.startsWith(location + " · ") &&
        t.unit === "min",
    );
    if (field && location) {
      const current = Number(field.current);
      const next = current > 10070 ? current - 10 : current + 10;
      return [
        guide("process"),
        {
          kind: "details",
          title: "Adjust " + location,
          detail:
            field.label.split(" · ")[1] +
            " · " +
            current +
            " → " +
            next +
            " min",
          message: "Set " + field.label + " to " + next + " min.",
          contextIds: [field.id],
        },
      ];
    }
    const suggestions: Starter[] = [
      guide(site.products.length ? "process" : "operations"),
    ];
    const step = stockDurationExample(targets);
    const block =
      step &&
      site.workflows?.find((w) => targetId("process", w.id) === step.id)?.graph
        .blocks[Number(step.ref.slice(1)) - 1];
    if (step && block) {
      const { name, action, minutes } = step;
      const delta = action === "preheat" ? 30 : 5;
      const next =
        minutes + delta > 1_000_000 ? minutes - delta : minutes + delta;
      suggestions.push({
        kind: "details",
        title: {
          store: "Adjust putaway time",
          inspect: "Adjust inspection time",
          issue: "Adjust issue time",
          remove: "Adjust removal time",
          supply: "Adjust supply time",
          preheat: "Adjust preheating time",
          weigh: "Adjust weighing time",
          return: "Adjust return time",
        }[action],
        stockSelection: JSON.stringify([step.id, block.id, action, minutes]),
        detail: name + " · " + minutes + " → " + next + " min",
        message: preview
          ? "Change the selected step “" +
            name +
            "” from " +
            minutes +
            " min to " +
            next +
            " min."
          : "Change only the duration of the selected stock action. " +
            (next > minutes ? "Increase" : "Decrease") +
            " it by " +
            delta +
            " min. Keep its material flow, quantities and shared settings unchanged.",
      });
    }
    if (preview) {
      const examples = durationExamples(targets);
      const late = examples.filter(
        (v) => v.preparing && v.inspection && v.use === 2 && v.minutes === 45,
      );
      if (late.length === 1) {
        const { name, moduleName } = late[0];
        suggestions.push({
          kind: "details",
          title: "Delay the second inspection",
          detail: "Use 2 · 45 → 600 min · Check when weighing can start",
          message:
            "Set “" +
            name +
            "” to 600 min for use 2 of “" +
            moduleName +
            "” only.",
        });
      }
      const starts = earlierStarts(targets);
      if (starts.length === 1) {
        const { name } = starts[0];
        suggestions.push({
          kind: "details",
          title: "Try an earlier start",
          detail: name + " · 140 → 100 min",
          message: "Move “" + name + "” from 140 min to 100 min.",
        });
      }
      const orders = smallerOrders(targets);
      if (orders.length === 1) {
        const { name } = orders[0];
        suggestions.push({
          kind: "details",
          title: "Try a smaller order",
          detail: name + " · 1200 → 800 kg",
          message:
            "Try a minimum of 800 kg for “" + name + "” instead of 1200 kg.",
        });
      }
      const cargo = cargoExamples(targets);
      const entry = cargo.find((v) => v.focused) ?? cargo[0];
      if (entry) {
        const { short, name, use, moduleName } = entry;
        suggestions.push({
          kind: "details",
          title: "Correct a short delivery",
          detail:
            moduleName +
            " · Use " +
            use +
            " · " +
            short.id +
            " · " +
            short.actual +
            " → " +
            short.expected +
            " " +
            short.unit,
          message:
            "Set the actual quantity of “" +
            short.id +
            "” to the expected amount for “" +
            name +
            "” in use " +
            use +
            " of “" +
            moduleName +
            "”.",
        });
      }
      const alternatives = alternativeExamples(targets);
      const option = alternatives.find((v) => v.focused) ?? alternatives[0];
      if (option) {
        suggestions.push({
          kind: "details",
          title: "Try the preferred resource only",
          detail:
            option.moduleName + " · Use " + option.use + " · " + option.name,
          message:
            "Use only the preferred resource for “" +
            option.name +
            "” in use " +
            option.use +
            " of “" +
            option.moduleName +
            "”.",
        });
      }
      const trips = largerTripExamples(targets);
      const trip = trips.find((v) => v.focused) ?? trips[0];
      if (trip) {
        const { name, use, moduleName } = trip;
        suggestions.push({
          kind: "details",
          title: "Try larger trips",
          detail: moduleName + " · Use " + use + " · 1 → 2 carriers per trip",
          message:
            "Try up to 2 carriers per trip for “" +
            name +
            "” in use " +
            use +
            " of “" +
            moduleName +
            "”.",
        });
      }
      const durations = examples.filter((v) => !v.inspection);
      const checks = examples.filter(
        (v) => v.inspection && v.minutes <= 999970,
      );
      for (const choices of [checks, durations]) {
        const sample = choices.find((v) => v.focused) ?? choices[0];
        if (!sample) continue;
        const { name, minutes, use, moduleName, inspection } = sample;
        const next = inspection
          ? minutes + 30
          : minutes > 1
            ? minutes - 1
            : minutes + 1;
        suggestions.push({
          kind: "details",
          title: inspection ? "Try a longer lab check" : "Try a local duration",
          detail:
            moduleName +
            " · Use " +
            use +
            " · " +
            minutes +
            " → " +
            next +
            " min",
          message:
            "Set “" +
            name +
            "” to " +
            next +
            " min for use " +
            use +
            " of “" +
            moduleName +
            "” only.",
        });
      }
    }
    return suggestions;
  }
  if (section === "People") {
    const [page, shift, dayTime] = location.split(" · ");
    switch (page) {
      case "Production":
      case "Warehouse":
      case "Lab":
        return teamStarters(site, targets, preview, page, shift, dayTime);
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
          ...(targets.some((t) => t.id === "create:rotation:1") &&
          !site.shiftModels?.some((m) => m.name === "24/7")
            ? [
                {
                  kind: "details" as const,
                  title: "Add a rotating team model",
                  detail: "24/7 · 4 teams",
                  message: "Add shift model 24/7",
                },
              ]
            : []),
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
  if (section === "Plan" || section === "Simulate") {
    const { routes } = planningRoutes(site);
    const supply = routes.some((route) => !isSale(route))
      ? [
          guide("filmSupply"),
          guide("filmRun"),
          guide("filmRolls"),
          guide("filmCampaign"),
          guide("filmReuse"),
          guide("dynamicMaterials"),
        ]
      : [];
    if (section === "Plan")
      return [guide(routes.length ? "orders" : "route"), ...supply];
    return [
      ...(site.assets.some((a) => a.recipes?.some((r) => r.filling))
        ? [guide("resinQuality")]
        : []),
      ...supply,
      guide("simulation"),
    ];
  }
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
    if (preview && (machine.kind === "film" || machine.kind === "tape")) {
      const row = namedRecipes(site, machine).find(
        ({ recipe: r }) => r.web && !r.startupScrapM && !r.changeoverScrapM,
      );
      if (row && !/[„“”";]/.test(row.name + machine.name))
        starters.push({
          kind: "recipe",
          title: "Try startup and changeover scrap",
          detail:
            row.name + " · Example loss of 20 m at startup and 10 m at the end",
          message:
            "Set for recipe “" +
            row.name +
            "” on “" +
            machine.name +
            "” startup scrap to 20 m and changeover scrap to 10 m.",
        });
    }
    // The local example changes a named recipe only. Package capacities
    // always come from the selected output material, even in the preview.
    if (preview && machine.kind === "mixer") {
      const recipe = machine.recipes?.find(
        (r) =>
          !r.filling &&
          !r.packaging &&
          !/[“”]/.test(r.name) &&
          fillingMaterial(site, machine, r)?.id === "h1",
      );
      if (recipe && !/[“”]/.test(machine.name)) {
        const material = fillingMaterial(site, machine, recipe);
        const filling = {
          container: "Drum",
          minutesPerContainer: 4,
          minutesPerSlot: 3,
        };
        if (!fillingIssue({ ...recipe, filling }, material))
          starters.push({
            kind: "recipe",
            title: "Time the filling",
            detail:
              recipe.name + " · Drum · 4 min per container + 3 min per slot",
            message:
              "Set filling for recipe “" +
              recipe.name +
              "” on “" +
              machine.name +
              "” to “Drum” with 4 min per container and 3 min per slot.",
          });
      }
    }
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
