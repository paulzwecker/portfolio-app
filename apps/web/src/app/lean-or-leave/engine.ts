import {
  validate,
  base,
  area,
  kg,
  lanes,
  qualifies,
  slot,
  startOf,
  week,
  type Config,
} from "./parameters";
import { calls } from "./story";

export type Place =
  | "cold"
  | "freezing"
  | "thaw"
  | "transport"
  | "ready"
  | "used"
  | "scrap"
  | "shipped";
export type Lot = {
  id: number;
  product: number;
  stage: number;
  side: number;
  line: number;
  parents: number[];
  sources: number[];
  qty: number;
  place: Place;
  until: number;
  busy: boolean;
  hold: boolean;
  cycles: number;
  life: number;
  created: number;
  test: number;
  qa: "open" | "blocked" | "rework" | "ok";
  shipped: number;
};
export type Job = {
  product: number;
  side: number;
  input: number[];
  work: number;
  total: number;
  clean: number;
  required: number;
  deep: boolean;
  started: number;
};
type Machine = {
  id: number;
  last: number;
  job: Job | null;
  pin: number;
  paused: boolean;
  assist: boolean;
  fault: number;
  stop: number;
  status: string;
  staff: number;
  running: number;
  cleaning: number;
  down: number;
  short: number;
  ideal: number;
  done: number;
  nextFault: number;
};
export type Control =
  | "pin"
  | "pause"
  | "priority"
  | "assist"
  | "stock"
  | "storage"
  | "quality"
  | "maintenance"
  | "crew"
  | "answer"
  | "lab";
export type Action = { time: number; type: Control; id: number; value: number };
export type State = {
  cfg: Config;
  mode: number;
  time: number;
  seeds: Record<number, number>;
  lots: Lot[];
  live: number[];
  lab: number[];
  machines: Machine[];
  priority: number[];
  auto: number;
  strict: boolean;
  firstRepair: number;
  boost: number;
  bonusSlots: number;
  extraLab: number;
  discipline: number;
  trained: boolean;
  deferred: boolean;
  reworked: number;
  expired: number;
  lost: number;
  spending: number;
  sales: number;
  mood: number;
  decisions: number[];
  history: Action[];
  peak: number;
  shipping: number[];
  log: { time: number; text: string }[];
  chart: number[][];
};
export const pool = (id: number) => Math.min(2, Math.floor(id / 2));
export const lotName = (l: Lot) =>
  ["H", "F", "T", "S"][l.stage] + String(l.id + 1).padStart(3, "0");
export const available = (l: Lot) =>
  l.place !== "used" && l.place !== "shipped" && l.place !== "scrap";
export const cold = (l: Lot) => l.place === "cold" || l.place === "freezing";
export const current = (s: State) =>
  s.live.map((i) => s.lots[i]).filter(available);
export const capacity = (s: State) => s.cfg.freezer + s.bonusSlots;
export const openCall = (s: State) =>
  s.mode !== 1 && calls[s.decisions.length]?.time === s.time;
export const reserve = (s: State) =>
  s.machines.slice(0, 2).filter((m) => m.job).length;
export const yieldCount = (s: State, i: number) =>
  s.shipping[i] * lanes(s.cfg.products[i]);
export const cost = (s: State) =>
  s.spending +
  s.cfg.products.reduce(
    (n, p, i) =>
      n +
      (s.time >= p.due * 60 && deliveredAt(s, i) > p.due * 60 ? s.cfg.late : 0),
    0,
  );
export const deliveredAt = (s: State, i: number) =>
  s.shipping[i] < s.cfg.products[i].count
    ? Infinity
    : s.lots.reduce(
        (t, l) => (l.product === i ? Math.max(t, l.shipped) : t),
        0,
      );
export const onTime = (s: State) =>
  s.cfg.products.filter((p, i) => deliveredAt(s, i) <= p.due * 60).length;
export const success = (s: State) =>
  s.time === week && onTime(s) === 3 && s.sales >= cost(s) && s.mood >= 40;
export const score = (s: State) =>
  Math.round(
    (s.sales - cost(s)) / 100 + onTime(s) * 1000 + s.mood * 10 - s.peak * 10,
  );
