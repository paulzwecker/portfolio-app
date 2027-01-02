import { codedRoster, rosterPrefix } from "./coded-roster";
import { dayCodes, dutyHours, teamLetter, weekdays } from "./shift-model";
import type { Role } from "./team-coverage";
import { resolveResources } from "./resource-sources";
import { effectiveDrivers } from "./resource-capacity";
import {
  effectiveShiftPolicy,
  breakLabels,
  type BreakWindow,
} from "./shift-policy";
import { travelKey } from "./week-travel";
import { departmentStaff, departments } from "./department-staff";
import type { GapRule } from "./planning-rules";
import type { WeekStudy } from "./week-study";
import { clock } from "./batch-engine";
import {
  defaultDefectMinutes,
  defaultMaxQueueHours,
  defaultDispatchLeadMinutes,
  defaultPickupEarlyHours,
  defaultPickupHour,
} from "./flow-settings";
import { comparisonOrders, type HorizonInput } from "./horizon";
import { shiftName, type Shift, type Site } from "./model";
import { siteWeek } from "./week-defaults";
import { orderProcesses, type WeekOptions, type WeekOrder } from "./week-model";

// Site defaults apply once. A shift choice changes only the three calendars.
export function shiftPresets(site: Site, active?: WeekOptions) {
  const options = active ?? siteWeek(site);
  const base = {
    ...options,
    production24: false,
    logistics24: false,
    lab24: false,
  };
  return [
    { name: "A · Current state", options: base },
    { name: "B · Production 24/7", options: { ...base, production24: true } },
    {
      name: "C · Plant 24/7",
      options: { ...base, production24: true, logistics24: true, lab24: true },
    },
  ];
}

const labels: Record<keyof WeekOptions, string> = {
  uncertainty: "Plan distributions",
  breakMode: "Break strategy",
  travelTimes: "Travel time (min)",
  followMachine: "Follow machine availability",
  stagingBufferMinutes: "Staging buffer (min)",
  isolateExpiredRolls: "Isolate expired rolls",
  production24: "Production 24/7",
  logistics24: "Logistics 24/7",
  lab24: "Lab 24/7",
  dynamicLogistics: "Shared vehicles and drivers",
  combineRolls: "Combine compatible rolls",
  prioritizeOuttime: "Earliest outtime first",
  maxQueueHours: "Priority window (h)",
  protectColdPickup: "Keep loads cold during shutdown",
  reschedulePickup: "Rebook missed pickups",
  dispatchLeadMinutes: "Dispatch buffer (min)",
  receiptDelayHours: "Inbound delay (h)",
  dynamicMaterials: "Reallocate released materials",
  drivers: "Drivers",
  plantFleet: "Follow plant fleet",
  plantStations: "Follow lab equipment",
  vehicles: "Vehicles",
  vehicleSlots: "Slots per vehicle",
  returnMinutes: "Empty travel (min)",
  rollBuffers: "Freeze waiting rolls",
  slitterStops: "Stops per master roll",
  defectMinutes: "Defect cut duration (min)",
  pickupHours: "Pickup interval (h)",
  pickupEarlyHours: "Maximum early pickup (h)",
  pickupHour: "Monday pickup time",
  outageAsset: "Technical stop",
  outageStart: "Stop start",
  outageMinutes: "Stop duration (min)",
  sampleStaff: "Shift staff for sampling",
  bypass: "Prioritise lots that fit",
  labSlots: "Test stations per lab",
  labMinutes: "Test duration (min)",
  coldMinutes: "Freezer time (min)",
  freezerSlots: "Freezer slots",
  freezerOpening: "Occupied slots at start",
  thawSlots: "Thawing slots",
  crewBonus: "Extra staff per shift",
  fasterAsset: "10% faster",
  packaging: "Packaging",
  width: "Width (m)",
};

