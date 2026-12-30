import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { matchNewPack, previewPack } from "./assistant-pack-examples";
import type { ChatTarget } from "./assistant-types";

const normalize = (s: string) => s.normalize("NFC").trim().toLowerCase();

// Only accept a single, fully specified action against unambiguous records.
// A question about the current value, a relative increase, a negation,
// a list with an unknown machine or an extra instruction must not become
// a partial edit when the model could not produce a valid answer.
export function explicitIntent(message: string) {
  const text = normalize(message)
    .replace(/\s+/g, " ")
    .replace(
      /^(?:(?:could|can|would) you |(?:kannst|könntest|würdest) du )?/,
      "",
    )
    .replace(/^(?:please|bitte) /, "")
    .replace(/[?!.]$/, "");
  const gate = text.match(
    /^(?:add (?:a )?(?:new )?gate(?: to the selected room)?|(?:neues )?tor(?: hinzufügen)?|(?:füge )?(?:dem ausgewählten raum|im ausgewählten raum) (?:ein )?tor (?:hinzu|hinzufügen))(?:\s+([nesw])\s+(\d+(?:[.,]\d+)?)\s*m?\s+(\d+(?:[.,]\d+)?)\s*m?)?$/,
  );
  if (gate) return { gate };
  const pack = matchNewPack(text);
  if (pack) return { pack: pack[6].trim(), text };
  const capacity =
    text.match(
      /^(increase|raise|set|change|reduce|lower|erhöhe|ändere|setze|senke) (?:bitte )?(?:the |die )?(.+) (?:to|auf) (\d{1,7}(?:[.,]\d{1,2})?)\s*kg$/,
    ) ??
    text.match(
      /^(die )?(.+) auf (\d{1,7}(?:[.,]\d{1,2})?)\s*kg (?:erhöhen|ändern|setzen|senken)$/,
    );
  if (capacity) {
    const subject = capacity[2];
    const asset =
      subject.match(
        /^(?:(?:(?:maximum |max\.? |maximale )(?:capacity|batch size|kapazität|chargengröße)|capacity|kapazität)|maximalkapazität) (?:of |for |von |für |bei )?(?:mixer |mischer )?([\p{L}\d_-]+)$/u,
      ) ??
      subject.match(
        /^(?:mixer |mischer )?([\p{L}\d_-]+)(?:['’]s)? (?:(?:maximum |max\.? |maximale )(?:capacity|batch size|kapazität|chargengröße)|capacity|kapazität)$/u,
      );
    const kg = Number(capacity[3].replace(",", "."));
    if (asset && kg > 0 && kg <= 1_000_000)
      return {
        asset: asset[1],
        kg,
        increase: /^(increase|raise|erhöhe) | erhöhen$/.test(text),
        decrease: /^(reduce|lower|senke) | senken$/.test(text),
      };
    return;
  }
  const worker =
    text.match(
      /^add (?:an?|one) (?:new )?(?:production )?(?:worker|operator|employee|person) (?:to|for|on) (?:the )?(early|late|night) shift (?:who is |that is )?(?:qualified for|with qualifications for) (.+)$/,
    ) ??
    text.match(
      /^add (?:an?|one) (?:new )?(early|late|night)[ -]shift (?:production )?(?:worker|operator|employee) (?:who is |that is )?qualified for (.+)$/,
    ) ??
    text.match(
      /^(?:füge |lege |erstelle )?(?:bitte )?ein(?:en|e) (?:neu(?:en|e) )?(?:(?:mit)?arbeiter(?:in)?|operator|person) (?:für die|in die|zur|in der) (früh|spät|nacht)schicht(?: hinzu| hinzufügen| an| anlegen)?,? (?:(?:der|die) (?:für )?(.+) qualifiziert ist|(?:qualifiziert für|mit qualifikation für) (.+))$/,
    );
  if (!worker) return;
  const shift = /^(früh|early)$/.test(worker[1])
    ? "early"
    : /^(spät|late)$/.test(worker[1])
      ? "late"
      : "night";
  const skills = (worker[2] ?? worker[3]).split(/,? (?:and|und) |, */);
  if (
    skills.every((name) => /^[\p{L}\d_-]+$/u.test(name)) &&
    new Set(skills).size === skills.length
  )
    return { shift, skills };
}

export function explicitRequest(message: string, targets: ChatTarget[]) {
  const intent = explicitIntent(message);
  if (!intent || !targets.length) return;
  if (intent.pack) {
    const result = previewPack(intent.text, targets);
    if (!result?.changes.length) return;
    return assistantReply(result, targets);
  }
  if (intent.gate) {
    const rooms = targets.filter(
      (t) =>
        t.id.startsWith("location:") && t.impact.startsWith("Selected room · "),
    );
    if (rooms.length !== 1 || rooms[0].pending) return;
    const [, side, centre, width] = intent.gate;
    const fields = [{ key: "gate", value: "new" }];
    if (side)
      fields.push(
        { key: "gateWall", value: side.toUpperCase() },
        { key: "gatePositionM", value: centre },
        { key: "gateWidthM", value: width },
      );
    return assistantReply(
      {
        reply:
          "Review the gate before accepting. In Discuss, try “width 3 m”, “centre 6 m” or a wall letter (N, E, S, W).",
        questions: [],
        changes: [
          {
            id: rooms[0].id,
            fields,
            reason: side
              ? "Check the wall, gate centre and width."
              : "Automatic placement on a free section of the room wall.",
            assumption: !side,
          },
        ],
      },
      targets,
    );
  }
  if (intent.asset) {
    const matches = targets.filter(
      (t) =>
        t.id.startsWith("capacity:") &&
        normalize(t.label) === intent.asset + " · maximum batch size" &&
        t.unit === "kg",
    );
    if (matches.length !== 1 || matches[0].pending) return;
    const target = matches[0];
    const current = Number(target.current);
    if (
      (intent.increase && intent.kg < current) ||
      (intent.decrease && intent.kg > current)
    )
      return;
    const reply =
      "Review the maximum batch size for " +
      target.label.split(" · ")[0] +
      ". Recipe quantities stay unchanged.";
    return assistantReply(
      {
        reply,
        questions: [],
        changes: [
          {
            id: target.id,
            values: [intent.kg],
            reason: reply,
            assumption: false,
          },
        ],
      },
      targets,
    );
  }
  if (!intent.skills) return;
  const slot = targets.find(
    (t) => t.id.startsWith("create:operator:") && !t.pending,
  );
  if (!slot) return;
  const stations: string[] = [];
  for (const name of intent.skills) {
    const matches = targets.filter(
      (t) =>
        t.id.startsWith("equipment:") &&
        normalize(t.label) === "equipment · " + name,
    );
    if (matches.length !== 1 || matches[0].pending) return;
    stations.push(matches[0].id);
  }
  const skills = stations.join(",");
  if (skills.length > 360) return;
  const reply =
    "Review one new " +
    intent.shift +
    " shift operator. The qualifications do not assign this person to a machine.";
  return assistantReply(
    {
      reply,
      questions: [],
      changes: [
        {
          id: slot.id,
          fields: [
            { key: "shift", value: intent.shift },
            { key: "skills", value: skills },
          ],
          reason: reply,
          assumption: false,
        },
      ],
    },
    targets,
  );
}

// A valid chat reply can still miss a fully specified creation request.
// Only recover a single operator from the same unambiguous draft targets.
export function unansweredWorker(
  message: string,
  targets: ChatTarget[],
  answer: ReturnType<typeof assistantReply>,
) {
  if (
    answer.changes.length ||
    answer.questions.length ||
    answer.reply.trim().endsWith("?") ||
    answer.backlog?.length ||
    answer.simulation ||
    answer.lookup ||
    targets.some((t) => t.pending) ||
    targets.filter((t) => t.id.startsWith("create:operator:")).length !== 1
  )
    return;
  const candidate = explicitRequest(message, targets);
  if (!candidate?.changes[0]?.id.startsWith("create:operator:")) return;
  return {
    ...candidate,
    reply:
      "The model returned no proposal. Prepared locally for review. " +
      candidate.reply,
  };
}
