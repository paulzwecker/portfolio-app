// Fictional starting values for the game. Dimensions use mm, m, kg and g/m².
export const stages = ["Mischer", "Film Line", "Tape Line", "Slitter"];
export const shifts = ["Früh", "Spät", "Nacht"];
export const names = ["Atlas", "Boreal", "Comet"];
export const systems = ["H1", "H2"];
export const modes = ["Kampagne", "Sandbox", "Challenge"];
export const dayNames = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So", "Mo"];
export const week = 7 * 24 * 60;
export const slot = 480;
export const machine = (id: number) =>
  stages[Math.floor(id / 2)] + " " + (1 + (id % 2));
export const startOf = (m: number) => Math.floor(m / slot) % 3;
export const when = (m: number) =>
  dayNames[Math.floor((m + 360) / 1440)] +
  " " +
  String((Math.floor(m / 60) + 6) % 24).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
export const num = (n: number, d = 0) =>
  n.toLocaleString("de-DE", { maximumFractionDigits: d });
export const money = (n: number) => num(Math.round(n)) + " €";
export const duration = (m: number) =>
  m < 60
    ? Math.ceil(m) + " min"
    : Math.floor(m / 60) +
      " h " +
      (Math.ceil(m) % 60 ? (Math.ceil(m) % 60) + " min" : "");
