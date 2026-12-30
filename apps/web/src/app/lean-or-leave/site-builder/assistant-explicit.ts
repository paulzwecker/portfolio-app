import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { matchNewPack, previewPack } from "./assistant-pack-examples";
import type { ChatTarget } from "./assistant-types";

const normalize = (s: string) => s.normalize("NFC").trim().toLowerCase();

// Only accept a single, fully specified action against unambiguous records.
// A question about the current value, a relative increase, a negation,
// a list with an unknown machine or an extra instruction must not become
// a partial edit when the model could not produce a valid answer.
export function explicitIntent(message: string) {
  if (/[;\r\n]/.test(message)) return;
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
  if (
    pack &&
    !/ (and|und) (?:add|set|change|remove|delete|neues|füge|setze|ändere|lösche|entferne|\d)/.test(
      pack[6],
    )
  )
    return { pack: pack[6].trim(), text };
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

// A successful model call can return no proposal or omit an explicit value.
// Only recover a single deterministic instruction with no outstanding questions.
export function recoverExplicit(
  message: string,
  targets: ChatTarget[],
  answer: ReturnType<typeof assistantReply>,
) {
  if (
    answer.questions.length ||
    /[?？]/u.test(answer.reply) ||
    answer.backlog?.length ||
    answer.simulation ||
    answer.lookup ||
    targets.some((t) => t.pending)
  )
    return;
  const candidate = explicitRequest(message, targets);
  if (!candidate) return;
  const [expected] = candidate.changes;
  if (
    expected.id.startsWith("create:operator:") &&
    targets.filter((t) => t.id.startsWith("create:operator:")).length !== 1
  )
    return;
  const [received] = answer.changes;
  if (answer.changes.length === 1 && expected.id === received.id) {
    if (
      "values" in received &&
      "values" in expected &&
      received.values.length === 1 &&
      received.values[0] === expected.values[0]
    )
      return;
    if (
      "fields" in received &&
      "fields" in expected &&
      received.fields.length === expected.fields.length &&
      expected.fields.every(({ key, value }) => {
        const actual = received.fields
          .find((field) => field.key === key)
          ?.value.trim();
        if (!actual) return false;
        if (key === "skills")
          return (
            actual
              .split(",")
              .map((id) => id.trim())
              .sort()
              .join(",") === value.split(",").sort().join(",")
          );
        return (
          actual === value ||
          Number(actual.replace(",", ".")) === Number(value.replace(",", "."))
        );
      })
    )
      return;
  }
  return {
    ...candidate,
    reply:
      (received
        ? "The model proposal did not match the request. "
        : "The model returned no proposal. ") +
      "Prepared locally for review. " +
      candidate.reply,
  };
}

// A list of complete commands is all-or-nothing. The generic assistant handles
// other compound requests. Never fall back to just the first recognized line.
export function explicitBatch(lines: string[], targets: ChatTarget[]) {
  if (lines.length < 2 || !lines.every(explicitIntent)) return;
  if (lines.length > 30)
    return "Can you split this into at most 30 instructions?";
  const changes = new Map<
    string,
    ReturnType<typeof assistantReply>["changes"][number]
  >();
  const groups = new Map<string, number>();
  for (const [index, line] of lines.entries()) {
    const available = targets.filter(
      (t) => !t.id.startsWith("create:") || !changes.has(t.id),
    );
    const change = explicitRequest(line, available)?.changes[0];
    if (!change)
      return (
        "Check instruction " +
        (index + 1) +
        ". Which exact target, values and unit should I use? Repeat the complete list."
      );
    const old = changes.get(change.id);
    if (!old) {
      changes.set(change.id, change);
      continue;
    }
    if (
      !("fields" in old) ||
      !("fields" in change) ||
      !change.fields.some(
        (f) => (f.key === "gate" || f.key === "pack") && f.value === "new",
      )
    ) {
      return "Several instructions address the same value. Which final value should I use? Repeat the complete list.";
    }
    if (old.fields.length + change.fields.length > 30)
      return "Can you split this into smaller groups of packs or gates?";
    const n = (groups.get(change.id) ?? 1) + 1;
    groups.set(change.id, n);
    old.fields.push(
      ...change.fields.map(({ key, value }) => ({ key: key + "#" + n, value })),
    );
    old.assumption ||= change.assumption;
    old.reason = "Review all " + n + " new entries on this object.";
  }
  return assistantReply(
    {
      reply:
        "Prepared all " +
        lines.length +
        " instructions locally. Review each change before accepting.",
      questions: [],
      changes: [...changes.values()],
    },
    targets,
  );
}
