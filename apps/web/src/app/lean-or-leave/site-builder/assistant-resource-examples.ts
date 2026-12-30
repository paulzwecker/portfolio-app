import { serviceDate } from "./maintenance-policy";
import { hazardOptions } from "./storage-layout";
import type { ChatTarget, ObjectChange } from "./assistant-types";
import { vehicleTypes } from "./resources";

// Local preview only. Parse complete, explicit requests against the exact
// shared targets. The connected assistant uses the same approval path.
type Fields = Record<string, string>;
const shift = (word: string) =>
  /^(early|früh|frueh)/i.test(word)
    ? "early"
    : /^(late|spät|spaet)/i.test(word)
      ? "late"
      : "night";
const status = (word: string) =>
  /^(?:available|verfügbar|verfuegbar|einsatzbereit)$/i.test(word)
    ? "available"
    : /^(?:maintenance|(?:in )?wartung)$/i.test(word)
      ? "maintenance"
      : /^(?:unavailable|nicht verfügbar|nicht verfuegbar|außer betrieb)$/i.test(
            word,
          )
        ? "unavailable"
        : undefined;
const normalized = (name: string) =>
  name
    .trim()
    .replace(/^[„“"](.+)["”]$/, "$1")
    .normalize("NFC")
    .toLowerCase();
function vehicleType(value: string) {
  const name = normalized(value);
  const match = Object.entries(vehicleTypes).find(([key, label]) =>
    [key.toLowerCase(), label.toLowerCase()].includes(name),
  )?.[0];
  const aliases: Record<string, string> = {
    stapler: "forklift",
    gabelstapler: "forklift",
    handstapler: "walkieStacker",
    transporter: "van",
    stacker: "walkieStacker",
    hubwagen: "palletTruck",
    routenzug: "tugger",
    lkw: "truck",
    fahrzeug: "other",
    amr: "agv",
    vehicle: "other",
    sonstiges: "other",
  };
  return match ?? (Object.hasOwn(aliases, name) ? aliases[name] : undefined);
}

function resourceValue(
  text: string,
  vehicle: boolean,
  targets: ChatTarget[],
): Fields | undefined {
  const state = status(text);
  if (state) return { status: state };
  if (vehicle) {
    const n = text.match(
      /^(\d+(?:[.,]\d+)?)\s*(slots?|(?:stell)?pl[aä]tz(?:e|en)?|kg|km\/h)$/i,
    );
    if (n) {
      const field = /^kg$/i.test(n[2])
        ? "payloadKg"
        : /^km/i.test(n[2])
          ? "speedKmh"
          : "slots";
      return { [field]: n[1].replace(",", ".") };
    }
    if (/^(?:refrigerated|gekühlt|gekuehlt)$/i.test(text))
      return { refrigerated: "yes" };
    if (
      /^(?:not refrigerated|unrefrigerated|ungekühlt|ungekuehlt)$/i.test(text)
    )
      return { refrigerated: "no" };
    if (/^(?:no payload|ohne nutzlast)$/i.test(text))
      return { payloadKg: "none" };
    if (/^(?:no speed|ohne geschwindigkeit)$/i.test(text))
      return { speedKmh: "none" };
    const type = vehicleType(text);
    if (type) return { vehicleType: type };
  } else {
    if (/^(?:no lab|ohne labor)$/i.test(text)) return { lab: "none" };
    const match = matching(
      targets,
      text.replace(/^(?:in|lab:|labor:)\s+/i, ""),
      ["location"],
    );
    if (match?.current.startsWith(displayName(match) + " · Lab · "))
      return { lab: match.id };
  }
}

// Imported station names may contain separators. Never use a partial name.
const displayName = (t: ChatTarget) =>
  t.label.slice(t.label.indexOf(" · ") + 3);
