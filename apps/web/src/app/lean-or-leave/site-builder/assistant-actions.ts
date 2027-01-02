// Only literal user instructions in the current editor are matched. The
// provider cannot specify a selector, a callback or a button to press.
export type EditorRequest =
  | { kind: "click" | "open"; label: string }
  | {
      kind: "set";
      label: string;
      value: string;
      checkboxOnly?: boolean;
      selectOnly?: boolean;
    };

export const modelEditor = (context: string) =>
  /^(Plant map|Equipment|People|Materials)(?: \/ |$)/.test(context);

const aliases = new Map([
  ["werkskarte", "Plant map"],
  ["vergrößern", "Zoom in"],
  ["verkleinern", "Zoom out"],
  ["komponente hinzufügen", "Add component"],
  ["anlagen", "Equipment editor"],
  ["equipment", "Equipment editor"],
  ["personal", "People"],
  ["materialien", "Materials"],
  ["material hinzufügen", "Add material"],
  ["anlage hinzufügen", "Add equipment"],
  ["person hinzufügen", "Add person"],
  ["produktion", "Production"],
  ["frühschicht", "Early shift"],
  ["spätschicht", "Late shift"],
  ["nachtschicht", "Night shift"],
  ["schichtmodell und team", "Shift model and team"],
  ["anlage auswählen", "Select equipment"],
  ["personalbedarf", "Crew size"],
  ["transportfahrzeuge", "Transport vehicles"],
  ["laborgeräte", "Lab equipment"],
  ["pausen und ablösung", "Breaks and relief"],
  ["rezepte und stückliste", "Recipes & BOM"],
  ["ablauf", "Procedure"],
  ["stückliste", "Bill of materials"],
  ["abfüllung", "Filling"],
  ["prozessmodell", "Process model"],
  ["prozessabschnitt", "Process stage"],
  ["prozessumfang", "Process scope"],
  ["freigabeschritt", "Release step"],
  ["prozessstartwert", "Process seed"],
  ["produktionsauftrag", "Production order"],
  ["zufallsstartwert", "Random seed"],
  ["zusätzliche bereitstellungszeit", "Extra staging time"],
  ["gebindewechsel", "Container change"],
  ["einzelrollen verfolgen", "Track individual film rolls"],
  ["filmrollen einzeln verfolgen", "Track individual film rolls"],
  ["filmmeter pro tag", "Film metres per day"],
  ["filmlänge", "Top and bottom film"],
  ["ober- und unterfilm", "Top and bottom film"],
  ["rolle verpacken", "Wrap roll"],
  ["rolle kennzeichnen", "Label roll"],
  ["direkttransportfenster", "Direct transfer window"],
  ["filmkampagnen planen", "Plan film campaigns"],
  ["filmreihenfolge", "Film sequence"],
  ["abwechselnd", "Alternate"],
  ["feste sätze", "Fixed sets"],
  ["adaptive sätze", "Adaptive sets"],
  ["filme pro satz", "Films per set"],
  ["mindestvorsprung zur tapeline", "Minimum tape lead"],
  ["unterschiedliche harzchargen erlauben", "Allow different resin batches"],
  ["taperollenwechsel", "Tape roll change"],
  ["restfilm verwenden", "Use returned film"],
  ["restrollen verwenden", "Use returned film"],
  ["restrollen vor dem mischen prüfen", "Check before mixing"],
  ["vor dem mischen prüfen", "Check before mixing"],
  ["before mixing", "Check before mixing"],
  ["dynamische materialbedarfsplanung", "Reallocate released materials"],
  ["dynamic material planning", "Reallocate released materials"],
  ["dynamic material requirements planning", "Reallocate released materials"],
  ["restfilmstrategie", "Film reuse policy"],
  ["restrollen bevorzugen", "Prefer remnants"],
  ["zeit sparen", "Save time"],
  ["restrollenwechsel", "Remnant change"],
  ["mindestrestmenge", "Minimum remainder"],
  ["restmengeneinheit", "Remainder unit"],
  ["technischer stopp", "Technical stop"],
  ["anlagenstillstand", "Technical stop"],
  ["stoppdauer", "Stop duration"],
  ["stillstandsdauer", "Stop duration"],
  ["stoppbeginn woche", "Stop start · Week"],
  ["stoppbeginn tag", "Stop start · Day"],
  ["stoppbeginn uhrzeit", "Stop start · Time"],
  ["kein stillstand", "No outage"],
  ["palettenweise bereitstellung", "Use pallet supply"],
  ["frühere auslagerung", "Earlier withdrawal"],
  ["abholverzögerung", "Pickup delay"],
  ["verzögerung der abholung", "Pickup delay"],
  ["harzprüfung", "After resin inspection"],
  ["zusätzliche rückmeldezeit", "Extra feedback time"],
  ["qualitätssperre", "Simulate a quality hold"],
  ["prüfergebnis übernehmen", "Follow inspection result"],
  ["mischer und abholung", "Mixer and pickup"],
  ["transport und tiefkühllager", "Transport and freezer"],
  ["in quarantäne lassen", "Keep in quarantine"],
  ["nach klärung verwerfen", "Scrap after clearance"],
  ["klärungszeit mischer und abholung", "Mixer and pickup clearance"],
  [
    "klärungszeit transport und tiefkühllager",
    "Transport and freezer clearance",
  ],
  ["objekte", "Objects"],
  ["bausteine", "Blocks"],
  ["raum", "Room"],
  ["regal", "Rack"],
  ["gebäude", "Building"],
  ["giftig", "Toxic"],
  ["wassergefährdend", "Water hazardous"],
  ["labor", "Lab"],
  ["lager", "Warehouse"],
  ["schichtmodelle", "Shift models"],
  ["schichteinstellungen", "Shift settings"],
  ["rezeptbibliothek", "Recipe library"],
  ["neues rezept", "New recipe"],
  ["anlagendetails", "Equipment details"],
  ["wechselmatrix", "Changeover matrix"],
  ["maximale chargengröße", "Maximum batch size"],
  ["besatzungsstärke", "Crew size"],
  ["materialname", "Material name"],
  ["lieferantenbindung", "Supplier lead time (h)"],
  ["lieferantenvorlauf", "Supplier lead time (h)"],
  ["prüffenster", "Purchase review window (h)"],
  ["menge pro gebinde", "Quantity per container"],
  ["lagerbedingungen", "Storage conditions"],
  ["tore", "Gates"],
  ["tor hinzufügen", "Add gate"],
  ["breite", "Width"],
  ["tiefe", "Depth"],
  ["höhe", "Height"],
]);

