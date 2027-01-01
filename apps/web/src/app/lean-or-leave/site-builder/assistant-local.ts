import { explicitIntent, explicitRequest } from "./assistant-explicit";
import { previewWorkflow } from "./assistant-workflows";
import { previewRotation } from "./assistant-rotation";
import { previewPack } from "./assistant-pack-examples";
import { previewResources } from "./assistant-resource-examples";
import { previewGuide } from "./assistant-guides";
import { sampleAnchors, sampleMaterialsRequest } from "./assistant-starters";
import { sketchExample } from "./assistant-sketch-example";
import {
  assistantReply,
  assistantRequest,
} from "@/app/api/lean-or-leave/assistant-contract";
import { requestsInspections } from "./lab-example";
import {
  localProcess,
  previewLargerTrip,
  previewSmallerOrder,
  previewEarlierStart,
  previewModuleDuration,
  previewStockDuration,
  revisedProcessDuration,
  previewCargoCorrection,
  previewPreferredOnly,
} from "./assistant-process-examples";
import type { ChatChange, ChatTarget, ObjectChange } from "./assistant-types";

// Only for the disconnected reference plant. These editable examples generate
// the same proposals as an owner chat without pretending to contact a model.
export const examples = [
  {
    title: "Add a mixer and crew",
    detail: "M4 · 350 kg · 2 early shift operators",
    message:
      "Add mixer M4 with 350 kg capacity and assign 2 early shift operators.",
  },
  {
    title: "Connect a material delivery",
    detail: "50 kg drums · 5 days · delivery buffer at M2",
    message:
      "Add raw material R42 in 50 kg drums with 5 days lead time and a delivery buffer with 4 slots at M2.",
  },
  {
    title: "Place a freezer",
    detail: "Cold store B · 24 slots on the plant map",
    message: "Add freezer Cold store B with 24 slots.",
  },
  {
    title: "Adjust a mixing cycle",
    detail: "M2 · H1 · 7 to 9 hours, usually 8",
    message: "Set the H1 cycle on M2 to 7 to 9 hours, usually 8.",
  },
  {
    title: "Goods receipt to M2",
    detail: "Inspect, release or quarantine, then supply M2",
    message: "Add goods receipt to M2 with 10 minutes for receiving.",
  },
  {
    title: "Insert a mixer check",
    detail: "Verify lot identity before charging M2",
    message: "Insert a 5 minute check before mixing on M2.",
  },
] as const;

const shifts: Record<string, string> = {
  early: "early",
  late: "late",
  night: "night",
  früh: "early",
  spät: "late",
  nacht: "night",
};
function machine(targets: ChatTarget[], name: string) {
  const match = targets.filter(
    (t) =>
      t.id.startsWith("equipment:") &&
      t.label.toLowerCase() === "equipment · " + name.trim().toLowerCase(),
  );
  if (match.length !== 1)
    throw Error("Choose one existing machine by its exact name.");
  return match[0];
}

// The disconnected preview reports the same aggregate coverage as the
// current People tab. An availability question is not a request to simulate.
function previewAvailability(message: string, context: string) {
  if (
    !/^People(?: \/ |$)/.test(context) ||
    !/availab|verfüg|verfueg|coverage|besetz|einsatzbereit/i.test(message) ||
    /experiment|simulat|trial|weeks?|wochen?|compare|vergleiche/i.test(message)
  )
    return;
  const lab =
    /lab (devices?|equipment|instruments?)|labor[ -]?(gerät|geraet|ausstattung)/i.test(
      message,
    );
  const fleet = /vehicle|fleet|fahrzeug|fuhrpark/i.test(message);
  if (!lab && !fleet) return;
  const page = lab ? "Lab equipment" : "Transport vehicles";
  const team = lab ? "Lab" : "Warehouse";
  const path = context.slice("People / ".length);
  if (!path.startsWith(page + " · ") && !path.startsWith(team + " · "))
    return (
      "Open People → " +
      page +
      " and include plant context to check availability."
    );
  return (
    path +
    ". Check individual qualifications and assignments in People → " +
    team +
    "."
  );
}