function matching(
  targets: ChatTarget[],
  raw: string,
  categories: string[],
  labeled = false,
) {
  const name = normalized(raw);
  const items = targets.filter(
    (t) =>
      categories.includes(t.id.split(":")[0]) &&
      (normalized(displayName(t)) === name ||
        (labeled &&
          [
            normalized(t.label),
            normalized(t.label.replace(" · ", " ")),
          ].includes(name))),
  );
  return items.length === 1 ? items[0] : undefined;
}
function change(
  id: string,
  fields: Fields,
  reason: string,
  assumption = false,
): ObjectChange {
  return {
    id,
    fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
    reason,
    assumption,
  };
}
const clarify = (question: string) => ({
  reply: "I need a few details before proposing this change.",
  changes: [],
  questions: [question],
});
const propose = (...changes: ObjectChange[]) => ({
  reply: changes.some((c) => /^(material|equipment|location):/.test(c.id))
    ? "Review the proposed change and its effect on linked objects before accepting."
    : "Review the proposed changes in People. Check the affected shifts and linked capacities before accepting.",
  changes,
  questions: [],
});
const resourceQuestion =
  "Which vehicle or lab device? Use its exact name from People.";
const workerQuestion =
  "Which person? Use a listed code such as W001, L001 or P001.";
const teamId = (code: string) =>
  /^W/i.test(code) ? "warehouse" : /^L/i.test(code) ? "labstaff" : "operator";
const stationId = (kind: string) =>
  kind === "warehouse"
    ? "vehicle"
    : kind === "labstaff"
      ? "device"
      : "equipment";
const people = ["warehouse", "labstaff", "operator"];
const inventory = ["vehicle", "device"];
const namedObjects = [...inventory, "material", "equipment", "location"];

// Keep standalone catalogue edits unambiguous. Names can repeat across
// editors, in which case the user can include the editor's exact label.
function catalogueChange(text: string, targets: ChatTarget[]) {
  const remove = text.match(
    /^(?:remove|delete|entferne|lösche|loesche) (.+)$/i,
  );
  const rename =
    text.match(/^rename (.+?) to (.+)$/i) ??
    text.match(/^benenne (.+?) in (.+?)(?: um)?$/i);
  if (remove || rename) {
    const target = matching(
      targets,
      (remove ?? rename)![1],
      rename ? namedObjects : [...people, ...namedObjects],
      true,
    );
    if (!target)
      return clarify(
        "Which exact item should change? Use its full label, for example “Vehicle · Forklift 01”.",
      );
    return propose(
      rename
        ? change(
            target.id,
            { name: rename[2] },
            "Rename this item and retain its links.",
          )
        : change(
            target.id,
            { remove: "yes" },
            "Check linked records before removing this item.",
          ),
    );
  }
  const rack = text.match(
    /^(?:set rack|setze regal) (.+?) (?:to|auf) (\d+) (?:bays?|feld(?:er)?),? (\d+) (?:levels?|ebenen?),? (\d+) (?:slots? per level|pl[aä]tz(?:e)? (?:je|pro) ebene)$/i,
  );
  if (rack) {
    const target = matching(targets, rack[1], ["location"]);
    if (!target?.current.startsWith(displayName(target) + " · Rack · "))
      return clarify("Which rack? Enter the exact name from Plant map.");
    const [, , bays, levels, slotsPerLevel] = rack;
    if (
      +bays < 1 ||
      +levels < 1 ||
      +slotsPerLevel < 1 ||
      +bays > 1000 ||
      +levels > 1000 ||
      +bays * +levels * +slotsPerLevel > 1_000_000
    )
      return clarify(
        "Choose positive counts with up to 1,000 bays and levels and up to 1,000,000 slots overall.",
      );
    return propose(
      change(
        target.id,
        { bays, levels, slotsPerLevel },
        "Check the rack footprint, capacity and existing assignments.",
      ),
    );
  }
  const material = text.match(
    /^(?:set|setze) (.+?) (hazards|gefahren|eigenschaften|carrier|träger) (?:to|auf) (.+)$/i,
  );
  if (!material) return;
  const target = matching(targets, material[1], ["material"], true);
  if (!target) return clarify("Which material? Use its exact catalogue name.");
  const value = material[3];
  const clear = /^(none|keine?|keinen)$/i.test(value);
  if (/^(carrier|träger)$/i.test(material[2])) {
    if (clear)
      return propose(
        change(
          target.id,
          { carrierType: "none" },
          "Remove the loaded dimensions and keep the number of containers per slot.",
        ),
      );
    const data = value.match(
      /^(ibc|euro[ -]?pallet|europalette|custom),? ([\d.,]+)\s*[x×]\s*([\d.,]+)\s*[x×]\s*([\d.,]+) mm,? ([\d.,]+) kg$/i,
    );
    if (!data || !data.slice(2).every((v) => Number(v.replace(",", ".")) > 0))
      return clarify(
        "What is the loaded width, depth, height and gross weight? Try “IBC, 1200 × 1000 × 1150 mm, 1300 kg”.",
      );
    const [, type, widthMm, depthMm, heightMm, grossKg] = data;
    const carrierType = /^euro/i.test(type)
      ? "euro-pallet"
      : type.toLowerCase();
    return propose(
      change(
        target.id,
        { carrierType, widthMm, depthMm, heightMm, grossKg },
        "Check loaded dimensions and gross weight against the carrier.",
      ),
    );
  }
  const aliases = new Map([
    ["giftig", "Toxic"],
    ["toxisch", "Toxic"],
    ["leicht entzündlich", "Highly flammable"],
    ["wassergefährdend", "Water hazardous"],
    ["ätzend", "Corrosive"],
    ["umweltgefährdend", "Environmental hazard"],
  ]);
  const labels = clear
    ? []
    : value.split(/,|\s+(?:and|und)\s+/i).map((raw) => {
        const term = raw.trim().toLowerCase();
        return (
          aliases.get(term) ??
          hazardOptions.find((h) => h.toLowerCase() === term)
        );
      });
  if (labels.includes(undefined))
    return clarify(
      "Which properties? Choose " + hazardOptions.join(", ") + " or none.",
    );
  return propose(
    change(
      target.id,
      { hazards: [...new Set(labels)].join(",") || "none" },
      "Replace the material’s hazard list and check Storage fit.",
    ),
  );
}