const normalizeLabel = (label: string) =>
  label.trim().replace(/\s+/gu, " ").normalize("NFC").toLowerCase();

function unquote(s: string) {
  return s.trim().replace(/^[„“"«](.+)[”"“»]$/u, "$1");
}

export function editorRequest(input: string): EditorRequest | undefined {
  if (input.length > 650 || /[\n\r]/.test(input)) return;
  const text = input
    .trim()
    .replace(
      /^(?:(?:could|can|would) you |(?:kannst|könntest) du )?(?:please |bitte )?/i,
      "",
    )
    .replace(/[.!?]$/, "")
    .trim();
  const action = text.match(
    /^(open|expand|click|press|tap|öffne|oeffne|klick(?:e)?|drück(?:e)?|tipp(?:e)?) (?:(?:on|auf) )?(?:(?:the|die|den|das) )?(?:(?:button|tab|schaltfläche) )?(.+)$/i,
  );
  if (action)
    return {
      kind: /^(open|expand|öffne|oeffne)$/i.test(action[1]) ? "open" : "click",
      label: unquote(action[2]),
    };
  const check = text.match(
    /^(check|uncheck|aktiviere|deaktiviere) (?:(?:the|die|den|das) )?(.+)$/i,
  );
  if (check)
    return {
      kind: "set",
      checkboxOnly: true,
      label: unquote(check[2]),
      value: /^(check|aktiviere)$/i.test(check[1]) ? "yes" : "no",
    };
  // “Keep in quarantine” and “In Quarantäne lassen” are complete options.
  // Prefer an explicit “for” or “für” to an “in” inside the option.
  const pick =
    text.match(
      /^(?:select|choose|wähle) (.+?) (?:for|bei|für) (?:(?:the|dem|der|das) )?(?:(?:field|feld) )?(.+)$/i,
    ) ??
    text.match(
      /^(?:select|choose|wähle) (.+) (?:in|im) (?:(?:the|dem|der|das) )?(?:(?:field|feld) )?(.+)$/i,
    );
  if (pick)
    return {
      kind: "set",
      label: unquote(pick[2]),
      value: unquote(pick[1]),
      selectOnly: true,
    };
  const field = text.match(
    /^(?:set|change|setze|ändere) (?:(?:the|die|den|das) )?(?:(?:field|feld) )?(.+?) (?:to|auf) (.+)$/i,
  );
  if (field)
    return { kind: "set", label: unquote(field[1]), value: unquote(field[2]) };
}