// The local preview may edit one explicitly selected on-screen field.
// A matching label alone never grants access to other controls.
function previewControl(
  message: string,
  targets: ChatTarget[],
  focus?: string | null,
) {
  const request = message
    .trim()
    .replace(/[.!]$/, "")
    .match(
      /^(?:please |bitte )?(?:set|setze) (?:the |das )?(.+?) (?:to|auf) (.+)$/i,
    );
  if (!request || request[2].endsWith("?")) return;
  const generic = /^(?:field|feld)$/i.test(request[1]);
  const controls = targets.filter(
    (t) =>
      t.id.startsWith("control:") &&
      (!focus || t.id === focus) &&
      (generic || t.label.toLowerCase() === request[1].toLowerCase()),
  );
  if (!generic && !controls.length) return;
  const ask = (question: string) => ({
    reply: "Select one editable field and use “Set field to …” with one value.",
    questions: [question],
    changes: [],
  });
  if (controls.length !== 1) return ask("Which field should change?");
  const target = controls[0];
  let value = request[2].trim();
  if (!value || value.length > 360)
    return ask("What value should I use? Enter up to 360 characters.");
  if (target.impact.includes("Checkbox")) {
    if (!/^(yes|no|ja|nein)$/i.test(value))
      return ask(
        "Should this checkbox be checked? Try “Set field to yes” or “Set field to no”.",
      );
    value = /^(yes|ja)$/i.test(value) ? "yes" : "no";
  } else if (/^(clear|leeren)$/i.test(value)) value = "clear";
  return {
    reply: "Review the proposed value for the selected field.",
    questions: [],
    changes: [
      {
        id: target.id,
        fields: [{ key: "value", value }],
        reason: "Update only the selected field.",
        assumption: false,
      },
    ],
  };
}