function optionValue(o: WeekOptions, key: keyof WeekOptions) {
  switch (key) {
    case "combineRolls":
    case "prioritizeOuttime":
      return !!o.dynamicLogistics && !!o[key];
    case "protectColdPickup":
      return !!o.dynamicLogistics && !o.logistics24 && !!o.protectColdPickup;
    case "maxQueueHours":
      return o.dynamicLogistics && o.prioritizeOuttime
        ? (o.maxQueueHours ?? defaultMaxQueueHours)
        : undefined;
    case "reschedulePickup":
      return !!o.dynamicLogistics && !!o.pickupHours && !!o.reschedulePickup;
    case "dispatchLeadMinutes":
      return o.dynamicLogistics && o.pickupHours && o.reschedulePickup
        ? (o.dispatchLeadMinutes ?? defaultDispatchLeadMinutes)
        : undefined;
    case "stagingBufferMinutes":
      return o.followMachine ? (o.stagingBufferMinutes ?? 0) : undefined;
    case "followMachine":
    case "isolateExpiredRolls":
    case "plantFleet":
    case "plantStations":
    case "sampleStaff":
    case "rollBuffers":
    case "dynamicLogistics":
    case "dynamicMaterials":
      return o[key] ?? false;
    case "defectMinutes":
      return o.slitterStops
        ? (o.defectMinutes ?? defaultDefectMinutes)
        : defaultDefectMinutes;
    case "pickupEarlyHours":
      return o.pickupHours
        ? (o.pickupEarlyHours ?? defaultPickupEarlyHours)
        : defaultPickupEarlyHours;
    case "pickupHour":
      return (
        String(
          o.pickupHours
            ? (o.pickupHour ?? defaultPickupHour)
            : defaultPickupHour,
        ).padStart(2, "0") + ":00"
      );
    case "pickupHours":
    case "slitterStops":
    case "receiptDelayHours":
    case "freezerOpening":
      return o[key] ?? 0;
    case "freezerSlots":
    case "thawSlots":
      return o[key] ?? "Plant map";
    case "drivers":
      return o.dynamicLogistics ? effectiveDrivers(o) : undefined;
    case "outageStart":
      return o[key] === undefined ? undefined : clock(o[key]);
    default:
      return o[key];
  }
}

export type InputChange = { name: string; before: string; after: string };
function describe(v: unknown) {
  if (v === undefined) return "–";
  if (typeof v === "boolean") return v ? "On" : "Off";
  if (typeof v === "object") return "Present";
  return String(v);
}

function collect(rows: InputChange[], name: string, a: unknown, b: unknown) {
  if (a === b) return;
  if (a && b && typeof a === "object" && typeof b === "object") {
    const left = a as Record<string, unknown>,
      right = b as Record<string, unknown>;
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (key === "uncertainty") continue;
      const field = key.replace(/([a-z])([A-Z])/g, "$1 $2");
      collect(rows, name + " · " + field, left[key], right[key]);
    }
    return;
  }
  rows.push({ name, before: describe(a), after: describe(b) });
}

function orderInputs(o: WeekOrder) {
  const starts = Object.fromEntries(
    (o.bookings ?? []).map((b) => [
      o.id + "-" + b.batch + " · " + b.step,
      b.assetId + " · " + clock(b.at),
    ]),
  );
  const checks = Object.fromEntries(orderProcesses(o).map((p) => [p.stage, p]));
  return { starts, checks };
}

// Include the effective value when a rule is first enabled or removed.
function intervals(study: WeekStudy) {
  const values: Record<string, string> = {};
  const policy = study.plan.rules;
  if (!policy) return values;
  function add(name: string, rule: GapRule | undefined) {
    if (rule)
      values[name] =
        rule.value +
        " " +
        (rule.value === 1 ? rule.unit.slice(0, -1) : rule.unit);
  }
  add("Mixer → Film line", policy.film);
  add("Film line → Tape line", policy.tape);
  add("Tape line → Slitter", policy.slit);
  add("Order → Next order", policy.cadence);
  for (const [id, row] of Object.entries(policy.overrides ?? {})) {
    const label =
      (study.site.products.find((p) => p.id === id)?.name ?? id) +
      " (" +
      id +
      ") · ";
    add(label + "Mixer → Film line", row.film);
    add(label + "Film line → Tape line", row.tape);
    add(label + "Tape line → Slitter", row.slit);
  }
  return values;
}

function byLeg(options: WeekOptions) {
  return new Map(options.travelTimes?.map((t) => [travelKey(t), t]));
}

export function equivalentOptions(a: WeekOptions, b: WeekOptions) {
  if (
    (Object.keys({ ...a, ...b }) as (keyof WeekOptions)[]).some(
      (key) =>
        key !== "travelTimes" && key !== "uncertainty" && a[key] !== b[key],
    )
  )
    return false;
  if (JSON.stringify(a.uncertainty) !== JSON.stringify(b.uncertainty))
    return false;
  if (a.travelTimes === b.travelTimes) return true;
  const before = byLeg(a),
    after = byLeg(b);
  return (
    before.size === after.size &&
    [...before].every(([key, leg]) => leg.minutes === after.get(key)?.minutes)
  );
}

function compareTravel(rows: InputChange[], a: WeekStudy, b: WeekStudy) {
  if (!a.options.travelTimes?.length && !b.options.travelTimes?.length) return;
  const before = byLeg(a.options),
    after = byLeg(b.options);
  const names = new Map(
    [...a.site.assets, ...b.site.assets].map((asset) => [asset.id, asset.name]),
  );
  for (const [key, { from, to }] of new Map([...before, ...after])) {
    collect(
      rows,
      labels.travelTimes +
        " · " +
        (names.get(from) ?? from) +
        " → " +
        (names.get(to) ?? to),
      before.get(key)?.minutes ?? "Route",
      after.get(key)?.minutes ?? "Route",
    );
  }
}