// A 'skills' proposal replaces the whole list. Never drop unshared skills
// or silently mark someone qualified just because an assignment was asked for.
function workerChange(
  targets: ChatTarget[],
  code: string,
  action: string,
  name: string,
  other?: ObjectChange,
) {
  const kind = teamId(code);
  const profile = matching(targets, code, [kind]);
  if (!profile) return clarify(workerQuestion);
  const station = matching(targets, name, [stationId(kind)]);
  if (!station)
    return clarify(
      "Which " +
        stationId(kind) +
        " do you mean? Enter its full name from this team.",
    );
  const match = profile.current.match(/ · Qualified (.+) · Assigned (.+)$/);
  if (!match)
    return clarify(
      "Can you check this person's qualifications in the People matrix?",
    );
  const resolve = (ref: string) =>
    kind === "operator"
      ? matching(targets, ref, ["equipment"])?.id
      : targets.find((t) => t.id === ref)?.id;
  const skills = match[1] === "none" ? [] : match[1].split(/,\s*/).map(resolve);
  const training =
    profile.current
      .match(/ · Training (.+?) · Qualified /)?.[1]
      .split(/,\s*/)
      .map(resolve) ?? [];
  const assigned = match[2] === "none" ? undefined : resolve(match[2]);
  if (
    training.includes(undefined) ||
    skills.includes(undefined) ||
    (match[2] !== "none" && !assigned)
  )
    return clarify(
      "Some references are missing. Can you review the full list in People?",
    );
  const fields: Fields = {};
  if (/^(remove|revoke|entferne|entziehe)/i.test(action)) {
    if (!skills.includes(station.id) && !training.includes(station.id))
      return clarify(
        "That skill is already absent. Which qualification should change?",
      );
    fields.skills =
      skills.filter((id) => id !== station.id).join(",") || "none";
    if (training.includes(station.id))
      fields.training =
        training.filter((id) => id !== station.id).join(",") || "none";
    if (assigned === station.id) fields.assignment = "none";
  } else {
    if (/qualif/i.test(action)) {
      fields.skills = [...new Set([...skills, station.id])].join(",");
      if (training.includes(station.id))
        fields.training =
          training.filter((id) => id !== station.id).join(",") || "none";
    }
    if (/train|lerne/i.test(action)) {
      if (skills.includes(station.id))
        return clarify(
          "This person is already qualified. Check the qualification in People before replacing it with training.",
        );
      fields.training = [...new Set([...training, station.id])].join(",");
    }
    if (/assign|teile|weise/i.test(action)) {
      if (
        !fields.skills &&
        !fields.training &&
        !training.includes(station.id) &&
        !skills.includes(station.id)
      )
        return clarify(
          "Has this person been trained? If so, try “Qualify and assign " +
            code +
            " to " +
            displayName(station) +
            "”.",
        );
      fields.assignment = station.id;
    }
  }
  if (Math.max(fields.skills?.length ?? 0, fields.training?.length ?? 0) > 360)
    return clarify("Can you edit this extensive qualification list in People?");
  const item = change(
    profile.id,
    fields,
    fields.assignment && assigned && assigned !== fields.assignment
      ? "This replaces the previous assignment. Check the shift for a new gap."
      : "Check the qualification and shift assignment in People.",
  );
  return other ? propose(other, item) : propose(item);
}

