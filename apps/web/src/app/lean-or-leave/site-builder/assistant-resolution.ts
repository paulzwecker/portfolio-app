import { namedRecipes } from "./assistant-recipe-names";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import {
  explicitIntent,
  explicitRequest,
  explicitBatch,
} from "./assistant-explicit";
import { scrapBasis } from "./recipe-scrap";
import { deliveryLeadDays } from "./material-policy";
import { supportSettings } from "./support";
import { workflowSettingId } from "./workflow-fields";
import { objectLinks } from "./assistant-master-data";
import type { ProcessFocus } from "./assistant-process";
import type { ModelTarget } from "./assistant-model";
import { shareStorageFocus } from "./assistant-storage";
import type { ChatChange } from "./assistant-types";
import type { Finding } from "./intake-summary";
import type { Site } from "./model";
import { isRoom } from "./storage-layout";

const fold = (s: string) => s.trim().normalize("NFC").toLowerCase();
const unquote = (s: string) => s.trim().replace(/^[„“"«](.+)[”"“»]$/u, "$1");
const name = (t: ModelTarget) => t.label.slice(t.label.indexOf(" · ") + 3);
const existing = (t: ModelTarget) =>
  !t.create &&
  t.kind === "object" &&
  t.field !== "control" &&
  t.field !== "breaks";

export type FollowUp = {
  site: Site;
  complete: (text: string) => Resolution | undefined;
};
export type Resolution =
  | { kind: "ask"; question: string; followUp?: FollowUp }
  | { kind: "open"; target: ModelTarget; finding?: Finding }
  | { kind: "review"; proposal: ReturnType<typeof assistantReply> };

const pages = {
  operator: "Production",
  warehouse: "Warehouse",
  labstaff: "Lab",
  device: "devices",
  vehicle: "vehicles",
  rotation: "settings",
} as const;

function destination(site: Site, target: ModelTarget): Resolution {
  const { field, label, materialId, personId, resourceId, shift } = target;
  const item = { label, message: "" };
  if (field === "equipment") return { kind: "open", target };
  let finding: Finding;
  if (field === "location")
    finding = {
      ...item,
      tab: 0,
      asset: site.assets.find((a) => a.id === target.assetId),
    };
  else if (field === "material") finding = { ...item, tab: 4, materialId };
  else
    finding = {
      ...item,
      tab: 2,
      shift,
      people: {
        page: pages[field as keyof typeof pages],
        personId,
        resourceId,
      },
    };
  return { kind: "open", target, finding };
}

function candidates(site: Site, rows: ModelTarget[], input: string) {
  const text = fold(input).replace(" · ", " ");
  const object = text.match(
    /^(shift model|schichtmodell|equipment|anlage|mixer|mischer|building|gebäude|room|raum|rack|regal|location|material|person|operator|mitarbeiter(?:in)?|vehicle|fahrzeug|lab equipment|device|laborgerät)(?: (.+))?$/u,
  );
  const exact = rows.filter(
    (t) =>
      fold(name(t)) === unquote(fold(input)) || fold(t.label) === fold(input),
  );
  if (!object) return { matches: exact, options: rows };
  const subject = object[1];
  const options = rows.filter((t) => {
    if (/person|operator|mitarbeiter/.test(subject)) return !!t.personId;
    if (/material/.test(subject)) return t.field === "material";
    if (/vehicle|fahrzeug/.test(subject)) return t.field === "vehicle";
    if (/device|laborgerät|lab equipment/.test(subject))
      return t.field === "device";
    if (/model/.test(subject)) return t.field === "rotation";
    if (/equipment|anlage/.test(subject)) return t.field === "equipment";
    if (subject === "location") return t.field === "location";
    const asset = site.assets.find((a) => a.id === t.assetId);
    if (!asset) return false;
    if (/room|raum/.test(subject)) return isRoom(asset);
    if (/building|gebäude/.test(subject)) return asset.kind === "hall";
    return asset.kind === (/rack|regal/.test(subject) ? "rack" : "mixer");
  });
  const matches = object[2]
    ? options.filter((t) => fold(name(t)) === unquote(object[2]))
    : [];
  // “Mixer A” could mean the object named Mixer A or mixer A.
  // Never infer a different type, or remove an object named only “Mixer”.
  const literal = object[2] ? exact.filter((t) => options.includes(t)) : [];
  return { matches: [...new Set([...matches, ...literal])], options };
}