// Compare effective rules. An explicit trial that matches the plant is neutral.
function compareShifts(rows: InputChange[], a: WeekStudy, b: WeekStudy) {
  const x = effectiveShiftPolicy(a.site, a.options);
  const y = effectiveShiftPolicy(b.site, b.options);
  collect(
    rows,
    labels.breakMode,
    x ? breakLabels[x.mode] : "Off",
    y ? breakLabels[y.mode] : "Off",
  );
  if (!x || !y) return;
  const window = (w: BreakWindow) =>
    w.duration + " min · start +" + w.earliest + "–" + w.latest + " min";
  collect(rows, "Regular break", window(x.regular), window(y.regular));
  collect(rows, "Flexible break", window(x.flexible), window(y.flexible));
  collect(rows, "Walk between stations (min)", x.walkMinutes, y.walkMinutes);
  collect(rows, "Qualified relief", x.relief, y.relief);
  collect(rows, "Handover (min)", x.handoverMinutes, y.handoverMinutes);
  collect(
    rows,
    "Interrupt setup and cleaning",
    x.interruptSetup,
    y.interruptSetup,
  );
  collect(rows, "Autonomous mixing", x.autonomousMixing, y.autonomousMixing);
  if (x.mode === "random" && y.mode === "random")
    collect(rows, "Break seed", x.seed, y.seed);
}

// Enabling a nested rule is a single change. Show the effective numbers
// and units even when the previous model had no settings object.
function equipmentInputs(site: Site) {
  return Object.fromEntries(
    site.assets.map((asset) => {
      const { parts, place } = asset;
      const entries = parts.map(({ name, hours, maintenance }, index) => {
        const rule = maintenance
          ? `${maintenance.elapsed} h elapsed · ${maintenance.duration} min service` +
            (maintenance.requiresStop === false ? " · no stop" : "") +
            (maintenance.requiresCleaning ? " · clean first" : "") +
            (maintenance.staff ? " · " + maintenance.staff + " staff" : "") +
            (maintenance.lastService
              ? " · last service " + maintenance.lastService
              : "") +
            (maintenance.scheduled === false ? " · unscheduled" : "")
          : "Reference only";
        return [
          `Component ${index + 1}`,
          `${name} · ${hours} h interval · ${rule}`,
        ];
      });
      const refill = place?.replenishment;
      const unit =
        refill && site.materials?.find((m) => m.id === place?.materialId)?.unit;
      return [
        asset.id,
        {
          ...asset,
          parts: Object.fromEntries(entries),
          place: place && {
            ...place,
            replenishment: refill
              ? `${refill.unitsPerSlot} ${unit || "units"} per slot · ${refill.leadMinutes} min`
              : undefined,
          },
        },
      ];
    }),
  );
}

// Match models by their stable IDs, but never render imported names, private
// roster IDs or distribution values in a comparison. The same model keeps its
// display number when the variant inserts, removes or reorders models.
function compareStaffing(rows: InputChange[], a: Site, b: Site) {
  const labels = new Map<string, string>();
  for (const site of [a, b])
    for (const m of site.shiftModels ?? [])
      if (!labels.has(m.id))
        labels.set(m.id, "Shift model " + (labels.size + 1));

  function inputs(site: Site) {
    const rates = new Map<string, string>();
    const schedules = Object.fromEntries(
      (site.shiftModels ?? []).map((m) => {
        const label = labels.get(m.id)!;
        for (const [role, rate] of Object.entries(m.absence ?? {}))
          rates.set(label + role, JSON.stringify([rate.kind, rate.params]));
        const shifts = m.duties.map((d, index) => [
          "Shift " + (index + 1),
          {
            Hours: dutyHours(d),
            ...Object.fromEntries(
              weekdays.map((day, i) => [
                day,
                dayCodes[d.days[i] as keyof typeof dayCodes],
              ]),
            ),
          },
        ]);
        return [
          label,
          {
            Teams: m.teams,
            Rotation: m.cadence,
            "First team": teamLetter(m.offset),
            Reverse: m.reverse,
            "Sunday night starts next week": m.sundayNight,
            ...Object.fromEntries(shifts),
          },
        ];
      }),
    );
    const roster = (role: Role) => {
      const people =
        role === "Production" ? site.people : (site.teams?.[role] ?? []);
      return Object.fromEntries(
        codedRoster(people, rosterPrefix[role]).map((p) => {
          if (p.absence)
            rates.set(p.id, JSON.stringify([p.absence.kind, p.absence.params]));
          return [
            p.id,
            {
              Shift: p.rotation
                ? labels.get(p.rotation.modelId) +
                  " · Team " +
                  teamLetter(p.rotation.team)
                : shiftName[p.shift],
              Assignment: p.assignment,
              Skills: p.skills,
              Training: p.training,
            },
          ];
        }),
      );
    };
    return {
      staff: {
        ...schedules,
        Production: roster("Production"),
        Warehouse: roster("Warehouse"),
        Lab: roster("Lab"),
      },
      rates,
    };
  }
  const left = inputs(a),
    right = inputs(b);
  collect(rows, "Staffing", left.staff, right.staff);
  if (
    left.rates.size !== right.rates.size ||
    [...left.rates].some(([key, value]) => right.rates.get(key) !== value)
  )
    rows.push({
      name: "Absence assumptions",
      before: "Baseline",
      after: "Changed",
    });
}

