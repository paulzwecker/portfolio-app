// Fictional starting values for the game. Dimensions use mm, m, kg and g/m².
export const stages = ["Mixer", "Film Line", "Tape Line", "Slitter"];
export const shifts = ["Early", "Late", "Night"];
export const names = ["Atlas", "Boreal", "Comet"];
export const systems = ["H1", "H2"];
export const modes = ["Campaign", "Sandbox", "Challenge"];
export const dayNames = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
  "Mon",
];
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
  n.toLocaleString("en-GB", { maximumFractionDigits: d });
export const money = (n: number) =>
  n.toLocaleString("en-GB", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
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
    title: "Resin & cold chain",
    info: "Each resin batch supplies one film line. A batch or roll takes up one slot. Freezing pauses the outlife clock. Resin must go through the freezer at least once.",
    fields: [
      f("mixKg.0", "Mixer 1 · kg", 100, 900),
      f("mixKg.1", "Mixer 2 · kg", 100, 900),
      f("hours.0", "H1 · h / batch", 3, 24, 0.5),
      f("hours.1", "H2 · h / batch", 3, 24, 0.5),
      f("life", "Outlife · h", 24, 300),
      f("thaw", "Thaw time · h", 1, 48, 0.5),
      f("thawCounts", "Thawing uses outlife", 0, 1, 1, ["No", "Yes"]),
      f("coldWait", "Min. freezer time · h", 0, 48, 0.5),
      f("refreeze", "Max. refreezes", 0, 8),
      f("freezer", "Freezer · slots", 2, 120),
      f("buffer", "Freeze at backlog¹", 1, 40),
      f("transportMin", "Shortest trip · min", 5, 240),
      f("transportMax", "Longest trip · min", 5, 240),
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
      title: "Product " + name,
      info: "A pair of top and bottom films of equal length supplies several master rolls. Edge trim includes both sides.",
      fields: [
        a("resin", "Resin system", 0, 1, 1, systems),
        a("fibre", "Fibre · g/m²", 50, 450),
        a("top", "Top film · g/m² resin", 15, 120),
        a("bottom", "Bottom film · g/m² resin", 15, 120),
        a("web", "Web width · mm", 400, 1800),
        a("edge", "Total edge trim · mm", 0, 60),
        a("metres", "Master roll · m", 150, 1500),
        a("plies", "Master rolls per film pair", 1, 5),
        a("slit", "Slit tape · mm", 2, 80, 0.01),
        a("crew", "Crew per tape line", 3, 4),
        a("filmRate", "Film · m/min", 2, 55, 0.5),
        a("tapeRate", "Tape · m/min", 1, 22, 0.5),
        a("slitRate", "Slitter · m/min", 2, 90, 0.5),
        ...["mix", "film", "tape", "cut"].map((k, j) =>
          a(k, stages[j] + " · Eligible lines", 1, 3, 1, [
            "1 only",
            "2 only",
            "Both",
          ]),
        ),
        a("count", "Order · master rolls", 2, 100),
        a("due", "Due · h from start", 24, 168),
        a("price", "Revenue · €/m² net", 1, 150, 0.5),
      ],
    };
  }),
  {
    title: "Opening stock",
    info: "Stock from the previous shift has passed inspection and is paid for. Resin is in the freezer. Film pairs and master rolls are ready to use. Set all quantities to zero for a cold start.",
    fields: [
      ...names.flatMap((n, i) => [
        f("opening." + i + ".0", n + " · resin batches", 0, 8),
        f("opening." + i + ".1", n + " · film pairs", 0, 20),
        f("opening." + i + ".2", n + " · master rolls", 0, 20),
      ]),
      f("filmLife", "Film · outlife left %", 1, 100),
      f("tapeLife", "Tape · outlife left %", 1, 100),
    ],
  },
  {
    title: "Cleaning & SMED",
    info: "Clean between jobs. Switching resins takes longer. You can do external setup while the machine runs.",
    fields: [
      f("assistRate", "Output gain per helper · %", 0, 100),
      f("discipline", "Setup discipline · %", 0, 100),
      ...stages.flatMap((n, i) => [
        f("clean." + i, n + " · quick clean (min)", 1, 180),
        f("deep." + i, n + " · resin change (min)", 2, 360),
        f("external." + i, n + " · external setup (min)", 0, 120),
      ]),
    ],
  },
  {
    title: "Shifts & staffing",
    info: "Set the crew for each shift. Each machine needs two operators. Tape lines need three or four depending on the product and share staff with slitters.",
    fields: [
      f("mixStaff", "Mixer", 2, 10),
      f("filmStaff", "Film Lines", 2, 10),
      f("tapeStaff", "Tape & Slitter", 6, 22),
      ...["Mixing", "Film", "Tape / Slit"].map((n, i) =>
        f("flex." + i, "Relief · " + n, 0, 6),
      ),
      ...shifts.map((n, i) => f("shiftRate." + i, n + " · output %", 60, 120)),
      f("breakTime", "Break · min per person", 0, 60),
    ],
  },
  {
    title: "Lab & maintenance",
    info: "Suspect lots go on hold immediately. You can proceed at your own risk while routine tests are pending. Every stage must pass before shipping.",
    fields: [
      f("labStaff", "Lab stations", 1, 8),
      ...stages.map((n, i) => f("labTime." + i, n + " · test (min)", 5, 720)),
      f("suspect", "Suspect lots · %", 0, 100),
      f("defect", "Defects · %", 0, 100),
      f("rework", "Rework · min", 5, 720),
      f("maintenance", "Technicians", 1, 5),
      f("failure", "Breakdown · % per run hour", 0, 50),
      f("repair", "Repair · min", 10, 480),
    ],
  },
  {
    title: "Costs",
    info: "These costs and wages are fictional. Opening stock is already paid for. Only the usable area shipped earns revenue.",
    fields: [
      f("resinPrice", "Resin · €/kg", 1, 200, 0.5),
      f("fibrePrice", "Fibre · €/kg", 1, 250, 0.5),
      f("paperPrice", "Paper · €/m²", 0, 8, 0.01),
      f("hourCost", "Operator · €/h", 1, 130),
      f("reworkCost", "Rework · €", 0, 8000),
      f("scrapCost", "Disposal per lot · €", 0, 8000),
      f("late", "Late fee per order · €", 0, 50000),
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
    return "Invalid settings.";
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
          " must be between " +
          x.min +
          " and " +
          x.max +
          "."
        );
    }
  if (c.transportMin > c.transportMax)
    return "The shortest trip cannot take longer than the longest trip.";
  if (c.opening.reduce((n, row) => n + row[0], 0) > c.freezer)
    return "The freezer is too small for the opening stock.";
  if (c.life * 60 <= (c.thawCounts ? 60 * c.thaw : 0) + 2 * c.transportMin)
    return "The resin expires before you can use it.";
  if (c.deep.some((n, i) => n <= c.clean[i]))
    return "Changing resins must take longer than a quick clean.";
  for (const [i, p] of c.products.entries()) {
    if (c.opening[i][2] > p.count)
      return (
        names[i] + " · Opening stock contains more master rolls than ordered."
      );
    if (p.filmRate <= p.tapeRate)
      return names[i] + " · The film line must run faster than the tape line.";
    if (
      c.mixKg.some(
        (n, j) => qualifies(p, j) && n < Math.max(kg(p, 0), kg(p, 1)),
      )
    )
      return (
        names[i] +
        " · One of the selected mixers supplies too little resin for a full roll of film."
      );
  }
  return "";
}