export function previewReply(input: unknown) {
  const {
    message,
    context,
    history,
    targets,
    focus,
    image,
    simulation: previous,
  } = assistantRequest(input);
  if (image) throw Error("Image analysis requires the connected assistant.");
  if (!previous) {
    const explicit = !focus && explicitRequest(message, targets);
    if (explicit) return explicit;
    const result =
      previewWorkflow(message, targets, focus) ??
      previewControl(message, targets, focus) ??
      (!focus ? previewPack(message, targets) : undefined) ??
      (!focus ? previewRotation(message, targets) : undefined) ??
      previewResources(message, targets, focus);
    if (result) return assistantReply(result, targets, focus);
  }
  const instruction =
    !focus &&
    !previous &&
    (previewGuide(message) ?? previewAvailability(message, context));
  if (instruction)
    return assistantReply(
      { reply: instruction, questions: [], changes: [] },
      targets,
    );
  const text = message.trim().replace(/[.!]$/, "").trim();
  if (
    !focus &&
    !previous &&
    !targets.some((t) => /^(equipment|location):/.test(t.id) || t.pending)
  ) {
    const answer = sketchExample(text, history.at(-1)?.text);
    if (answer) return assistantReply(answer, targets);
  }
  const guide = text.match(
    /^(Check equipment details|How do I (?:set up a recipe|review the recipes|(?:set up|review) the changeover matrix)) for “(.+)”[?]?$/i,
  );
  if (
    !focus &&
    !guide &&
    (previous ||
      /^(check|compare|prüfe|vergleiche)\b.*(lab\b|labor|wareneingang|goods receipt|vehicles|fahrzeuge)/i.test(
        text,
      ))
  ) {
    const lab = /\blab\b|labor/i.test(text);
    const receipt = /wareneingang|goods receipt/i.test(text);
    const trials = text.match(/(\d+)\s*(?:trials?|samples?|durchläufe)/i)?.[1];
    const weeks = text.match(/(\d+)\s*(?:weeks?|wochen?)/i)?.[1];
    const process = targets.find((t) => t.kind === "process");
    if (!previous && receipt && !process)
      throw Error("Open the M2 process to check its weekly link.");
    if (previous && !trials && !weeks)
      throw Error("Try “8 weeks”. Edit the stopping criteria in Simulate.");
    const check = /^(check|prüfe)/i.test(text);
    const simulation = {
      ...(previous ?? {
        mode: check ? "check" : "experiment",
        scope: lab ? "lab" : receipt ? "receipt" : "production",
        targetId: receipt ? process!.id : "",
        question: text.slice(0, 300),
        rationale: receipt
          ? "Check whether the receiving path can delay a weekly order."
          : lab
            ? "Compare the Lab roster with one more person on early, late and both shifts. Use the same orders and draws."
            : "Compare fleet sizes using the same orders and random draws.",
        lever: check ? "current" : lab ? "labStaff" : "vehicles",
        values: check ? [] : [1, 2, 3],
        metric: "otif",
        includeCost: lab && !check,
      }),
      trials: Number(trials ?? previous?.trials ?? 3),
      weeks: Number(weeks ?? previous?.weeks ?? 1),
    };
    let reply: string;
    if (simulation.mode === "check") {
      reply =
        "Open the readiness checks to inspect the links to the current plan.";
    } else if (previous) {
      reply = trials
        ? "Review the suggestion in Simulate. The trial count applies only in fixed mode."
        : "Review the revised horizon in Simulate. Your stopping criteria stay in place.";
    } else {
      const inspections =
        lab && requestsInspections(text)
          ? "In a fresh preview, both sides include sample inspections in a trial copy. Existing order checks and inventory take precedence. Review the shifts and enter a weekly cost if you know it. "
          : "";
      reply =
        inspections +
        "Check the input and outcome tolerances in Simulate, then choose Run Monte Carlo. By default, every setting runs until convergence or the browser limit.";
    }
    return assistantReply(
      { reply, changes: [], questions: [], simulation },
      targets,
      undefined,
      !!previous,
    );
  }
  const changes: ChatChange[] = [];
  const done = (reply: string, questions: string[] = []) =>
    assistantReply({ reply, changes, questions }, targets, focus);
  const slot = (type: string) => {
    const target = targets.find(
      (t) =>
        t.id.startsWith("create:" + type + ":") &&
        !t.pending &&
        !changes.some((c) => c.id === t.id),
    );
    if (!target)
      throw Error(
        "Review your pending suggestions before adding another object.",
      );
    return target.id;
  };
  function add(id: string, properties: Record<string, string>, reason: string) {
    const change: ObjectChange = {
      id,
      fields: Object.entries(properties).map(([key, value]) => ({
        key,
        value,
      })),
      reason,
      assumption: false,
    };
    changes.push(change);
    return id;
  }
  if (focus) {
    const target = targets.find((t) => t.id === focus);
    if (!target?.pending)
      throw Error("Return to Examples to prepare a new change.");
    if (/^(why|warum|weshalb|wieso)\b/i.test(text))
      return done(
        target.impact +
          " The current value stays in place until you accept this suggestion.",
      );
    const value = text.match(
      /^(?:(?:use|instead|make it|change to|bitte|lieber|stattdessen|nimm|ändere auf)\s+)*(\d+(?:[.,]\d+)?)\s*(kg|min|minutes|slots?|plätze|stellplätze|tage|days|stunden|h|hours)?(?:\s+(?:instead|bitte))?$/i,
    );
    const amount = value?.[1].replace(",", ".");
    const unit = value?.[2]?.toLowerCase() ?? "";
    if (target.kind === "process") {
      if (!amount || !/^min(utes)?$/.test(unit))
        return done(
          "For a duration, enter whole minutes such as “15 min”. Edit other settings in the proposal.",
        );
      if (!Number.isInteger(Number(amount)))
        throw Error("Enter whole minutes for the proposed duration.");
      const operations = revisedProcessDuration(target, amount);
      if (!operations)
        return done(
          "Select the specific setting in the proposal to adjust it.",
        );
      changes.push({
        id: focus,
        operations,
        assumption: operations.length > 1,
        reason:
          "Adjusted the proposed duration. Other proposed fields are unchanged.",
      });
    } else if (target.kind === "object") {
      const fields: Record<string, string> = JSON.parse(target.pending);
      const shift = text.match(
        /^(early|late|night)(?: shift)?$|^(früh|spät|nacht)(?:schicht)?$/i,
      );
      if (focus.startsWith("create:operator:") && fields.shift && shift) {
        fields.shift = shifts[(shift[1] ?? shift[2]).toLowerCase()];
      } else if (fields.minutesPerContainer) {
        const time = text.match(
          /^(\d+)\s*min\s+(?:per|pro)\s+(container|gebinde|slot|stellplatz)$/i,
        );
        if (!time)
          return done("Try “5 min per container” or “2 min per slot”.");
        fields[
          /^(slot|stellplatz)$/i.test(time[2])
            ? "minutesPerSlot"
            : "minutesPerContainer"
        ] = time[1];
      } else if (fields.gate) {
        const width = text.match(
          /^(?:width|breite)?\s*(\d+(?:[.,]\d+)?)\s*m?$/i,
        );
        const position = text.match(
          /^(?:centre|position|mitte)\s+(\d+(?:[.,]\d+)?)\s*m?$/i,
        );
        if (width) fields.gateWidthM = width[1];
        else if (position) fields.gatePositionM = position[1];
        else if (/^[NESW]$/i.test(text)) fields.gateWall = text.toUpperCase();
        else
          return done(
            "Use “width 3 m”, “centre 6 m” or a wall letter (N, E, S, W).",
          );
      } else if (fields.scope || fields.usage) {
        if (/^(delivery|anlieferung|pickup|abholung)$/i.test(text))
          fields.usage = /^(delivery|anlieferung)$/i.test(text)
            ? "inbound"
            : "outbound";
        else if (/^(shared|gemeinsam)$/i.test(text)) fields.machine = "none";
        else
          return done(
            "Try “Delivery”, “Pickup” or “Shared” to adjust this proposal.",
          );
      } else if (
        amount &&
        fields.deliveryLeadDays &&
        /^(tage|days)$/.test(unit)
      )
        fields.deliveryLeadDays = amount;
      else if (amount && fields.quantity && (!unit || unit === "kg"))
        fields.quantity = amount;
      else if (
        amount &&
        fields.capacity &&
        (!unit ||
          (fields.kind === "mixer"
            ? unit === "kg"
            : /^(slots?|plätze|stellplätze)$/.test(unit)))
      )
        fields.capacity = amount;
      else
        return done("Use a single replacement value in this local preview.", [
          fields.quantity
            ? "How many kg per drum, or how many days of lead time?"
            : fields.kind === "mixer"
              ? "What capacity in kg?"
              : "How many slots?",
        ]);
      add(focus, fields, "Corrected in the review discussion.");
    } else if (target.kind === "number" && focus.startsWith("capacity:")) {
      if (!amount || (unit && unit !== "kg"))
        return done("Use a single replacement value in kg.", [
          "What maximum batch size should I use?",
        ]);
      changes.push({
        id: focus,
        values: [Number(amount)],
        reason: "Revised maximum batch size. Recipe quantities stay unchanged.",
        assumption: false,
      });
    } else if (
      target.kind === "triangular" &&
      amount &&
      /^(h|hours|stunden|min|minutes)$/.test(unit)
    ) {
      const range = target.pending.match(
        /(\d+(?:\.\d+)?) \/ [\d.]+ \/ (\d+(?:\.\d+)?)/,
      );
      if (!range) throw Error("Select the mixing example again.");
      changes.push({
        id: focus,
        values: [
          +range[1],
          Number(amount) * (/^(min|minutes)$/.test(unit) ? 1 : 60),
          +range[2],
        ],
        assumption: false,
        reason: "Revised most likely time. The range is unchanged.",
      });
    } else
      return done("In this preview you can adjust the most likely duration.", [
        "What time should I use, e.g. 8.5 h?",
      ]);
    return done(
      "Review the corrected value and its linked objects. Your plant is unchanged.",
    );
  }

  if (explicitIntent(text)?.gate)
    throw Error(
      "Select the room on Plant map first and finish any pending changes.",
    );
  const move = text.match(
    /^(?:move gate|tor)\s+G?([1-9]\d?)\s+([NESW])\s+(\d+(?:[.,]\d+)?)\s*m?(?:\s+(\d+(?:[.,]\d+)?)\s*m?)?$/i,
  );
  if (move) {
    const room = targets.find((t) => t.impact.startsWith("Selected room · "));
    if (!room) throw Error("Select the room on Plant map first.");
    const [, index, side, centre, width] = move;
    add(
      room.id,
      {
        gate: "G" + index,
        gateWall: side.toUpperCase(),
        gatePositionM: centre,
        ...(width && { gateWidthM: width }),
      },
      "Check the wall, gate centre and width.",
    );
    return done(
      "Review the gate before accepting. In Discuss, try “width 3 m”, “centre 6 m” or a wall letter (N, E, S, W).",
    );
  }
  const inherit = /^(inherit usage|nutzung erben)$/i.test(text);
  const supply = text.match(
    /^(?:kanban replenishment|kanban[- ]nachschub) (on|off|an|aus)$/i,
  );
  if (inherit || supply) {
    const rack = targets.find((t) => t.impact.startsWith("Selected rack · "));
    if (!rack) throw Error("Select a rack area on Plant map first.");
    add(
      rack.id,
      {
        scope: "selected",
        ...(inherit
          ? { usage: "inherit" }
          : { replenishment: /^(on|an)$/i.test(supply![1]) ? "yes" : "no" }),
      },
      inherit
        ? "Restore parent usage."
        : "Review Kanban supply for the selected area.",
    );
    return done("Review the selected rack area before accepting.");
  }
  const assignment = text.match(
    /^(?:use the selected (slots|buffer) for )?(?:shared |gemeinsame[rn]? )?(delivery|pickup|kanban|anlieferung|abholung)(?: (?:with|mit) [“"]?(.+?)["”]?)?$/i,
  );
  if (assignment) {
    const target = targets.find((t) =>
      /^Selected (rack|buffer) · /.test(t.impact),
    );
    const rack = target?.impact.startsWith("Selected rack");
    if (
      !target ||
      (assignment[1] && rack !== (assignment[1].toLowerCase() === "slots"))
    )
      throw Error("Select a rack area or buffer on Plant map first.");
    const mode = assignment[2].toLowerCase();
    const usage =
      mode === "kanban"
        ? "kanban"
        : /^(delivery|anlieferung)$/.test(mode)
          ? "inbound"
          : "outbound";
    if (!rack && usage === "kanban") throw Error("Select a rack for Kanban.");
    const material = targets.filter(
      (t) =>
        t.id.startsWith("material:") &&
        t.label.toLowerCase() === "material · " + assignment[3]?.toLowerCase(),
    );
    if ((usage === "kanban" || assignment[3]) && material.length !== 1)
      return done(
        "Choose an existing material by its full name, for example “Shared Kanban with Base resin”.",
      );
    add(
      target.id,
      {
        ...(rack && { scope: "selected" }),
        usage,
        machine: "none",
        ...(assignment[3] && { material: material[0].id }),
      },
      usage === "kanban"
        ? "Reserve one material for all equipment."
        : "Share the handoff first come, first served.",
    );
    return done(
      "Review the proposed assignment. Equipment is optional. Only accepted changes update the plant.",
    );
  }

  if (message.trim() === sampleMaterialsRequest) {
    const anchors = sampleAnchors(targets);
    if (!anchors)
      throw Error("Check the mixing hall and finish any pending edits first.");
    const { delivery, pickup, mixer } = anchors;
    const material = (
      name: string,
      quantity: string,
      materialType: "raw" | "wip",
    ) =>
      add(
        slot("material"),
        {
          name,
          quantity,
          materialType,
          container: "Drum",
          unit: "kg",
          storage: materialType === "raw" ? "Room temperature" : "Freezer",
        },
        "Illustrative packaging and storage. Confirm with the material specification.",
      );
    const inputs = [
      material("Base resin", "50", "raw"),
      material("Hardener", "25", "raw"),
    ].join(",");
    const output = material("Resin H1", "80", "wip");
    add(
      delivery,
      { material: inputs, machine: mixer },
      "Deliver both inputs to M1.",
    );
    add(
      pickup,
      { material: output, machine: mixer },
      "Collect the output resin from M1.",
    );
    return assistantReply(
      {
        reply:
          "Review the sample containers and storage conditions. Both inputs share M1’s delivery buffer. Resin H1 uses its pickup buffer. The room remains available for compatible materials. No recipe, route or stock is created.",
        questions: [],
        changes: changes.map((c) => ({ ...c, assumption: true })),
      },
      targets,
    );
  }
  const simple = text.match(/^add mixer (.+)$/i);
  if (simple && !/ with /i.test(simple[1])) {
    if (
      /\b(?:and|or|und|oder|then|also|delete|remove|set|change|assign|add)\b|[;,?]/i.test(
        simple[1],
      )
    )
      return done("Use a single name or the mixer and crew example.", [
        "Which mixer should I add?",
      ]);
    add(
      slot("equipment"),
      { kind: "mixer", name: simple[1] },
      "Automatic placement with unverified equipment defaults.",
    );
    changes[0].assumption = true;
    return done(
      "Check the name, maximum batch size and crew in Equipment. You can edit the proposal before accepting. A recipe and route approval are separate steps.",
    );
  }
  if (guide) {
    const equipment = machine(targets, guide[2]);
    if (/recipe/i.test(guide[1]))
      return done(
        "Open Equipment, select " +
          guide[2] +
          " and choose Recipes & BOM. Choose a base from Recipe library or select New recipe. Pick or create the output and inputs under Bill of materials. Add the timed steps under Procedure. To change one step, focus People, choose Use field and ask “Set field to 2”. Review the route approval before planning.",
      );
    if (/matrix/i.test(guide[1]))
      return done(
        "Open Equipment, select " +
          guide[2] +
          " and choose Changeover matrix. Pick a crew size and record setup and cleaning times in minutes for each direction. Leave unknown times blank.",
      );
    return done(
      equipment.current +
        ". " +
        equipment.impact +
        " In Equipment, verify the rated capacity and crew against your records before approving a route." +
        (equipment.current.includes(" · Rewinder · ")
          ? ""
          : " For maintenance, use the exact component name, for example “Service Drive on " +
            guide[2] +
            " every 500 hours for 45 minutes”."),
    );
  }

  const escalation = text.match(
    /^add supplier escalation after ([1-9]\d?) late deliveries to the backlog$/i,
  );
  if (escalation) {
    const target = targets.find((t) => t.kind === "process");
    return assistantReply(
      {
        reply:
          "A reusable supplier escalation rule could help here. Review the priority and decision window in Backlog. No process has changed.",
        changes: [],
        questions: [],
        backlog: [
          {
            targetId: target?.id ?? "",
            kind: "component",
            component: "Supplier escalation for repeated delays",
            priority: "medium",
            purpose:
              "Notify Purchasing after " +
              escalation[1] +
              " late deliveries from the same supplier.",
            rationale:
              "Repeated delays can affect several orders. The escalation window and business impact still need confirmation.",
            question:
              "Over what time window should late deliveries count, and who can approve a substitute supplier?",
          },
        ],
      },
      targets,
      focus,
    );
  }
  if (text.startsWith("Review backlog item “")) {
    return done(
      "Use the backlog question to confirm how the plant works. Edit the item to capture the answer or change its priority. Open Examples to try a process change. Free-form discussion needs the connected assistant.",
    );
  }
  const orderChange =
    previewSmallerOrder(text, targets) ??
    previewEarlierStart(text, targets) ??
    previewStockDuration(text, targets);
  if (orderChange) {
    changes.push(orderChange);
    return done(
      "Use Test draft to compare the delivered amounts and see when production can start.",
    );
  }
  const localChange =
    previewLargerTrip(text, targets) ??
    previewModuleDuration(text, targets) ??
    previewPreferredOnly(text, targets) ??
    previewCargoCorrection(text, targets);
  if (localChange) {
    changes.push(localChange);
    return done(
      "Compare both runs with Test draft. The shared definition and other uses keep their settings.",
    );
  }
  const receiptTime = text.match(
    /^add goods receipt to M2 with (\d+) minutes? for receiving$/i,
  );
  const checkTime = text.match(
    /^insert a (\d+) minute check before mixing on M2$/i,
  );
  const duration = (receiptTime ?? checkTime)?.[1];
  if (duration) {
    changes.push(localProcess(targets, duration, !!receiptTime));
    return done(
      receiptTime
        ? "The new branch follows one scheduled lot. The 60 minute wait and lab settings are examples. Failed lots go into quarantine. Try Test draft and compare the pass and fail paths. Edit a step directly or use Discuss with “15 min” for receiving."
        : "Check the lot before mixing. A qualified M2 operator is required. Edit the duration or try Discuss with “8 min”.",
    );
  }
  const mixer =
    text.match(
      /^add mixer (.+?) with (\d+(?:\.\d+)?) kg capacity and assign ([1-6]) (early|late|night) shift operators?$/i,
    ) ??
    text.match(
      /^(?:erstelle|ergänze) mischer (.+?) mit (\d+) kg und ([1-6]) (früh|spät|nacht)schicht(?:mitarbeiter)?$/i,
    );
  if (mixer) {
    const [, name, capacity, crew, shift] = mixer;
    const eq = add(
      slot("equipment"),
      { kind: "mixer", name, capacity, crew },
      "New mixer with automatic placement. Production routes still need approval.",
    );
    for (let i = 0; i < Number(crew); i++)
      add(
        slot("operator"),
        { shift: shifts[shift.toLowerCase()], skills: eq, assignment: eq },
        "Qualify and assign one new production operator to " + name + ".",
      );
    return done(
      "Review " +
        name +
        " and its production crew. The mixer needs a recipe and route approval before it can produce. Edit the batch size or each operator’s shift directly, or use Discuss to try “400 kg”.",
    );
  }
  const receipt = text.match(
    /^add raw material (.+?) in (\d+(?:\.\d+)?) kg drums with (\d+) days? lead time and a delivery (?:buffer|point) with (\d+) slots? at (.+)$/i,
  );
  if (receipt) {
    const [, name, quantity, deliveryLeadDays, capacity, station] = receipt;
    const equipment = machine(targets, station);
    const material = add(
      slot("material"),
      {
        name,
        quantity,
        deliveryLeadDays,
        unit: "kg",
        container: "Drum",
        materialType: "raw",
      },
      "Drum size and planned delivery time from your request.",
    );
    add(
      slot("location"),
      {
        name: name + " · " + station,
        kind: "inbound",
        capacity,
        machine: equipment.id,
        material,
      },
      "A delivery buffer linked to the material and machine.",
    );
    return done(
      "The delivery buffer links " +
        name +
        " to " +
        station +
        ". This leaves stock and recipes unchanged. Edit the drum size or lead time in Materials, or use Discuss to try “7 days”.",
    );
  }
  const freezer =
    text.match(/^add freezer (.+?) with (\d+) slots?$/i) ??
    text.match(
      /^erstelle (?:freezer|kühllager) (.+?) mit (\d+) (?:stell)?plätzen$/i,
    );
  if (freezer) {
    add(
      slot("location"),
      { kind: "freezer", name: freezer[1], capacity: freezer[2] },
      "Automatic placement for an empty freezer with the requested number of slots.",
    );
    return done(
      "Drag the outline to a free spot on the map. Edit the capacity directly or use Discuss to try “30 slots”.",
    );
  }
  const fill = text.match(
    /^Set filling for recipe “([^“”]+)” on “([^“”]+)” to “([^“”]+)” with (\d+) min per container and (\d+) min per slot$/i,
  );
  if (fill) {
    const [, recipe, name, fillPack, minutesPerContainer, minutesPerSlot] =
      fill;
    add(
      machine(targets, name).id,
      { recipe, fillPack, minutesPerContainer, minutesPerSlot },
      "Use the output pack from Materials. The partial container needs the full handling time.",
    );
    return done(
      "Check the example times and pack before accepting. Final pickup frees the mixer for cleaning. In Discuss, try “5 min per container” or “2 min per slot”.",
    );
  }
  const cycle = text.match(
    /^set the (H\d+) cycle on (.+?) to ([\d.]+) to ([\d.]+) hours?, usually ([\d.]+)$/i,
  );
  if (cycle) {
    const [, resin, name, low, high, mode] = cycle;
    const id = machine(targets, name).id.slice("equipment:".length);
    const matches = targets.filter(
      (t) =>
        t.id.startsWith("cycle:" + id + ":") &&
        t.label
          .toLowerCase()
          .includes(" · resin " + resin.toLowerCase() + " · "),
    );
    if (matches.length !== 1)
      throw Error("Choose an existing mixer and resin recipe.");
    changes.push({
      id: matches[0].id,
      values: [+low * 60, +mode * 60, +high * 60],
      reason:
        "Minimum, most likely and maximum in minutes, excluding cleaning.",
      assumption: false,
    });
    return done(
      "The nominal time follows the most likely cycle. Cleaning is separate. Edit the three times in minutes or use Discuss to try “8.5 h”.",
    );
  }
  return done(
    "This local preview recognizes the editable examples. Open Examples and adjust the names and numbers. Free-form chat and image analysis require the connected owner workspace.",
  );
}