function plannerInputs({ site, plan }: WeekStudy) {
  const policy = site.planner;
  if (!policy) return {};
  return {
    Sequence:
      policy.sequence === "priority"
        ? "Order priority"
        : "Earliest customer due date",
    "Sign-off (min)": policy.minutes,
    "Mixer schedule":
      policy.recovery === "review"
        ? "Review on disruption"
        : "Keep original slots",
    "Review (min)":
      policy.recovery === "review" ? policy.reviewMinutes : undefined,
    "Plan locked": !!plan.frozen,
  };
}

// Only show starts and checks the engine actually applies. Reordering the
// booking list during a move must not make every other operation look edited.
export function comparisonChanges(input: HorizonInput) {
  const { baseline: a, variant: b } = input;
  const beforeOptions = resolveResources(a.site, a.options, a.plan.frozen);
  const afterOptions = resolveResources(b.site, b.options, b.plan.frozen);
  const rows: InputChange[] = [];
  compareTravel(rows, a, b);
  compareShifts(rows, a, b);
  for (const key of Object.keys(labels) as (keyof WeekOptions)[]) {
    if (key === "uncertainty" || key === "travelTimes" || key === "breakMode")
      continue;
    // Switching to 24/7 removes the shutdown, but keeps the saved pickup
    // policy. Count the shift change once, never a fictitious policy edit.
    if (key === "protectColdPickup" && !!a.options[key] === !!b.options[key])
      continue;
    collect(
      rows,
      labels[key],
      optionValue(beforeOptions, key),
      optionValue(afterOptions, key),
    );
  }
  collect(rows, "Planning rules", intervals(a), intervals(b));
  collect(rows, "Production planning", plannerInputs(a), plannerInputs(b));
  collect(rows, "Campaign size", a.plan.campaign, b.plan.campaign);
  collect(rows, "Campaign", a.plan.campaigns ?? {}, b.plan.campaigns ?? {});
  const { orders } = comparisonOrders(input);
  for (const [i, order] of orders.entries()) {
    const before = orderInputs(a.plan.orders[i]),
      after = orderInputs(order);
    collect(
      rows,
      order.id + " · Priority",
      a.plan.orders[i].priority,
      order.priority,
    );
    collect(rows, "Start", before.starts, after.starts);
    collect(rows, order.id + " · Check", before.checks, after.checks);
  }
  // The target order mix, assignments and deadlines stay fixed in both runs.
  const excluded =
    JSON.stringify(orders) !== JSON.stringify(b.plan.orders) ||
    JSON.stringify(a.plan.commitments) !== JSON.stringify(b.plan.commitments) ||
    a.plan.seed !== b.plan.seed;
  collect(rows, "Equipment", equipmentInputs(a.site), equipmentInputs(b.site));
  compareStaffing(rows, a.site, b.site);
  for (const key of [
    "products",
    "materials",
    "workflows",
    "processComponents",
  ] as const) {
    const byId = (site: Site) =>
      Object.fromEntries((site[key] ?? []).map((item) => [item.id, item]));
    collect(rows, key, byId(a.site), byId(b.site));
  }
  const policies = (site: Site) =>
    Object.fromEntries((site.inventory ?? []).map((p) => [p.materialId, p]));
  collect(rows, "Inventory", policies(a.site), policies(b.site));
  collect(rows, "Support", a.site.support, b.site.support);
  const initial = departmentStaff(a.site);
  const changed = departmentStaff(b.site);
  for (const owner of departments) {
    // The fallback band of a rotating profile does not describe its duties.
    if (
      (owner === "Warehouse" || owner === "Lab") &&
      [a.site, b.site].some((site) =>
        site.teams?.[owner]?.some((p) => p.rotation),
      )
    )
      continue;
    for (const shift of Object.keys(shiftName) as Shift[])
      collect(
        rows,
        "Department staffing · " + owner + " · " + shiftName[shift],
        initial[owner][shift],
        changed[owner][shift],
      );
  }
  return { rows, excluded };
}