// Units are local to the selected control. Strip a matching unit only
// after a number, leaving any mismatch to the ordinary input validator.
export function stripFieldUnit(raw: string, unit?: string) {
  const text = raw.trim();
  if (!unit) return text;
  const amount = text.match(/^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)/)?.[0];
  return amount &&
    text.slice(amount.length).trim().toLowerCase() === unit.toLowerCase()
    ? amount
    : text;
}

export function matchByLabel<T extends { label: string }>(
  visible: T[],
  label: string,
) {
  const name = normalizeLabel(label);
  const hits = visible.filter((f) => normalizeLabel(f.label) === name);
  if (!hits.length && aliases.has(name)) {
    const alias = normalizeLabel(aliases.get(name)!);
    hits.push(...visible.filter((f) => normalizeLabel(f.label) === alias));
  }
  if (hits.length > 1)
    throw Error(
      "Several controls have this label. Select the specific field or narrow down the visible rows first.",
    );
  return hits[0];
}

// Prefer the literal option. A user can abbreviate “M1 · Mixer” to “M1”
// only if this identifies a single enabled choice. Never accept option IDs.
export function matchOption<T extends { label: string }>(
  options: T[],
  label: string,
) {
  const full = matchByLabel(options, label);
  if (full) return full;
  return matchByLabel(
    options.map((o) => ({ label: o.label.split(" · ")[0], option: o })),
    label,
  )?.option;
}

export function visibleControl(node: HTMLElement) {
  return (
    node.closest(".sb-workspace") &&
    !node.closest(
      "[inert], [hidden], [role=dialog]:not(dialog), [aria-hidden=true], [aria-disabled=true], .twin-form, .sb-proposed, .fta, [name=shareTare], .fta-dialog-control, .fta-dialog-trigger, [role=search]",
    ) &&
    !node.matches(":disabled, [readonly], [aria-invalid=true]") &&
    (node.checkVisibility?.({
      visibilityProperty: true,
      opacityProperty: true,
    }) ??
      true) &&
    !!node.getClientRects().length &&
    getComputedStyle(node).visibility === "visible"
  );
}

// Allow editor navigation, disclosure and ordinary draft/selection controls.
// Native submissions, approval buttons and removal paths still require the
// normal manual step or a typed proposal with its own impact review.
export function inspectAction(node: HTMLElement) {
  if (!node.matches("button, summary") || !visibleControl(node)) return;
  if (node instanceof HTMLButtonElement && node.form && node.type !== "button")
    return;
  const summary = node.tagName === "SUMMARY";
  const text = Array.from(node.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join(" ")
    .trim();
  const label = (
    node.getAttribute("aria-label") ||
    text ||
    node.querySelector(":scope > span")?.firstChild?.textContent ||
    node.title ||
    node.innerText
  )
    .trim()
    .replace(/\s+/g, " ");
  if (
    !label ||
    label.length > 160 ||
    /\b(?:delete|remove|discard|reset|clear(?! selection)|undo|redo|close(?! rack| properties| blocks)|accept|confirm|finish|approve|save|apply|send|run|replace|import|export|upload|download|publish|share|submit|cancel|sign|purchase|payment|authorize|overwrite|consent|unassign|disconnect|decline|revoke|assigned)\b/i.test(
      label + " " + node.title,
    ) ||
    node.matches('[class*="danger"], [class*="delete"], [class*="remove"]') ||
    node.querySelector(
      ".lucide-trash-2,.lucide-trash,.lucide-eraser,.lucide-trash2,.lucide-upload,.lucide-download",
    )
  )
    return;
  if (
    !summary &&
    !node.matches(
      '[role="tab"], [aria-expanded], [aria-pressed], .ft-dist-trigger',
    ) &&
    !node.closest(
      ".sb-parts,.sb-model-tools,.sbt-nav,.sbma-list,.srk-picker,.sbr-methods",
    ) &&
    !/^(?:add|edit|open|new|show|view|hide|expand|collapse|choose|sort|filter|browse|go to|switch to|select|back to|next|previous|zoom|place|distribution|about|used by|storage fit|make default|resume draft|fit plant|recipe library|shift models|breaks and relief|duplicate|blocks|objects|groups|pan|measure|snap|points|entire plant|map key|close properties|close rack view|close blocks)\b/i.test(
      label,
    ) &&
    !/ · Edit$/i.test(label)
  )
    return;
  const open = summary
    ? (node.parentElement as HTMLDetailsElement).open
    : node.hasAttribute("aria-expanded")
      ? node.getAttribute("aria-expanded") === "true"
      : undefined;
  const state = [
    open,
    node.getAttribute("aria-pressed"),
    node.getAttribute("aria-selected"),
    node.title,
  ];
  return {
    node,
    label,
    open,
    fingerprint: JSON.stringify([label, "Action", ...state]),
  };
}