function breakPolicy(
  text: string,
  targets: ChatTarget[],
  focus?: string | null,
) {
  if (focus && focus !== "breaks:policy") return;
  const enable = text.match(
    /^(?:enable|aktiviere) (?:(fixed|staggered|random|adaptive|feste|versetzte|gestaffelte|zufällige) )?(?:breaks|pausen)(?: (?:with|mit) (\d+) (?:minutes?|minuten?|min) (?:handover|übergabe(?:zeit)?))?$/i,
  );
  const disable = /^(?:disable breaks|deaktiviere pausen)$/i.test(text);
  const handover =
    text.match(
      /^(?:set (?:the )?handover to|setze (?:die )?übergabe(?:zeit)? auf) (\d+) (?:minutes?|minuten?|min)$/i,
    ) ??
    (focus && text.match(/^(\d+) (?:minutes?|minuten?|min)$/i));
  if (!enable && !disable && !handover) return;
  const target = targets.find(
    (t) => t.id === "breaks:policy" && t.kind === "object",
  );
  if (!target)
    return clarify(
      "Can you include the break policy in People → Shift settings?",
    );
  const fields: Fields =
    focus && target.pending ? JSON.parse(target.pending) : {};
  if (enable || disable) fields.enabled = disable ? "no" : "yes";
  if (enable?.[1]) {
    const label = enable[1].toLowerCase();
    const modes: Record<string, string> = {
      feste: "fixed",
      gestaffelte: "staggered",
      versetzte: "staggered",
      zufällige: "random",
    };
    fields.mode = modes[label] ?? label;
  }
  const minutes = enable?.[2] ?? (handover && handover[1]);
  if (minutes) {
    if (Number(minutes) > 480)
      return clarify(
        "How many minutes of handover? Choose a whole number from 0 to 480.",
      );
    fields.handoverMinutes = String(Number(minutes));
  }
  return propose(
    change(
      target.id,
      fields,
      "Review the break policy and handover in Shift settings.",
    ),
  );
}