function choice(rows: ModelTarget[]) {
  const labels: string[] = [];
  for (const t of rows.slice(0, 5)) {
    const label =
      t.field === "capacity"
        ? t.label.slice(0, -" · Maximum batch size".length)
        : t.label;
    if (labels.join(", ").length + label.length > 410) break;
    labels.push(label);
  }
  return labels.join(", ");
}
function ask(question: string, followUp?: FollowUp): Resolution {
  return { kind: "ask", question, followUp };
}
function review(proposal: ReturnType<typeof explicitRequest>): Resolution {
  return proposal
    ? { kind: "review", proposal }
    : ask(
        "Which exact item and value should I use? Please repeat the full request.",
      );
}

// Resolve only literal one-turn commands. The provider cannot choose an
// editor, navigate through arbitrary UI controls, or answer a local question.
export function resolveRequest(
  site: Site,
  catalogue: ModelTarget[],
  input: string,
  roomId?: string,
  prior?: FollowUp,
  process?: ProcessFocus,
): Resolution | undefined {
  try {
    return resolveValid(site, catalogue, input, roomId, prior, process);
  } catch {
    // The Context pane runs the same resolution while the user is typing.
    // Malformed numbers or out-of-range values are a question, never a partial edit.
    return ask(
      "Which values should I use? Check the units, ranges and object names, then repeat the full request.",
    );
  }
}

