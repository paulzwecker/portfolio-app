import { describe, expect, it } from "vitest";
import {
  editorRequest,
  matchByLabel,
  matchOption,
  modelEditor,
  stripFieldUnit,
} from "./assistant-actions";

describe("Direct editor commands", () => {
  it("uses explicit labels, preserves names and separates checkbox verbs", () => {
    expect(
      editorRequest("Could you please click on the button “Add person”?"),
    ).toEqual({ kind: "click", label: "Add person" });
    expect(editorRequest("Bitte öffne die Schichtmodelle.")).toEqual({
      kind: "open",
      label: "Schichtmodelle",
    });
    expect(
      editorRequest("Setze das Feld Materialname auf „Resin 1.0“."),
    ).toEqual({ kind: "set", label: "Materialname", value: "Resin 1.0" });
    expect(editorRequest("Check the Crew size")).toMatchObject({
      checkboxOnly: true,
    });
    expect(editorRequest("How big is that crew?")).toBeUndefined();
    expect(editorRequest("Click Add person\nClick Save")).toBeUndefined();
  });
  it.each([
    ["Aktiviere Restrollen vor dem Mischen prüfen", "yes"],
    ["Deaktiviere vor dem Mischen prüfen", "no"],
    ["Check before mixing", "yes"],
    ["Uncheck before mixing", "no"],
  ])(
    "matches the pre-mix check only as an explicit checkbox edit for %s",
    (text, value) => {
      const command = editorRequest(text);
      expect(command).toMatchObject({ kind: "set", checkboxOnly: true, value });
      const checkbox = { label: "Check before mixing" };
      const reuse = { label: "Use returned film" };
      expect(matchByLabel([checkbox, reuse], command!.label)).toBe(checkbox);
      expect(matchByLabel([reuse], command!.label)).toBeUndefined();
    },
  );
  it.each([
    ["Aktiviere dynamische Materialbedarfsplanung", "yes"],
    ["Deaktiviere die dynamische Materialbedarfsplanung", "no"],
    ["Check Reallocate released materials", "yes"],
    ["Uncheck dynamic material planning", "no"],
    ["Check dynamic material requirements planning", "yes"],
  ])("matches only the plant-wide allocation switch for %s", (text, value) => {
    const command = editorRequest(text);
    expect(command).toMatchObject({ kind: "set", checkboxOnly: true, value });
    const checkbox = { label: "Reallocate released materials" };
    const others = [
      { label: "Use returned film" },
      { label: "Check before mixing" },
    ];
    expect(matchByLabel([checkbox, ...others], command!.label)).toBe(checkbox);
    expect(matchByLabel(others, command!.label)).toBeUndefined();
  });
  it("strips only a matching unit from the selected numeric field", () => {
    expect(stripFieldUnit("700 m", "m")).toBe("700");
    expect(stripFieldUnit("0,5kg", "kg")).toBe("0,5");
    expect(stripFieldUnit("7 min", "min")).toBe("7");
    expect(stripFieldUnit("700 mm", "m")).toBe("700 mm");
    expect(stripFieldUnit("700 m", "kg")).toBe("700 m");
    expect(stripFieldUnit("700", "0")).toBe("700");
    expect(stripFieldUnit("clear m", "m")).toBe("clear m");
  });
  it("matches complete names, refuses ambiguity and never executes input selectors", () => {
    const rows = [{ label: "Shift models" }, { label: "F1" }, { label: "F10" }];
    expect(matchByLabel(rows, "Schichtmodelle")).toBe(rows[0]);
    expect(matchByLabel(rows, " F1 ")).toBe(rows[1]);
    expect(matchByLabel(rows, "F")).toBeUndefined();
    expect(matchByLabel(rows, "input[role='button']")).toBeUndefined();
    expect(() => matchByLabel([...rows, { label: "f1" }], "F1")).toThrow(
      "Several",
    );
  });
  it.each([
    ["Setze zusätzliche Bereitstellungszeit auf 28 min", "Extra staging time"],
    ["Setze Gebindewechsel auf 7 min", "Container change"],
    ["Aktiviere Einzelrollen verfolgen", "Track individual film rolls"],
    ["Deaktiviere Filmrollen einzeln verfolgen", "Track individual film rolls"],
    ["Setze Filmmeter pro Tag auf 12000", "Film metres per day"],
    ["Setze Filmlänge auf 2500 m", "Top and bottom film"],
    ["Setze Ober- und Unterfilm auf 1500 m", "Top and bottom film"],
    ["Set film metres per day to 24000", "Film metres per day"],
    ["Setze Rolle verpacken auf 5 min", "Wrap roll"],
    ["Setze Rolle kennzeichnen auf 2 min", "Label roll"],
    ["Setze Direkttransportfenster auf 90 min", "Direct transfer window"],
    ["Aktiviere Filmkampagnen planen", "Plan film campaigns"],
    ["Setze Filme pro Satz auf 3", "Films per set"],
    ["Setze Mindestvorsprung zur Tapeline auf 60 min", "Minimum tape lead"],
    [
      "Aktiviere Unterschiedliche Harzchargen erlauben",
      "Allow different resin batches",
    ],
    ["Setze Taperollenwechsel auf 5 min", "Tape roll change"],
    ["Aktiviere Restfilm verwenden", "Use returned film"],
    ["Deaktiviere Restrollen verwenden", "Use returned film"],
    ["Setze Restrollenwechsel auf 5 min", "Remnant change"],
    ["Set remnant change to 5 min", "Remnant change"],
    ["Setze Mindestrestmenge auf 120", "Minimum remainder"],
    ["Setze Lieferantenbindung auf 16 h", "Supplier lead time (h)"],
    ["Setze Prüffenster auf 4 h", "Purchase review window (h)"],
    ["Wähle m bei Restmengeneinheit", "Remainder unit"],
    ["Set container change to 7 min", "Container change"],
    ["Wähle F1 bei Technischer Stopp", "Technical stop"],
    ["Setze Stillstandsdauer auf 20 min", "Stop duration"],
    ["Wähle Tue bei Stoppbeginn Tag", "Stop start · Day"],
    ["Wähle 20:00 bei Stoppbeginn Uhrzeit", "Stop start · Time"],
    ["Setze Abholverzögerung auf 180 min", "Pickup delay"],
    ["Setze frühere Auslagerung auf 60 min", "Earlier withdrawal"],
    ["Aktiviere die palettenweise Bereitstellung", "Use pallet supply"],
  ])("matches a single visible film input for %s", (request, label) => {
    const parsed = editorRequest(request)!;
    const target = { label };
    expect(matchByLabel([target], parsed.label)).toBe(target);
    expect(() => matchByLabel([target, target], parsed.label)).toThrow(
      "Several",
    );
  });
  it.each([
    {
      de: "Filmreihenfolge",
      en: "Film sequence",
      choices: [
        ["Abwechselnd", "Alternate"],
        ["Feste Sätze", "Fixed sets"],
        ["Adaptive Sätze", "Adaptive sets"],
      ],
    },
    {
      de: "Restfilmstrategie",
      en: "Film reuse policy",
      choices: [
        ["Restrollen bevorzugen", "Prefer remnants"],
        ["Zeit sparen", "Save time"],
      ],
    },
  ])(
    "selects $en by its visible German or English option",
    ({ de, en, choices }) => {
      const field = { label: en };
      const options = choices.map(([, label]) => ({ label }));
      for (const [label, english] of choices)
        for (const request of [
          "Wähle " + label + " bei " + de,
          "Select " + english + " for " + en,
        ]) {
          const command = editorRequest(request);
          if (command?.kind !== "set") throw Error(request);
          expect(command.selectOnly).toBe(true);
          expect(matchByLabel([field], command.label)).toBe(field);
          expect(matchOption(options, command.value)?.label).toBe(english);
          expect(
            matchOption(
              options.filter((o) => o.label !== english),
              command.value,
            ),
          ).toBeUndefined();
        }
    },
  );
  it("supports German requests and only unambiguous option labels", () => {
    expect(editorRequest("Wähle M1 bei Anlage auswählen")).toEqual({
      kind: "set",
      label: "Anlage auswählen",
      value: "M1",
      selectOnly: true,
    });
    const options = [
      { label: "M1 · Mixer" },
      { label: "M10 · Mixer" },
      { label: "Early shift" },
    ];
    expect(matchOption(options, "M1")).toBe(options[0]);
    expect(matchOption(options, "Frühschicht")).toBe(options[2]);
    expect(() =>
      matchOption([...options, { label: "M1 · Slitter" }], "M1"),
    ).toThrow("Several");
  });
  it("keeps quarantine labels intact and resolves only an unambiguous draft field", () => {
    const field = { label: "Mixer and pickup" };
    const option = { label: "Keep in quarantine" };
    for (const command of [
      "Select Keep in quarantine for Mixer and pickup",
      "Select Keep in quarantine in Mixer and pickup",
      "Wähle In Quarantäne lassen für Mischer und Abholung",
    ]) {
      const result = editorRequest(command);
      if (result?.kind !== "set") throw Error(command);
      expect(matchByLabel([field], result.label)).toBe(field);
      expect(matchOption([option], result.value)).toBe(option);
    }
  });
  it("limits general button commands to model editors", () => {
    for (const area of [
      "Plant map",
      "People / Lab",
      "Equipment / M1",
      "Materials",
    ])
      expect(modelEditor(area)).toBe(true);
    for (const area of [
      "Plan / Equipment",
      "Simulate",
      "Project",
      "People management",
    ])
      expect(modelEditor(area)).toBe(false);
  });
});