function log(s: State, text: string) {
  s.log.unshift({ time: s.time, text });
  if (s.log.length > 90) s.log.pop();
}
// A missed changeover must not redraw the next breakdown or lab result.
// Streams 0–7 cover faults, 8–15 setup, the rest are per product and process.
function random(s: State, channel: number) {
  const prior = s.seeds[channel] ?? 704021 + channel * 7919;
  const next = (Math.imul(prior, 1664525) + 1013904223) >>> 0;
  s.seeds[channel] = next;
  return next / 4294967296;
}
const sample = (
  s: State,
  l: Pick<Lot, "stage" | "product">,
  channel: 0 | 1 | 2,
) => random(s, 16 + channel * 12 + l.stage * 3 + l.product);
function move(s: State, l: Lot, freeze: boolean) {
  l.place = freeze ? "freezing" : "transport";
  l.until =
    s.time +
    s.cfg.transportMin +
    Math.floor(sample(s, l, 0) * (s.cfg.transportMax - s.cfg.transportMin + 1));
}
function addLot(
  s: State,
  stage: number,
  product: number,
  side: number,
  qty: number,
  parents: number[],
  stock = false,
) {
  const sources = Array.from(
    new Set(parents.flatMap((n) => [n, ...s.lots[n].sources])),
  );
  const l: Lot = {
    id: s.lots.length,
    stage,
    product,
    side,
    qty,
    line: -1,
    parents,
    sources,
    busy: false,
    hold: false,
    cycles: 0,
    created: s.time,
    shipped: 0,
    life: parents.length
      ? Math.min(...parents.map((n) => s.lots[n].life))
      : s.cfg.life * 60,
    place: "ready",
    until: 0,
    test: s.cfg.labTime[stage],
    qa: stock
      ? "ok"
      : sample(s, { stage, product }, 1) * 100 < s.cfg.suspect
        ? "blocked"
        : "open",
  };
  s.lots.push(l);
  s.live.push(l.id);
  if (!stock) {
    s.lab.push(l.id);
    const wip = current(s);
    const backlogged =
      wip.filter((x) => x.stage === stage && x.product === product && !cold(x))
        .length > s.cfg.buffer;
    const freeze =
      stage === 0 ||
      (stage < 3 &&
        s.auto !== 1 &&
        backlogged &&
        wip.filter(cold).length + reserve(s) < capacity(s));
    move(s, l, freeze);
  }
  return l;
}
export function start(cfg: Config = base, mode = 0): State {
  const s: State = {
    cfg: structuredClone(cfg),
    mode,
    time: 0,
    seeds: {},
    live: [],
    lots: [],
    lab: [],
    priority: [0, 1, 2].sort(
      (a, b) => cfg.products[a].due - cfg.products[b].due,
    ),
    machines: Array.from({ length: 8 }, (_, id) => ({
      id,
      last: -1,
      job: null,
      pin: -1,
      paused: false,
      assist: true,
      fault: 0,
      stop: 0,
      status: "Bereit",
      staff: 0,
      running: 0,
      cleaning: 0,
      down: 0,
      short: 0,
      ideal: 0,
      done: 0,
      nextFault: 60,
    })),
    auto: 0,
    strict: false,
    firstRepair: -1,
    boost: -1,
    bonusSlots: 0,
    extraLab: 0,
    discipline: cfg.discipline,
    trained: false,
    deferred: false,
    reworked: 0,
    expired: 0,
    lost: 0,
    spending: 0,
    sales: 0,
    mood: 75,
    history: [],
    decisions: [],
    peak: 0,
    shipping: [0, 0, 0],
    log: [],
    chart: Array.from({ length: 8 }, () => []),
  };
  // Paid, qualified opening WIP from the preceding week. No phantom output is credited.
  for (const [i, p] of cfg.products.entries()) {
    const [resin, pairs, tape] = cfg.opening[i];
    for (let n = 0; n < resin; n++) {
      const first = (i + n) % 2;
      const mixer = qualifies(p, first) ? first : 1 - first;
      addLot(s, 0, i, 0, cfg.mixKg[mixer], [], true).place = "cold";
    }
    for (let n = 0; n < pairs; n++)
      for (const side of [0, 1]) {
        const film = addLot(s, 1, i, side, p.metres * p.plies, [], true);
        film.life = Math.round((cfg.life * 60 * cfg.filmLife) / 100);
      }
    for (let n = 0; n < tape; n++)
      addLot(s, 2, i, 0, p.metres, [], true).life = Math.round(
        (cfg.life * 60 * cfg.tapeLife) / 100,
      );
  }
  s.peak = s.live.length;
  const counts = [0, 1, 2].map(
    (k) => s.lots.filter((l) => l.stage === k).length,
  );
  log(
    s,
    "Schichtübergabe · Harzlose im Freezer " +
      counts[0] +
      " · Filme " +
      counts[1] +
      " · Mutterrollen " +
      counts[2],
  );
  return s;
}
export function held(s: State, l: Lot, strict = false) {
  return [l.id, ...l.sources].some((n) => {
    const q = s.lots[n].qa;
    return q !== "ok" && (q !== "open" || strict);
  });
}
function inspect(s: State) {
  const places = s.cfg.labStaff + s.extraLab;
  for (const id of s.lab.slice(0, places)) {
    const l = s.lots[id];
    if (--l.test > 0) continue;
    if (
      l.qa !== "rework" &&
      sample(s, l, 2) * 100 < Math.max(0, s.cfg.defect - (s.trained ? 2 : 0))
    ) {
      l.qa = "rework";
      l.test = s.cfg.rework;
      s.reworked++;
      s.spending += s.cfg.reworkCost;
      const descendants = current(s).filter((a) =>
        a.sources.includes(id),
      ).length;
      log(
        s,
        lotName(l) +
          " beanstandet · Nacharbeit, " +
          descendants +
          " Folgeposten gesperrt.",
      );
    } else {
      if (l.qa === "rework")
        log(s, lotName(l) + " nach Nacharbeit freigegeben.");
      l.qa = "ok";
      s.lab.splice(s.lab.indexOf(id), 1);
    }
  }
}
function thaw(s: State, l: Lot) {
  l.place = "thaw";
  l.until = s.time + 60 * s.cfg.thaw;
  l.hold = false;
}
function autoThaw(s: State) {
  if (s.auto === 2) return;
  const stock = current(s);
  for (const l of stock) {
    if (
      l.place !== "cold" ||
      l.until > s.time ||
      l.hold ||
      held(s, l, s.strict)
    )
      continue;
    const same = stock.filter(
      (a) =>
        a.product === l.product &&
        a.stage === l.stage &&
        a.side === l.side &&
        !cold(a),
    );
    // Order one replenishment while the previous batch is being consumed.
    const p = s.cfg.products[l.product];
    const lead = s.cfg.thaw * 60 + s.cfg.transportMax;
    const coverage =
      l.stage === 0
        ? 2
        : l.stage === 1
          ? Math.ceil(
              lead / (p.plies * (p.metres / p.tapeRate + s.cfg.clean[2])),
            )
          : Math.ceil(lead / (p.metres / p.slitRate + s.cfg.clean[3]));
    if (same.length < coverage) thaw(s, l);
  }
}
function logistics(s: State) {
  for (const id of s.live) {
    const l = s.lots[id];
    if (!available(l)) continue;
    if (l.place !== "cold" && (l.place !== "thaw" || s.cfg.thawCounts))
      l.life--;
    if (l.life <= 0) {
      l.place = "scrap";
      s.expired++;
      s.spending += s.cfg.scrapCost;
      log(s, lotName(l) + " · Outlife abgelaufen.");
      continue;
    }
    if (l.until === s.time) {
      if (l.place === "freezing") {
        l.place = "cold";
        l.until = s.time + s.cfg.coldWait * 60;
      } else if (l.place === "thaw") move(s, l, false);
      else if (l.place === "transport") l.place = "ready";
    }
    if (l.stage === 3 && l.place === "ready" && !held(s, l, true)) {
      l.place = "shipped";
      l.shipped = s.time;
      const p = s.cfg.products[l.product];
      s.shipping[l.product]++;
      s.sales += ((l.qty * p.slit) / 1000) * p.metres * p.price;
    }
  }
  s.live = s.live.filter((id) => available(s.lots[id]));
  s.peak = Math.max(s.peak, s.live.length);
}
function allocate(s: State, m: Machine, stock: Lot[]) {
  const i = m.id,
    k = Math.floor(i / 2);
  if (k === 0 && stock.filter(cold).length + reserve(s) >= capacity(s)) {
    m.status = "Freezer voll";
    return;
  }
  for (const product of s.priority) {
    const p = s.cfg.products[product];
    if (!qualifies(p, i) || (m.pin !== -1 && m.pin !== product)) continue;
    const items = stock.filter((l) => l.product === product);
    const jobs = s.machines.filter((a) => a.job?.product === product);
    const left =
      p.count - s.shipping[product] - items.filter((a) => a.stage >= 2).length;
    if (k < 3 && left <= 0) continue;
    const input: Lot[] = [];
    let side = 0;
    let total = 0;
    const ready = (l: Lot) =>
      l.place === "ready" && !l.busy && !held(s, l, s.strict);
    if (k === 3) {
      const tape = items.find((l) => l.stage === 2 && ready(l));
      if (!tape) continue;
      input.push(tape);
      total = p.metres / p.slitRate;
    } else if (k === 2) {
      if (left <= jobs.filter((a) => a.id === 4 || a.id === 5).length) continue;
      for (const face of [0, 1]) {
        const film = items.find(
          (l) =>
            l.stage === 1 && l.side === face && l.qty >= p.metres && ready(l),
        );
        if (film) input.push(film);
      }
      if (input.length < 2) continue;
      total = p.metres / p.tapeRate;
    } else {
      const shortage = [0, 1].map((face) => {
        const rolls = items
          .filter((l) => l.stage === 1 && l.side === face)
          .reduce((sum, l) => sum + l.qty / p.metres, 0);
        const coating = jobs.filter(
          (a) => (a.id === 2 || a.id === 3) && a.job?.side === face,
        ).length;
        return Math.max(0, Math.ceil((left - rolls) / p.plies) - coating);
      });
      if (!shortage.some(Boolean)) continue;
      const resin = items.filter((l) => l.stage === 0);
      if (k === 0) {
        const waiting = jobs.filter((a) => a.id < 2);
        const required = shortage.reduce((n, r, j) => n + kg(p, j) * r, 0);
        const supply =
          resin.reduce((sum, l) => sum + l.qty, 0) +
          waiting.reduce((sum, a) => sum + s.cfg.mixKg[a.id], 0);
        const usable = resin.some((l) =>
          shortage.some((r, j) => r && l.qty >= kg(p, j)),
        );
        if (
          resin.length + waiting.length >= 4 ||
          ((usable || waiting.length) && supply >= required)
        )
          continue;
        total = s.cfg.hours[p.resin] * 60;
      } else {
        // Bind a batch to its first coater. It may feed multiple rolls, never the other coater.
        const options = shortage[1] > shortage[0] ? [1, 0] : [0, 1];
        for (const face of options) {
          if (!shortage[face]) continue;
          const r = resin.find(
            (l) =>
              ready(l) &&
              (l.line === -1 || l.line === i) &&
              l.qty >= kg(p, face),
          );
          if (r) {
            r.line = i;
            input.push(r);
            side = face;
            break;
          }
        }
        if (!input.length) continue;
        total = (p.metres * p.plies) / p.filmRate;
      }
    }
    input.forEach((l) => {
      l.busy = true;
    });
    const deep = m.last >= 0 && s.cfg.products[m.last].resin !== p.resin;
    const setup =
      m.last < 0
        ? 0
        : (deep ? s.cfg.deep : s.cfg.clean)[k] +
          (random(s, 8 + m.id) * 100 < s.discipline ? 0 : s.cfg.external[k]);
    m.job = {
      product,
      side,
      input: input.map((l) => l.id),
      total,
      work: 0,
      clean: setup,
      required: setup,
      deep,
      started: s.time,
    };
    return;
  }
  m.status = ["Bedarf gedeckt", "Harz fehlt", "Filmpaar fehlt", "Rolle fehlt"][
    k
  ];
}