export const base = {
  mixKg: [250, 350],
  hours: [7, 10],
  life: 100,
  thaw: 18,
  thawCounts: 1,
  transportMin: 60,
  transportMax: 90,
  freezer: 18,
  buffer: 10,
  refreeze: 2,
  coldWait: 0,
  opening: [
    [1, 1, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  filmLife: 75,
  tapeLife: 55,
  labStaff: 3,
  labTime: [180, 75, 60, 45],
  suspect: 2,
  defect: 3,
  rework: 150,
  maintenance: 1,
  repair: 75,
  failure: 2,
  clean: [30, 12, 16, 10],
  deep: [150, 95, 85, 50],
  external: [35, 24, 30, 18],
  discipline: 80,
  assistRate: 35,
  mixStaff: 4,
  filmStaff: 4,
  tapeStaff: 11,
  flex: [1, 1, 1],
  shiftRate: [100, 94, 87],
  breakTime: 30,
  resinPrice: 18,
  fibrePrice: 32,
  paperPrice: 0.35,
  hourCost: 38,
  reworkCost: 300,
  late: 1500,
  scrapCost: 240,
  products: [
    {
      resin: 0,
      metres: 500,
      plies: 2,
      web: 1000,
      edge: 10,
      slit: 6.35,
      fibre: 145,
      top: 40,
      bottom: 40,
      filmRate: 24,
      tapeRate: 9,
      slitRate: 34,
      crew: 3,
      mix: 3,
      film: 3,
      tape: 3,
      cut: 3,
      count: 30,
      due: 92,
      price: 22,
    },
    {
      resin: 1,
      metres: 500,
      plies: 2,
      web: 1200,
      edge: 12,
      slit: 12.7,
      fibre: 200,
      top: 50,
      bottom: 50,
      filmRate: 18,
      tapeRate: 7,
      slitRate: 26,
      crew: 4,
      mix: 3,
      film: 2,
      tape: 2,
      cut: 3,
      count: 30,
      due: 130,
      price: 26,
    },
    {
      resin: 0,
      metres: 600,
      plies: 2,
      web: 1000,
      edge: 10,
      slit: 6.35,
      fibre: 160,
      top: 45,
      bottom: 40,
      filmRate: 21,
      tapeRate: 8,
      slitRate: 30,
      crew: 4,
      mix: 3,
      film: 1,
      tape: 1,
      cut: 1,
      count: 36,
      due: 168,
      price: 24,
    },
  ],
};
export type Config = typeof base;
export type Product = Config["products"][number];
export const area = (p: Product) => (p.web * p.metres) / 1000;
export const kg = (p: Product, side: number) =>
  (area(p) * p.plies * (side ? p.bottom : p.top)) / 1000;
export const lanes = (p: Product) => Math.floor((p.web - p.edge) / p.slit);
export const qualifies = (p: Product, i: number) =>
  Boolean([p.mix, p.film, p.tape, p.cut][Math.floor(i / 2)] & (1 << (i % 2)));
export const totalUnits = (c: Config) =>
  c.products.reduce((n, p) => n + p.count * lanes(p), 0);

// One field definition drives the editor and validates saved scenarios.
type Field = {
  path: string;
  label: string;
  min: number;
  max: number;
  step: number;
  options?: string[];
};
const f = (
  path: string,
  label: string,
  min: number,
  max: number,
  step = 1,
  options?: string[],
): Field => ({ path, label, min, max, step, options });
const groups: { title: string; info: string; fields: Field[] }[] = [
  {
    title: "Harz & Kühlkette",
    info: "Je Charge eine Film Line. Eine Charge oder Rolle belegt einen Platz. Einfrieren pausiert die Outlife. Für Harz ist der erste Freezer-Durchlauf Pflicht.",
    fields: [
      f("mixKg.0", "Mischer 1 · kg", 100, 900),
      f("mixKg.1", "Mischer 2 · kg", 100, 900),
      f("hours.0", "H1 · h / Batch", 3, 24, 0.5),
      f("hours.1", "H2 · h / Batch", 3, 24, 0.5),
      f("life", "Outlife · h", 24, 300),
      f("thaw", "Auftauen · h", 1, 48, 0.5),
      f("thawCounts", "Auftauen zählt", 0, 1, 1, ["Nein", "Ja"]),
      f("coldWait", "Mindestkühlzeit · h", 0, 48, 0.5),
      f("refreeze", "Erneut einfrieren · max.", 0, 8),
      f("freezer", "Freezer · Plätze", 2, 120),
      f("buffer", "Kühlen ab Rückstau¹", 1, 40),
      f("transportMin", "Fahrt min. · min", 5, 240),
      f("transportMax", "Fahrt max. · min", 5, 240),
    ],
  },
  ...names.map((name, i) => {
    const a = (
      key: string,
      label: string,
      min: number,
      max: number,
      step = 1,
      options?: string[],
    ) => f("products." + i + "." + key, label, min, max, step, options);
    return {
      title: "Produkt " + name,
      info: "Ein Ober- und ein Unterfilm mit derselben Länge versorgen jeweils mehrere Mutterrollen. Der Randabzug gilt für beide Seiten zusammen.",
      fields: [
        a("resin", "Harzsystem", 0, 1, 1, systems),
        a("fibre", "Fasern · g/m²", 50, 450),
        a("top", "Oberfilm · g/m² Harz", 15, 120),
        a("bottom", "Unterfilm · g/m² Harz", 15, 120),
        a("web", "Bahnbreite · mm", 400, 1800),
        a("edge", "Rand gesamt · mm", 0, 60),
        a("metres", "Mutterrolle · m", 150, 1500),
        a("plies", "Mutterrollen je Filmpaar", 1, 5),
        a("slit", "Slit Tape · mm", 2, 80, 0.01),
        a("crew", "Team je Tape Line", 3, 4),
        a("filmRate", "Film · m/min", 2, 55, 0.5),
        a("tapeRate", "Tape · m/min", 1, 22, 0.5),
        a("slitRate", "Slitter · m/min", 2, 90, 0.5),
        ...["mix", "film", "tape", "cut"].map((k, j) =>
          a(k, stages[j] + " · Freigabe", 1, 3, 1, ["Nur 1", "Nur 2", "Beide"]),
        ),
        a("count", "Auftrag · Mutterrollen", 2, 100),
        a("due", "Termin · h ab Start", 24, 168),
        a("price", "Erlös · €/m² netto", 1, 150, 0.5),
      ],
    };
  }),
  {
    title: "Anfangsbestand",
    info: "Bestand aus der Vorschicht ist geprüft und bezahlt. Harz liegt im Freezer, Filmpaare und Mutterrollen sind einsatzbereit. Für einen Kaltstart alle Mengen auf null setzen.",
    fields: [
      ...names.flatMap((n, i) => [
        f("opening." + i + ".0", n + " · Harzlose", 0, 8),
        f("opening." + i + ".1", n + " · Filmpaare", 0, 20),
        f("opening." + i + ".2", n + " · Mutterrollen", 0, 20),
      ]),
      f("filmLife", "Film · Restzeit %", 1, 100),
      f("tapeLife", "Tape · Restzeit %", 1, 100),
    ],
  },
  {
    title: "Reinigung & SMED",
    info: "Vor jedem Folgeauftrag wird gereinigt. Bei anderem Harz gilt stattdessen die längere Dauer. Externe Vorbereitung kann im laufenden Betrieb erledigt werden.",
    fields: [
      f("assistRate", "Mehrleistung je Helfer · %", 0, 100),
      f("discipline", "Rüstdisziplin · %", 0, 100),
      ...stages.flatMap((n, i) => [
        f("clean." + i, n + " · kurz (min)", 1, 180),
        f("deep." + i, n + " · Harzwechsel (min)", 2, 360),
        f("external." + i, n + " · extern (min)", 0, 120),
      ]),
    ],
  },
  {
    title: "Schichten & Personal",
    info: "Stammbesetzung pro Schicht. Je zwei Fachkräfte pro Maschine, an der Tape Line je nach Produkt drei oder vier. Tape und Slitter teilen Personal.",
    fields: [
      f("mixStaff", "Mischer", 2, 10),
      f("filmStaff", "Film Lines", 2, 10),
      f("tapeStaff", "Tape & Slitter", 6, 22),
      ...["Mischen", "Film", "Tape / Slit"].map((n, i) =>
        f("flex." + i, "Springer · " + n, 0, 6),
      ),
      ...shifts.map((n, i) =>
        f("shiftRate." + i, n + " · Leistung %", 60, 120),
      ),
      f("breakTime", "Pause · min je Person", 0, 60),
    ],
  },
  {
    title: "Labor & Technik",
    info: "Verdacht sperrt sofort. Bis zur regulären Prüfung darf die nächste Stufe auf eigenes Risiko anlaufen. Versand erst nach Freigabe der gesamten Kette.",
    fields: [
      f("labStaff", "Laborplätze", 1, 8),
      ...stages.map((n, i) => f("labTime." + i, n + " · Test (min)", 5, 720)),
      f("suspect", "Verdacht · %", 0, 100),
      f("defect", "Beanstandung · %", 0, 100),
      f("rework", "Nacharbeit · min", 5, 720),
      f("maintenance", "Instandhalter", 1, 5),
      f("failure", "Störung · % je Laufstunde", 0, 50),
      f("repair", "Reparatur · min", 10, 480),
    ],
  },
  {
    title: "Kosten",
    info: "Fiktive variable Kosten und Schichtlöhne. Startbestand ist bereits bezahlt. Erträge entstehen nur für ausgelieferte Nutzfläche.",
    fields: [
      f("resinPrice", "Harz · €/kg", 1, 200, 0.5),
      f("fibrePrice", "Faser · €/kg", 1, 250, 0.5),
      f("paperPrice", "Papier · €/m²", 0, 8, 0.01),
      f("hourCost", "Fachkraft · €/h", 1, 130),
      f("reworkCost", "Nacharbeit · €", 0, 8000),
      f("scrapCost", "Entsorgung je Los · €", 0, 8000),
      f("late", "Verspätung je Auftrag · €", 0, 50000),
    ],
  },
];
export { groups };
export function read(c: Config, path: string): number {
  return path
    .split(".")
    .reduce<unknown>(
      (a, k) => (a as Record<string, unknown>)?.[k],
      c,
    ) as number;
}
export function write(c: Config, path: string, v: number) {
  const parts = path.split("."),
    key = parts.pop()!;
  const obj = parts.reduce<unknown>(
    (a, k) => (a as Record<string, unknown>)[k],
    c,
  ) as Record<string, number>;
  obj[key] = v;
}
export function validate(c: Config) {
  if (
    !c ||
    Object.entries(base).some(
      ([k, v]) =>
        Array.isArray(v) &&
        (!Array.isArray(c[k as keyof Config]) ||
          (c[k as keyof Config] as unknown[]).length !== v.length),
    )
  )
    return "Ungültige Parameter.";
  for (const g of groups)
    for (const x of g.fields) {
      const n = read(c, x.path);
      if (
        !Number.isFinite(n) ||
        n < x.min ||
        n > x.max ||
        Math.abs(n / x.step - Math.round(n / x.step)) > 1e-6
      )
        return (
          g.title +
          " · " +
          x.label +
          " muss zwischen " +
          x.min +
          " und " +
          x.max +
          " liegen."
        );
    }
  if (c.transportMin > c.transportMax)
    return "Die minimale Fahrtzeit ist länger als die maximale.";
  if (c.opening.reduce((n, row) => n + row[0], 0) > c.freezer)
    return "Für den Anfangsbestand fehlen Freezer-Plätze.";
  if (c.life * 60 <= (c.thawCounts ? 60 * c.thaw : 0) + 2 * c.transportMin)
    return "Das Harz läuft vor dem frühesten Einsatz ab.";
  if (c.deep.some((n, i) => n <= c.clean[i]))
    return "Harzwechsel müssen länger als kurze Reinigungen dauern.";
  for (const [i, p] of c.products.entries()) {
    if (c.opening[i][2] > p.count)
      return (
        names[i] +
        " · Mehr fertige Mutterrollen im Anfangsbestand als bestellt."
      );
    if (p.filmRate <= p.tapeRate)
      return (
        names[i] + " · Die Film Line muss schneller als die Tape Line sein."
      );
    if (
      c.mixKg.some(
        (n, j) => qualifies(p, j) && n < Math.max(kg(p, 0), kg(p, 1)),
      )
    )
      return (
        names[i] +
        " · Ein freigegebener Mischer liefert zu wenig Harz für eine ganze Filmrolle."
      );
  }
  return "";
}
