import type { ChatTarget } from "./assistant-types";

// Require an exact catalogue label and the purchase unit. An incomplete
// pack cannot silently replace the default.
export function matchNewPack(text: string) {
  return text.match(
    /^(?:add pack|neues gebinde) (\d+(?:[.,]\d+)?)\s*(m|kg)(?:,? (\d+(?:[.,]\d+)?)\s*kg)?(?:,? (?:±|\+\/-)?(\d+(?:[.,]\d+)?)\s*%)?(?:,? (\d+)\s*mm)? (?:for|für) (.+)$/i,
  );
}
export function previewPack(message: string, targets: ChatTarget[]) {
  const text = message.trim().replace(/[.!]$/, "");
  const add = matchNewPack(text);
  const action = text.match(
    /^(remove pack|gebinde löschen|make default|als standard) (P\d+) (?:for|für) (.+)$/i,
  );
  const test = text.match(
    /^(?:test|prüfe) (.+?) (?:after receipt|bei wareneingang) (?:and|und) (?:at|bei) (\d+(?:[.,]\d+)?)\s*% (?:of|von) (\d+) (?:days|tagen)$/i,
  );
  const name = add?.[6] ?? action?.[3] ?? test?.[1];
  if (!name) return;
  const rows = targets.filter(
    (t) =>
      t.id.startsWith("material:") &&
      t.label.toLowerCase() === "material · " + name.trim().toLowerCase(),
  );
  if (rows.length !== 1 || rows[0].pending)
    return {
      reply:
        "Use the full material name and review any pending change to it first.",
      changes: [],
      questions: [],
    };
  const item = rows[0];
  const fields: Record<string, string> = {};
  if (add) {
    if (
      !item.current.toLowerCase().includes(" " + add[2].toLowerCase() + " per ")
    )
      return {
        reply: "Use the same unit as the default pack.",
        changes: [],
        questions: [],
      };
    fields.pack = "new";
    fields.quantity = add[1];
    if (add[3]) fields.massKg = add[3];
    if (add[4]) fields.twoSigmaPct = add[4];
    if (add[5]) fields.heightMm = add[5];
  } else if (action) {
    fields.pack = action[2].toUpperCase();
    fields[/^(make|als)/i.test(action[1]) ? "packDefault" : "packRemove"] =
      "yes";
  } else if (test) {
    const previous = item.current
      .match(
        / · Tests ((?:receipt|production|dispatch|age)(?:,(?:receipt|production|dispatch|age))*)/,
      )?.[1]
      .split(",");
    Object.assign(fields, {
      testTriggers: [...new Set([...(previous ?? []), "receipt", "age"])].join(
        ",",
      ),
      agePercent: test[2],
      shelfLifeDays: test[3],
    });
    if (!previous)
      Object.assign(fields, {
        testMethod: "Incoming inspection",
        samplePeople: "1",
        samplingMinutes: "5",
        labMinutes: "30",
        sampleQuantity: "1",
        sampleUnit: "Sample",
        testFrequency: "lot",
      });
  }
  const reason = test
    ? "Review the test method, sample and timing in Materials."
    : "Review this allowed pack in Materials.";
  return {
    reply: reason,
    questions: [],
    changes: [
      {
        id: item.id,
        fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
        reason,
        assumption: !!test,
      },
    ],
  };
}
