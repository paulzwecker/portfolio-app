// Standalone landing-page experiment. All times are minutes. The published
// site's recipes, stock and weekly production plan are independent of this.
export const windowMinutes = 24 * 60;
export const repetitions = 128;
export const initialFilm = {
  median: 13,
  spread: 12,
  length: 1000,
  creel: 6300,
};
export type FilmSettings = typeof initialFilm;
export const speeds = { film: 24, tape: 9 };
export const firstSet = 1500;
const transfer = 60;
const mount = 12;
const rewind = 3;
const replaceCreel = 40;
const minimum = 4;
const epsilon = 1e-8;

export type Stop = {
  start: number;
  end: number;
  kind: "change" | "creel" | "wait";
  label: string;
};

// The two sliders specify the median and the distance from median to P90.
// 1.28155… is the 90th percentile of the standard normal distribution.
export function distribution({ median, spread }: FilmSettings) {
  const scale = median - minimum;
  const sigma = Math.log1p(spread / scale) / 1.2815515655446004;
  const mode = scale * Math.exp(-sigma * sigma);
  function density(x: number) {
    return x <= 0 ? 0 : Math.exp(-0.5 * (Math.log(x / scale) / sigma) ** 2) / x;
  }
  return {
    at: (z: number) => minimum + scale * Math.exp(sigma * z),
    mean: minimum + scale * Math.exp((sigma * sigma) / 2),
    height: (minutes: number) => density(minutes - minimum) / density(mode),
  };
}

// Use common random numbers when comparing settings. Generate on demand so
// the number of short rolls is never limited by an arbitrary sample table.
function normalDraw(seed: number) {
  function uniform() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 2 ** 32;
  }
  return () =>
    Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

// Equal finished tapes must fit the set without a splice. A creel may
// change inside a set, but never inside one finished tape.
export function tapeCount(length: number) {
  if (length <= 900) return 1;
  return length === 1800 ? 3 : 2;
}

export function lineCapacity(settings: FilmSettings) {
  const { length, creel } = settings;
  const tapes = tapeCount(length);
  const perCreel = Math.floor(creel / (length / tapes));
  // Compare sustained minutes per matching pair. Transit and initial stock
  // affect first delivery, not the long-run rate with concurrent transport.
  const filmTime = 2 * (length / speeds.film + distribution(settings).mean);
  const tapeTime =
    length / speeds.tape +
    mount +
    (tapes - 1) * rewind +
    (tapes / perCreel) * replaceCreel;
  return {
    film: length / filmTime,
    tape: length / tapeTime,
    bottleneck: filmTime > tapeTime ? "Film line" : "Tape line",
  };
}

export function filmRun(settings: FilmSettings, seed: number) {
  const { length, median, creel } = settings;
  const draw = normalDraw(seed);
  const timing = distribution(settings);
  const film: Stop[] = [],
    tape: Stop[] = [];
  const buffer: { arrival: number; install: number }[] = [];
  const coating = length / speeds.film;
  let filmAt = 0,
    tapeAt = 0,
    fibre = creel;
  let campaigns = 0;
  function tapeStop(
    minutes: number,
    label: string,
    kind: Stop["kind"] = "change",
  ) {
    const end = Math.min(windowMinutes, tapeAt + minutes);
    if (end - tapeAt > epsilon) tape.push({ start: tapeAt, end, label, kind });
    tapeAt += minutes;
  }
  function prepareCreel(cut: number) {
    if (fibre >= cut) return;
    tapeStop(replaceCreel, "Creel change", "creel");
    fibre = creel;
  }
  function deliver(arrival: number, metres: number) {
    if (arrival >= windowMinutes) return;
    const count = tapeCount(metres);
    const cut = metres / count;
    for (let i = 0; i < count; i++) {
      if (tapeAt >= windowMinutes) {
        if (!i) buffer.push({ arrival, install: windowMinutes });
        break;
      }
      prepareCreel(cut);
      if (i === 0) {
        if (arrival > tapeAt)
          tapeStop(arrival - tapeAt, "Waiting for film", "wait");
        buffer.push({ arrival, install: Math.min(tapeAt, windowMinutes) });
        tapeStop(
          mount,
          arrival === 0 ? "Mount opening pair" : "Film set change",
        );
      } else {
        tapeStop(rewind, "Tape roll change");
      }
      fibre -= cut;
      tapeAt += cut / speeds.tape;
    }
  }
  deliver(0, firstSet);
  while (filmAt < windowMinutes - epsilon) {
    // Use already committed supply only. Two tops then two bottoms are
    // possible if stock covers the first delivery with two P90 changeovers.
    const batch =
      tapeAt - filmAt >= 3 * coating + 2 * (median + settings.spread) + transfer
        ? 2
        : 1;
    if (batch === 2) campaigns++;
    for (let i = 0; i < batch * 2; i++) {
      filmAt += coating;
      if (filmAt >= windowMinutes - epsilon) break;
      const bottom = i >= batch;
      if (bottom) deliver(filmAt + transfer, length);
      const end = Math.min(windowMinutes, filmAt + timing.at(draw()));
      film.push({
        start: filmAt,
        end,
        kind: "change",
        label: bottom ? "Bottom film complete" : "Top film complete",
      });
      filmAt = end;
    }
  }
  // If the next delivery falls outside this day the crew can still
  // replace an exhausted creel before waiting for that delivery.
  if (tapeAt < windowMinutes) prepareCreel(length / tapeCount(length));
  if (tapeAt < windowMinutes)
    tapeStop(windowMinutes - tapeAt, "Waiting for film", "wait");
  // With ideal running speed and no scrap, both OEEs reduce to availability.
  const duration = (events: Stop[]) =>
    events.reduce((sum, e) => sum + (e.end - e.start), 0);
  const oee = (events: Stop[]) => 100 * (1 - duration(events) / windowMinutes);
  return {
    film,
    tape,
    buffer,
    campaigns,
    filmOee: oee(film),
    tapeOee: oee(tape),
    wait: duration(tape.filter((e) => e.kind === "wait")),
  };
}

export function filmTrial(settings: FilmSettings) {
  const runs = Array.from({ length: repetitions }, (_, i) =>
    filmRun(settings, 89891 + 55331 * i),
  );
  const average = (key: "filmOee" | "tapeOee" | "wait") =>
    runs.reduce((sum, r) => sum + r[key], 0) / runs.length;
  return {
    example: runs[0],
    filmOee: average("filmOee"),
    tapeOee: average("tapeOee"),
    wait: average("wait"),
    capacity: lineCapacity(settings),
  };
}