export function previewResources(
  input: string,
  targets: ChatTarget[],
  focus?: string | null,
) {
  const text = input
    .trim()
    .replace(/[.!]$/, "")
    .trim()
    .replace(/^(?:please|bitte)\s+/i, "");
  if (!text || text.includes("?")) return;
  const rate = text.match(
    /^(?:set|setze) (?:die )?(?:absence|abwesenheit|krankheitsquote) (?:for |für )?(?:(production|produktion|warehouse|lager|lab|labor) )?(early|late|night|früh|spät|nacht|[pwl]\d{3,8})(?: shift|schicht)? (?:to|auf) (\d+(?:[.,]\d+)?(?:\s*;\s*\d+(?:[.,]\d+)?)*\s*%|inherit|standard)$/i,
  );
  if (rate && !focus) {
    const [, role, scope, value] = rate;
    const absencePct = /^\d/.test(value)
      ? value.replace(/\s*%$/, "").replaceAll(",", ".").replace(/\s/g, "")
      : "inherit";
    if (absencePct.split(";").some((v) => Number(v) > 100))
      return clarify("Choose an absence percentage between 0 and 100.");
    if (/^[pwl]\d/i.test(scope)) {
      const id = teamId(scope) + ":" + scope.toUpperCase();
      if (role || !targets.some((t) => t.id === id))
        return clarify(workerQuestion);
      return propose(
        change(id, { absencePct }, "Review this personal exception in People."),
      );
    }
    if (!targets.some((t) => t.id === "breaks:policy"))
      return clarify("Can you include the shift settings from People?");
    const absenceTeam = !role
      ? "all"
      : /^prod/i.test(role)
        ? "Production"
        : /^lab/i.test(role)
          ? "Lab"
          : "Warehouse";
    return propose(
      change(
        "breaks:policy",
        { absenceShift: shift(scope), absenceTeam, absencePct },
        "More specific absence rules still take priority.",
      ),
    );
  }
  const service = text.match(
    /^(?:service|warte) (.+?) (?:on|an) (.+?) (?:every|alle) (\d+) (?:hours?|stunden|h) (?:for|für) (\d+) (?:minutes?|minuten|min)(?: (?:with|mit) (\d+) (?:technicians?|staff|technikern?|personen))?(?:,? (?:last service|letzte wartung) (\d{4}-\d{2}-\d{2}))?$/i,
  );
  if (service && !focus) {
    const [
      ,
      component,
      machine,
      intervalHours,
      serviceMinutes,
      serviceStaff,
      lastService,
    ] = service;
    if (serviceStaff && !/^[1-9]\d?$/.test(serviceStaff))
      return clarify("How many maintenance staff are needed? Enter 1–99.");
    if (lastService && !serviceDate(lastService))
      return clarify("Enter the last service date as YYYY-MM-DD.");
    const target = matching(targets, machine, ["equipment"]);
    if (!target)
      return clarify("Which machine? Use the exact name from Equipment.");
    if (
      Number(intervalHours) < 1 ||
      Number(intervalHours) > 1000000 ||
      Number(serviceMinutes) < 1 ||
      Number(serviceMinutes) > 10080
    )
      return clarify(
        "Choose an interval of 1–1,000,000 hours and a duration of 1–10,080 minutes.",
      );
    return propose(
      change(
        target.id,
        {
          component,
          intervalHours,
          serviceMinutes,
          ...(serviceStaff && { serviceStaff }),
          ...(lastService && { lastService }),
        },
        "Review the service interval, duration and downtime in Equipment.",
      ),
    );
  }
  const policy = breakPolicy(text, targets, focus);
  if (policy) return policy;
  if (focus) {
    const target = targets.find((t) => t.id === focus);
    if (
      !target?.pending ||
      target.kind !== "object" ||
      /^(why|warum|weshalb|wieso)\b/i.test(text)
    )
      return;
    const category = focus.replace(/^create:/, "").split(":")[0];
    if (!inventory.includes(category) && !people.includes(category)) return;
    const pending: Fields = JSON.parse(target.pending);
    if (pending.remove)
      return clarify(
        "Decline the removal first. Which field should change instead?",
      );
    if (people.includes(category)) {
      if (pending.profiles)
        return clarify(
          "Set planned shift totals before creating profiles. Which department should change?",
        );
      if (
        /^(early|late|night|früh|spät|nacht)(?:\s*shift|schicht)?$/i.test(text)
      )
        pending.shift = shift(text);
      else if (/^(unassigned|unassign|ohne einteilung)$/i.test(text))
        pending.assignment = "none";
      else
        return clarify(
          "Try “early”, “late”, “night” or “unassigned”. Use Qualifications to edit individual skills.",
        );
      return propose(
        change(
          focus,
          pending,
          "Revised the proposed shift or assignment. Qualifications are unchanged.",
        ),
      );
    }
    const next = resourceValue(text, category === "vehicle", targets);
    if (!next)
      return clarify(
        category === "vehicle"
          ? "Try “2 slots”, “1500 kg”, “8 km/h”, “refrigerated” or “maintenance”."
          : "Try “available”, “maintenance”, “no lab” or a lab name.",
      );
    return propose(
      change(
        focus,
        { ...pending, ...next },
        "Corrected the proposed resource. Other fields stay as proposed.",
      ),
    );
  }
  const slot = (field: string) =>
    targets.find((t) => t.id.startsWith("create:" + field + ":") && !t.pending);
  const profiles = text.match(
    /^(?:create|erstelle|übernimm) (warehouse|lab|lager|labor)[ -]?(?:profiles|profile)(?: from planned positions| aus geplanten stellen)?$/i,
  );
  if (profiles) {
    const team = /^(warehouse|lager)$/i.test(profiles[1])
      ? "warehouse"
      : "labstaff";
    const target = slot(team);
    if (
      !target?.id.endsWith(":1") ||
      !target.current.startsWith("Planned positions")
    )
      return clarify("Do profiles already exist? Check the roster in People.");
    return propose(
      change(
        target.id,
        { profiles: "yes" },
        "Create one profile per planned position and retain the shift totals.",
      ),
    );
  }
  const count = text.match(
    /^(?:set|setze) (planning|purchasing|warehouse|lab|quality|maintenance|lager|labor|planung|einkauf|qualität|instandhaltung) (early|late|night|früh|spät|nacht)(?: shift|schicht)? (?:to|auf) (\d{1,2})$/i,
  );
  if (count) {
    const role = count[1].toLowerCase();
    const team =
      (
        {
          lager: "warehouse",
          labor: "lab",
          planung: "planning",
          einkauf: "purchasing",
          qualität: "quality",
          instandhaltung: "maintenance",
        } as Record<string, string>
      )[role] ?? role;
    const entry = targets.find(
      (t) =>
        t.id.toLowerCase() === "department:" + team + ":" + shift(count[2]),
    );
    if (!entry)
      return clarify(
        "Does this shift use individual profiles? Add or move people in that roster.",
      );
    return {
      reply: "Review this shift total in People → Shift settings.",
      questions: [],
      changes: [
        {
          id: entry.id,
          values: [Number(count[3])],
          assumption: false,
          reason: "Planned positions for this shift.",
        },
      ],
    };
  }
  const hire = text.match(
    /^(?:add|erstelle|lege) (?:(?:a|an|one|einen|eine) )?(warehouse worker|lab technician|lab worker|operator|lagermitarbeiter(?:in)?|labormitarbeiter(?:in)?|produktionsmitarbeiter(?:in)?) (?:(?:on|for|in|für) (?:the |der |die )?)?(early|late|night|früh|spät|nacht)(?: shift|schicht)(?: (?:for|für|an) (.+))?$/i,
  );
  if (hire) {
    const team = /^(warehouse|lager)/i.test(hire[1])
      ? "warehouse"
      : /^lab/i.test(hire[1])
        ? "labstaff"
        : "operator";
    const target = slot(team);
    if (!target)
      return clarify("Can you finish reviewing the current team changes?");
    const data: Fields = { shift: shift(hire[2]) };
    if (hire[3]) {
      const station = matching(targets, hire[3], [stationId(team)]);
      if (!station)
        return clarify("Which station in this team? Enter the full name.");
      data.skills = data.assignment = station.id;
    }
    if (target.current.startsWith("Planned positions"))
      return propose(
        change(
          target.id,
          data,
          "Starting a new roster replaces the planned totals for all shifts. To retain those positions, create profiles from them first.",
          true,
        ),
      );
    return propose(
      change(
        target.id,
        data,
        data.assignment
          ? "Confirm this new person's training before assigning the shift."
          : "Create a coded profile on the requested shift.",
        !!data.assignment,
      ),
    );
  }
  const move = text.match(
    /^(?:move|set|verschiebe|setze) ([PWL]\d{3,8}) (?:to|in|auf) (?:the |die )?(early|late|night|früh|spät|nacht)(?: shift|schicht)?$/i,
  );
  const clear = text.match(
    /^(?:unassign|remove assignment for|entferne (?:die )?einteilung von) ([PWL]\d{3,8})$/i,
  );
  if (move || clear) {
    const profile = matching(targets, (move ?? clear)![1], people);
    if (!profile) return clarify(workerQuestion);
    return propose(
      change(
        profile.id,
        move ? { shift: shift(move[2]) } : { assignment: "none" },
        move
          ? "Move the existing profile to this shift."
          : "Release the assignment and keep the qualifications.",
      ),
    );
  }
  const skill = text.match(
    /^(train and assign|train|lerne|qualify and assign|qualify|assign|qualifiziere und teile|qualifiziere|teile|weise|remove qualification for|revoke|entziehe) ([PWL]\d{3,8}) (?:to|for|from|für|an|auf) (.+?)(?: ein| zu)?$/i,
  );
  if (skill) return workerChange(targets, skill[2], skill[1], skill[3]);
  const catalogue = catalogueChange(text, targets);
  if (catalogue) return catalogue;
  const addVehicle = text.match(
    /^(?:add|erstelle|ergänze) (?:(?:a|an|einen|ein) )?(walk-behind stacker|handstapler|stacker|transport van|transporter|van|forklift|gabelstapler|stapler|pallet truck|hubwagen|tugger(?: train)?|routenzug|truck|lkw|agv|amr|vehicle|fahrzeug) (.+?) (?:with|mit) (\d+) (?:slots?|(?:stell)?pl[aä]tz(?:e|en)?)$/i,
  );
  if (addVehicle) {
    const target = slot("vehicle");
    if (!target)
      return clarify(
        "Can you include the vehicle register and review any pending vehicles?",
      );
    return propose(
      change(
        target.id,
        {
          name: addVehicle[2],
          vehicleType: vehicleType(addVehicle[1])!,
          status: "available",
          slots: addVehicle[3],
        },
        "Confirm that the vehicle is available and check its capacity.",
        true,
      ),
    );
  }
  const addDevice = text.match(
    /^(?:add|erstelle|ergänze) (?:(?:a|ein) )?(?:lab (?:device|instrument)|laborgerät|laborgeraet) (.+?)(?: in (.+))?$/i,
  );
  if (addDevice) {
    const target = slot("device");
    if (!target)
      return clarify(
        "Can you include the device register and review any pending devices?",
      );
    const lab =
      addDevice[2] && resourceValue("in " + addDevice[2], false, targets)?.lab;
    if (addDevice[2] && !lab)
      return clarify("Which lab on the plant map? Enter its full name.");
    return propose(
      change(
        target.id,
        { name: addDevice[1], status: "available", ...(lab && { lab }) },
        "Confirm the device status and mapped laboratory.",
        true,
      ),
    );
  }
  const combined = text.match(
    /^(.+?) (?:and assign|und teile) ([WwLl]\d{3,8})(?: to it| (?:dafür |dort )?ein)?$/i,
  );
  const request = combined?.[1] ?? text;
  const available = request.match(
    /^(?:return|bring) (.+?) (?:back )?(?:to service|into service|online)$/i,
  );
  const set = request.match(
    /^(?:set|mark|setze|stelle|assign|weise) (.+?) (?:to|as|auf|in|zu) (.+)$/i,
  );
  const name = available?.[1] ?? set?.[1];
  if (!name) return;
  const target = matching(targets, name, inventory);
  if (!target) {
    if (
      available ||
      combined ||
      status(set![2]) ||
      /vehicle|fahrzeug|device|laborgerät|forklift|stapler|[wlp]\d{3}/i.test(
        name,
      )
    )
      return clarify(resourceQuestion);
    return;
  }
  const fields = available
    ? { status: "available" }
    : resourceValue(set![2], target.id.startsWith("vehicle:"), targets);
  if (!fields)
    return clarify(
      "Which status, vehicle property or mapped lab should I use?",
    );
  const item = change(
    target.id,
    fields,
    "Review the updated resource and its effect on linked plans.",
  );
  if (!combined) return propose(item);
  if (
    fields.status !== "available" ||
    !target.id.startsWith(stationId(teamId(combined[2])) + ":")
  )
    return clarify(
      "Select an available resource that belongs to this person's team.",
    );
  return workerChange(targets, combined[2], "assign", name, item);
}