function finish(s: State, m: Machine, j: Job) {
  const p = s.cfg.products[j.product],
    k = Math.floor(m.id / 2);
  const parents = j.input.map((i) => s.lots[i]);
  m.last = j.product;
  m.done++;
  m.job = null;
  m.ideal += j.total;
  let quantity = 0;
  if (k === 0) {
    quantity = s.cfg.mixKg[m.id];
    s.spending += quantity * s.cfg.resinPrice;
  } else if (k === 1) {
    const r = parents[0];
    quantity = p.metres * p.plies;
    r.qty = Math.round((r.qty - kg(p, j.side)) * 1e6) / 1e6;
    if (r.qty < Math.min(kg(p, 0), kg(p, 1))) {
      s.lost += r.qty;
      r.qty = 0;
    }
    s.spending += area(p) * p.plies * s.cfg.paperPrice;
  } else if (k === 2) {
    quantity = p.metres;
    parents.forEach((l) => (l.qty -= p.metres));
    s.spending += ((area(p) * p.fibre) / 1000) * s.cfg.fibrePrice;
  } else {
    parents[0].qty = 0;
    quantity = lanes(p);
  }
  for (const l of parents) {
    l.busy = false;
    if (l.qty <= 0) l.place = "used";
  }
  addLot(s, k, j.product, j.side, quantity, j.input);
}
export function staffing(s: State) {
  const c = s.cfg;
  const head = [c.mixStaff, c.filmStaff, c.tapeStaff];
  return head.map((n, k) => {
    // Stagger the breaks inside each qualification pool.
    const breaks = Array.from(
      { length: n },
      (_, i) => (s.time % slot) - (120 + Math.floor((i * 240) / n)),
    ).filter((m) => m >= 0 && m < c.breakTime).length;
    const flex = c.flex[k] + (s.boost === k ? 1 : 0);
    return { head: n, breaks, flex, free: n + flex - breaks };
  });
}
function production(s: State) {
  const personnel = staffing(s);
  const repairers = s.machines
    .filter((m) => m.fault > 0)
    .sort(
      (a, b) => Number(b.id === s.firstRepair) - Number(a.id === s.firstRepair),
    )
    .slice(0, s.cfg.maintenance);
  const candidates: Machine[] = [];
  for (const m of s.machines) {
    m.staff = 0;
    if (m.job?.input.some((n) => s.lots[n].place === "scrap")) {
      for (const id of m.job.input) s.lots[id].busy = false;
      m.job = null;
    }
    if (m.fault || m.stop) {
      m.down++;
      m.status = m.stop
        ? "Stopp"
        : repairers.includes(m)
          ? "Reparatur"
          : "Warteschlange";
      if (m.stop) m.stop--;
      else if (repairers.includes(m)) m.fault--;
      continue;
    }
    if (m.paused) {
      m.status = "Pausiert";
      continue;
    }
    if (!m.job) {
      if (m.status === "Bereit") m.status = "Wartet";
      continue;
    }
    if (m.job.input.some((n) => held(s, s.lots[n], s.strict))) {
      m.status = "Laborsperre";
      continue;
    }
    const group = personnel[pool(m.id)];
    const need =
      m.id === 4 || m.id === 5 ? s.cfg.products[m.job.product].crew : 2;
    if (group.free < need) {
      m.short++;
      m.status = "Personal fehlt";
      continue;
    }
    group.free -= need;
    m.staff = need;
    candidates.push(m);
  }
  // Assign additional qualified staff only after covering the regular minimums.
  for (const m of candidates) {
    const j = m.job!,
      group = personnel[pool(m.id)];
    if (j.clean > 0) {
      const help = m.assist ? Math.min(2, group.free) : 0;
      group.free -= help;
      m.staff += help;
      j.clean = Math.max(0, j.clean - 1 - (s.cfg.assistRate / 100) * help);
      m.status = j.deep ? "Harzwechsel" : "Reinigung";
      m.cleaning++;
    } else {
      m.running++;
      m.status = "Aktiv";
      const speed =
        m.id < 2
          ? 1
          : (s.cfg.shiftRate[startOf(s.time - 1)] / 100) *
            (s.mood < 40 ? 0.9 : 1);
      j.work += speed;
      if (j.work + 1e-8 >= j.total) {
        finish(s, m, j);
        m.status = "Fertig";
      }
      if (m.running >= m.nextFault) {
        m.nextFault += 60;
        if (random(s, m.id) * 100 < s.cfg.failure) {
          m.fault = s.cfg.repair;
          log(
            s,
            "Störung an Anlage " + (m.id + 1) + " · Instandhaltung gerufen.",
          );
        }
      }
    }
  }
}
function tick(s: State) {
  if (s.time % 5 === 0) {
    autoThaw(s);
    const stock = current(s).sort((a, b) => a.life - b.life);
    for (const m of s.machines)
      if (!m.job && !m.paused && !m.fault && !m.stop) allocate(s, m, stock);
  }
  s.time++;
  if (s.time === 4 * 1440 && s.deferred) s.machines[6].stop += 90;
  inspect(s);
  logistics(s);
  production(s);
  const c = s.cfg;
  s.spending +=
    (c.hourCost *
      (c.mixStaff +
        c.filmStaff +
        c.tapeStaff +
        c.flex.reduce((a, b) => a + b, 0) +
        Number(s.boost !== -1) +
        c.maintenance +
        c.labStaff +
        s.extraLab)) /
    60;
  if (s.time % 30 === 0)
    for (const m of s.machines) {
      s.chart[m.id].push(
        m.status === "Aktiv"
          ? 1 + m.job!.product
          : m.status === "Reinigung" || m.status === "Harzwechsel"
            ? 4
            : m.fault || m.stop || m.status === "Laborsperre"
              ? 5
              : 0,
      );
    }
}
export function advance(before: State, minutes: number) {
  if (openCall(before) || before.time === week) return before;
  const s = structuredClone(before);
  for (let i = 0; i < minutes && s.time < week && !openCall(s); i++) tick(s);
  return s;
}
export function action(before: State, type: Control, id: number, value = 0) {
  if (before.time === week || openCall(before) !== (type === "answer"))
    return before;
  const s = structuredClone(before);
  const m = s.machines[id];
  const l = s.lots[id];
  const toggle = value === 1;
  switch (type) {
    case "answer": {
      const call = calls[s.decisions.length],
        a = call.options[id];
      if (!a) return before;
      const n = s.decisions.length;
      s.decisions.push(id);
      s.spending += a.cost;
      s.mood = Math.max(0, Math.min(100, s.mood + a.mood));
      if (a.machine !== undefined && a.stop)
        s.machines[a.machine].stop += a.stop;
      if (n === 0 && id === 1) s.deferred = true;
      if (n === 2 && id === 0) s.trained = true;
      if (n === 6 && id === 0) s.discipline = Math.min(100, s.discipline + 20);
      if (n === 7 && id === 0) s.bonusSlots = 3;
      if (n === 9 && id === 0) s.extraLab = 1;
      log(s, a.reply);
      break;
    }
    case "pin":
      if (
        !m ||
        (value !== -1 &&
          (!s.cfg.products[value] || !qualifies(s.cfg.products[value], id)))
      )
        return before;
      m.pin = value;
      break;
    case "pause":
      if (!m) return before;
      m.paused = toggle;
      break;
    case "assist":
      if (!m) return before;
      m.assist = toggle;
      break;
    case "priority":
      if (!s.priority.includes(id)) return before;
      s.priority = [id, ...s.priority.filter((i) => i !== id)];
      break;
    case "stock":
      if (!l || l.busy) return before;
      if (value === 0 && l.place === "cold" && l.until <= s.time) thaw(s, l);
      else if (
        value === 1 &&
        l.place === "ready" &&
        l.cycles < s.cfg.refreeze &&
        l.stage < 3 &&
        current(s).filter(cold).length + reserve(s) < capacity(s)
      ) {
        l.cycles++;
        l.hold = true;
        move(s, l, true);
      } else if (value === 2 && l.place === "cold") l.hold = !l.hold;
      else return before;
      break;
    case "storage":
      if (![0, 1, 2].includes(id)) return before;
      s.auto = id;
      break;
    case "quality":
      s.strict = toggle;
      break;
    case "maintenance":
      if (!m) return before;
      s.firstRepair = id;
      break;
    case "crew":
      if (![-1, 0, 1, 2].includes(id)) return before;
      s.boost = id;
      break;
    case "lab": {
      const slots = s.cfg.labStaff + s.extraLab;
      const pos = s.lab.indexOf(id);
      if (pos <= slots) return before;
      s.lab.splice(pos, 1);
      s.lab.splice(slots, 0, id);
      break;
    }
    default:
      return before;
  }
  s.history.push({ time: s.time, type, id, value });
  return s;
}
export const saveKey = "lean-or-leave.prepreg.v1";
export function serialize(s: State) {
  return JSON.stringify({
    cfg: s.cfg,
    mode: s.mode,
    time: s.time,
    history: s.history,
  });
}
export function restore(raw: string | null): State | null {
  if (!raw) return null;
  try {
    const { cfg, mode, time, history } = JSON.parse(raw);
    if (
      validate(cfg) ||
      ![0, 1, 2].includes(mode) ||
      !Number.isInteger(time) ||
      time < 0 ||
      time > week ||
      !Array.isArray(history) ||
      history.length > 10000
    )
      return null;
    let s = start(mode === 2 ? base : cfg, mode);
    for (const e of history) {
      if (
        ![e.time, e.id, e.value].every(Number.isInteger) ||
        e.time < s.time ||
        e.time > time
      )
        return null;
      s = advance(s, e.time - s.time);
      if (e.time !== s.time) return null;
      const after = action(s, e.type, e.id, e.value);
      if (after === s) return null;
      s = after;
    }
    s = advance(s, time - s.time);
    return s.time === time ? s : null;
  } catch {
    return null;
  }
}