function resolveValid(
  site: Site,
  catalogue: ModelTarget[],
  input: string,
  roomId?: string,
  prior?: FollowUp,
  process?: ProcessFocus,
): Resolution | undefined {
  const lines = input
    .split(/[;\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    const proposal = explicitBatch(
      lines,
      roomId ? shareStorageFocus(site, catalogue, roomId) : catalogue,
    );
    if (typeof proposal === "string") return ask(proposal);
    if (proposal) return review(proposal);
    return;
  }
  const text = input
    .trim()
    .replace(
      /^(?:(?:could|can|would) you |(?:kannst|könntest|würdest) du )?(?:please |bitte )?/i,
      "",
    )
    .replace(/[.!?]$/, "")
    .trim();
  if (
    prior &&
    !/^(?:add|set|change|open|go to|delete|remove|create|list|show|how|what|who|why|öffne|gehe|lösche|entferne|setze|ändere|füge|erstelle|zeige|wie|was|wer|warum) /i.test(
      text,
    )
  ) {
    if (prior.site !== site)
      return ask(
        "The plant changed. Can you repeat the full request for the current plant?",
      );
    const next = prior.complete(text);
    if (next) return next;
    if (text.length <= 100 && !input.includes("?") && !explicitIntent(input))
      return ask(
        "I could not identify a unique answer. Can you repeat the full request with an exact name and value?",
      );
  }
  // Two fixed losses on one uniquely named machine recipe. Do not infer
  // a recipe from an operation, a product name or an earlier selection.
  const scrap = text.match(
    /^(?:setze für rezept|set for recipe) [„“"]([^„“”"]+)[“”"] (?:auf|on) (.+?) (?:den )?(?:anfahr[- ]?(?:ausschuss|scrap)|start[- ]?up scrap) (?:auf|to) (\d+(?:[.,]\d+)?)\s*(kg|m) (?:und|and) (?:den )?(?:endausschuss|wechsel[- ]?ausschuss|changeover[- ]?scrap) (?:auf|to) (\d+(?:[.,]\d+)?)\s*(kg|m)$/iu,
  );
  if (scrap && !input.includes("?")) {
    const [, label, equipment, start, unit, end, tailUnit] = scrap;
    const matches = catalogue.filter(
      (t) =>
        t.field === "equipment" &&
        !t.create &&
        fold(name(t)) === fold(unquote(equipment)),
    );
    const machine = site.assets.find((a) => a.id === matches[0]?.assetId);
    const recipes =
      machine &&
      namedRecipes(site, machine).filter((r) => fold(r.name) === fold(label));
    const basis =
      machine &&
      recipes?.length === 1 &&
      scrapBasis(recipes[0].recipe, machine.kind);
    if (
      matches.length !== 1 ||
      !basis ||
      fold(unit) !== basis.unit ||
      fold(tailUnit) !== basis.unit
    )
      return ask(
        "Check the exact recipe and machine names. Use kg for mixers and m for film, tape and slitter recipes.",
      );
    return review(
      assistantReply(
        {
          reply: "Review both losses on " + machine.name + " before accepting.",
          questions: [],
          changes: [
            {
              id: matches[0].id,
              fields: [
                { key: "recipe", value: recipes[0].name },
                { key: basis.fields[0], value: start },
                { key: basis.fields[1], value: end },
              ],
              reason:
                "Apply startup and changeover scrap once per " +
                basis.scope +
                ".",
              assumption: false,
            },
          ],
        },
        matches,
      ),
    );
  }
  // Use the selected block on the open canvas. A name from an earlier
  // diagnostic answer cannot authorize an edit to another graph or revision.
  const duration =
    text.match(
      /^setze die dauer von [„"“]([^„"“”]+)[“"”] von (\d+)(?: min(?:uten)?)? auf (\d+) min(?:uten)?$/iu,
    ) ??
    text.match(
      /^change the duration of [“"]([^“"”]+)[”"] from (\d+)(?: min(?:utes?)?)? to (\d+) min(?:utes?)?$/iu,
    );
  if (duration && !input.includes("?")) {
    const target =
      process &&
      catalogue.find(
        (t) => t.field === "process" && t.modelId === process.modelId,
      );
    const model =
      target && site.workflows?.find((w) => w.id === target.modelId);
    const block = model?.graph.blocks.find((b) => b.id === process?.blockId);
    const index = block && target?.processBlocks?.indexOf(block.id);
    if (
      !target ||
      !block ||
      index === undefined ||
      index < 0 ||
      fold(block.name) !== fold(duration[1]) ||
      block.minutes !== Number(duration[2])
    )
      return ask(
        "Select the named step in Processes and check its current duration before repeating the request.",
      );
    if (
      block.maxMinutes !== undefined ||
      block.times?.length ||
      block.states?.length ||
      block.durationDistribution
    )
      return ask(
        "This step has additional timing rules. Review its duration in Processes.",
      );
    return review(
      assistantReply(
        {
          reply: "Review the duration change for " + block.name + ".",
          questions: [],
          changes: [
            {
              id: target.id,
              assumption: false,
              reason:
                "Change the selected step from " +
                block.minutes +
                " to " +
                duration[3] +
                " min. Rerun the same plan to compare material waits.",
              operations: [
                {
                  op: "block",
                  ref: "b" + (index + 1),
                  fields: [{ key: "minutes", value: duration[3] }],
                },
              ],
            },
          ],
        },
        [target],
      ),
    );
  }
  const creeler =
    text.match(
      /^setze die verzögerung an creeler (\d+) auf (\d+)\s*min(?:uten?)?$/iu,
    ) ??
    text.match(
      /^set (?:the )?delay at creeler (\d+) to (\d+)\s*min(?:utes?)?$/iu,
    );
  if (creeler && !input.includes("?")) {
    const station = Number(creeler[1]);
    const delay = Number(creeler[2]);
    const settings = supportSettings(site).creel;
    const values = { delayedStation: station, delay };
    const targets = catalogue.filter(
      (t) => t.field === "workflow" && t.workflow === "creel",
    );
    if (!targets.length || station < 1 || station > settings.slots)
      return ask(
        "Choose an existing creeler station, numbered from 1 to " +
          settings.slots +
          ".",
      );
    const changes = Object.entries(values).flatMap(([key, value]) => {
      const id = workflowSettingId("creel", key);
      if (targets.find((t) => t.id === id)?.current === String(value))
        return [];
      return [
        {
          id,
          values: [value],
          reason:
            "Use " +
            delay +
            " min per new load at station " +
            station +
            ". This replaces the previous station selection and delay.",
          assumption: false,
        },
      ];
    });
    if (!changes.length)
      return ask(
        "This station already has that delay. Which setting should change?",
      );
    return review(
      assistantReply(
        {
          reply:
            "Review the station and delay together. The operator is released after loading.",
          questions: [],
          changes,
        },
        targets,
      ),
    );
  }
  // Change only timing in the master record. This request never places an order.
  const timing = text.match(
    /^(?:setze für|set for) (.+?) (?:die lieferantenbindung auf|(?:the )?supplier lead time to) (\d+)\s*(?:h|stunden?|hours?) (?:und das prüffenster auf|and (?:the )?purchase review window to) (\d+)\s*(?:h|stunden?|hours?)$/iu,
  );
  if (timing && !input.includes("?")) {
    const matches = catalogue.filter(
      (t) =>
        t.field === "material" &&
        !t.create &&
        fold(name(t)) === fold(unquote(timing[1])),
    );
    const material = site.materials?.find(
      (m) => m.id === matches[0]?.materialId,
    );
    if (
      matches.length !== 1 ||
      !material ||
      deliveryLeadDays(site, material) === undefined
    )
      return ask(
        "Which purchased material should change? Repeat the request using the full material name.",
      );
    return review(
      assistantReply(
        {
          reply:
            "Review both purchasing times. Existing commitments stay fixed.",
          questions: [],
          changes: [
            {
              id: matches[0].id,
              fields: [
                { key: "supplierLeadHours", value: timing[2] },
                { key: "purchaseReviewHours", value: timing[3] },
              ],
              reason:
                "Set the supplier lead time and the earlier review window for this material.",
              assumption: false,
            },
          ],
        },
        matches,
      ),
    );
  }
  const action = text.match(
    /^(open|go to|navigate to|öffne|oeffne|geh(?:e)? zu|spring(?:e)? zu|remove|delete|lösche|entferne) (?:(?:the|die|den|das|dem|der) )?(.+)$/i,
  );
  if (action) {
    const remove = /^(remove|delete|lösche|entferne)$/i.test(action[1]);
    // Nested removal has its own typed fields. Never turn it into removal of its parent.
    if (
      remove &&
      /^(?:pack|gebinde|component|bauteil|komponente|gate|tor|qualification|qualifikation|assignment|zuordnung|test|prüfplan|absence|abwesenheit|training|skill|link|step|block|connection|ingredient|input|phase|recipe|rezept|zutat|rohstoff|schritt)\b/i.test(
        action[2],
      )
    )
      return;
    const rows = catalogue.filter(existing);
    const { matches, options } = candidates(site, rows, action[2]);
    if (matches.length === 1) {
      if (!remove) return destination(site, matches[0]);
      const target = matches[0];
      return review(
        assistantReply(
          {
            reply:
              "Review the removal of " +
              target.label +
              " and its links before accepting.",
            questions: [],
            changes: [
              {
                id: target.id,
                fields: [{ key: "remove", value: "yes" }],
                reason: "Requested removal of " + target.label,
                assumption: false,
              },
            ],
          },
          [target],
        ),
      );
    }
    const choices = matches.length ? matches : options;
    return ask(
      "Which exact object do you mean? " +
        (remove
          ? "Repeat the removal with a unique type and name or profile code. "
          : "Specify the type and full name or profile code. ") +
        choice(choices),
      remove
        ? undefined
        : {
            site,
            complete: (value) => {
              const targets = candidates(site, choices, value).matches;
              if (targets.length === 1) return destination(site, targets[0]);
            },
          },
    );
  }

  const intent = explicitIntent(input);
  if (intent?.gate) {
    const rooms = catalogue.filter(
      (t) =>
        t.field === "location" &&
        !t.create &&
        site.assets.some((a) => a.id === t.assetId && isRoom(a)),
    );
    if (rooms.some((t) => t.assetId === roomId)) return;
    return ask(
      "Which room should receive the gate? Enter its exact name or select it on Plant map. " +
        choice(rooms),
      {
        site,
        complete: (value) => {
          const selected = candidates(site, rooms, value).matches;
          if (selected.length === 1)
            return review(
              explicitRequest(
                input,
                shareStorageFocus(site, selected, selected[0].assetId),
              ),
            );
        },
      },
    );
  }
  if (intent?.pack && !/ (and|und) /i.test(intent.pack)) {
    const materials = catalogue.filter(
      (t) => t.field === "material" && !t.create,
    );
    const matches = materials.filter((t) => fold(name(t)) === intent.pack);
    if (matches.length === 1) {
      if (!explicitRequest(input, matches))
        return ask(
          "Which quantity should the pack contain in the material's existing unit? Please repeat the full request.",
        );
      return;
    }
    return ask(
      "Which material should receive this pack? Enter the full name. " +
        choice(materials),
      {
        site,
        complete: (value) => {
          const selected = candidates(site, materials, value).matches;
          if (selected.length === 1)
            return review(
              explicitRequest(
                intent.text.slice(0, -intent.pack.length) + name(selected[0]),
                selected,
              ),
            );
        },
      },
    );
  }
  const alternatives = / (?:or|oder) /i.test(text);
  const worker = alternatives
    ? explicitIntent(text.replace(/ (?:or|oder) /gi, " and "))
    : intent;
  if (worker?.skills) {
    const equipment = catalogue.filter(
      (t) => t.field === "equipment" && !t.create,
    );
    const uncertain = worker.skills.filter(
      (skill) => equipment.filter((t) => fold(name(t)) === skill).length !== 1,
    );
    if (uncertain.length || alternatives)
      return ask(
        "Which equipment should the operator be qualified for? Enter all exact names." +
          (uncertain.length
            ? " Check " + uncertain.join(", ") + "."
            : " You can also say “both”."),
        {
          site,
          complete: (value) => {
            const selection =
              /^(both|beide)$/i.test(value) &&
              alternatives &&
              worker.skills.length === 2
                ? worker.skills.join(", ")
                : value;
            const request =
              "Add an " +
              worker.shift +
              " shift operator qualified for " +
              selection;
            if (explicitIntent(request)?.skills)
              return review(explicitRequest(request, catalogue));
          },
        },
      );
  }
  const limits = catalogue.filter((t) => t.field === "capacity");
  const limitName = (t: ModelTarget) =>
    fold(t.label.slice(0, -" · Maximum batch size".length));
  function requestValue(mixer: string, matches: ModelTarget[], warning = "") {
    return ask(
      warning + "What maximum batch size in kg should I use for " + mixer + "?",
      {
        site,
        complete: (value) => {
          const amount = value.match(/^(\d{1,7}(?:[.,]\d{1,2})?)\s*(?:kg)?$/i);
          if (amount)
            return review(
              explicitRequest(
                "Set " + mixer + " capacity to " + amount[1] + " kg",
                matches,
              ),
            );
        },
      },
    );
  }
  const missing = text.match(
    /^(?:set|change|setze|ändere) (?:the |die )?(?:mixer |mischer )?(?:maximum |maximale )?(?:capacity|batch size|kapazität|chargengröße) (?:to|auf) (\d{1,7}(?:[.,]\d{1,2})?)\s*kg$/i,
  );
  if (intent?.asset || missing) {
    const matches = limits.filter((t) => limitName(t) === intent?.asset);
    if (intent?.asset && !missing && matches.length === 1) {
      if (!explicitRequest(input, matches))
        return requestValue(
          intent.asset,
          matches,
          "The requested change conflicts with the current capacity. ",
        );
      return;
    }
    const kg = intent?.kg ?? Number(missing![1].replace(",", "."));
    return ask(
      "Which mixer should have a maximum batch size of " +
        kg +
        " kg? Enter the exact name. " +
        choice(limits),
      {
        site,
        complete: (value) => {
          const matches = limits.filter(
            (t) => limitName(t) === fold(unquote(value)),
          );
          const verb = intent?.increase
            ? "Increase"
            : intent?.decrease
              ? "Reduce"
              : "Set";
          if (matches.length === 1)
            return review(
              explicitRequest(
                verb + " " + unquote(value) + " capacity to " + kg + " kg",
                matches,
              ),
            );
        },
      },
    );
  }
  const incomplete = text.match(
    /^(?:set|change|setze|ändere) (?:the |die )?(?:capacity of |kapazität von )?([\p{L}\d_-]+)(?: capacity| kapazität)?(?: to| auf)?$/iu,
  );
  if (incomplete && /capacity|kapazität/i.test(text)) {
    const matches = limits.filter((t) => limitName(t) === fold(incomplete[1]));
    if (matches.length === 1) return requestValue(incomplete[1], matches);
  }
}

// A choice from a truncated transport sample is not evidence that a
// reference is unique in the plant. Check edited records and foreign keys.
export function ambiguousChange(
  rows: ModelTarget[],
  changes: ChatChange[],
  selectedRoom?: string,
  fromProvider = false,
) {
  // A proposal to remove a whole record must match the unique object named
  // by the user. An instruction to remove a single gate, pack or recipe is
  // never authority to stage its parent for deletion.
  if (
    fromProvider &&
    changes.some(
      (c) => "fields" in c && c.fields.some((f) => f.key === "remove"),
    )
  ) {
    return "Should only part of the record change? To remove a whole object, repeat Delete with its exact type and name or profile code.";
  }
  const ids = new Set(
    changes.flatMap((c) => [
      c.id,
      ...("fields" in c
        ? c.fields.flatMap((f) =>
            f.key === "shift" && f.value.startsWith("rotation:")
              ? [f.value.split("/")[0]]
              : objectLinks.has(f.key)
                ? f.value.split(",").map((key) => key.trim())
                : [],
          )
        : []),
    ]),
  );
  for (const t of rows) {
    if (
      !ids.has(t.id) ||
      t.create ||
      (t.field === "location" && t.assetId === selectedRoom)
    )
      continue;
    if (
      rows.some(
        (other) =>
          other.id !== t.id &&
          !other.create &&
          other.field === t.field &&
          fold(other.label) === fold(t.label),
      )
    )
      return (
        "Several records are labelled " +
        t.label +
        ". Which one should change? Give each a distinct name or use its editor."
      );
  }
}
