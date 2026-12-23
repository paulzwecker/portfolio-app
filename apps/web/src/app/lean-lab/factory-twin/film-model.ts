// A small, independent coating example. Unlike the weekly model this
// follows individual paper changes and counts good metres as they are made.
export const windowMinutes = 12 * 60;
export const repetitions = 128;
export const initialFilm = { typical: 20, spread: 10, length: 1000 };

type Settings = typeof initialFilm;
type Stop = { start: number; end: number; kind: "change" | "wait" };

const filmSpeed = 24;
const tapeSpeed = 11;
const tapeChange = 12;
const transfer = 60;
// Ignore rounding noise when two fractional-minute events coincide.
const epsilon = 1e-8;

// P(X = t) for the difference between two uniforms on 0, …, spread,
// shifted by the typical duration. Zero spread is a single fixed time.
export function probability(t: number, { typical, spread }: Settings) {
  const size = spread + 1;
  return Math.max(0, size - Math.abs(t - typical)) / (size * size);
}

function minutes(stops: Stop[], kind: Stop["kind"]) {
  return stops.reduce(
    (sum, s) => sum + (s.kind === kind ? s.end - s.start : 0),
    0,
  );
}

export function filmRun({ typical, spread, length }: Settings, seed: number) {
  // Start each trial on its own stream so changing roll length preserves
  // the draws for every common roll across slider positions.
  function uniform() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * (spread + 1));
  }

  const film: Stop[] = [];
  const tape: Stop[] = [];
  const arrivals: number[] = [];
  const coating = length / filmSpeed;
  let finish = coating;
  for (let roll = 1; finish < windowMinutes - epsilon; roll++) {
    // One top and one bottom roll travel together to the tape line.
    if (roll % 2 === 0) arrivals.push(finish + transfer);
    const change = typical + uniform() - uniform();
    const end = Math.min(finish + change, windowMinutes);
    film.push({ kind: "change", start: finish, end });
    finish = end + coating;
  }

  // Keep the initial stock fixed, even when testing longer paper rolls.
  // One 1,000 m pair is mounted and a second is ready to load.
  let ready = 1000 / tapeSpeed;
  tape.push({ kind: "change", start: ready, end: ready + tapeChange });
  ready += tapeChange + 1000 / tapeSpeed;
  for (let pair = 0; ready < windowMinutes - epsilon; pair++) {
    const arrival = Math.min(arrivals[pair] ?? windowMinutes, windowMinutes);
    if (arrival > ready + epsilon)
      tape.push({ kind: "wait", start: ready, end: arrival });
    if (arrival >= windowMinutes - epsilon) break;
    const start = Math.max(ready, arrival);
    const end = Math.min(start + tapeChange, windowMinutes);
    tape.push({ kind: "change", start, end });
    ready = end + length / tapeSpeed;
  }
  return {
    film,
    tape,
    oee: 100 * (1 - minutes(film, "change") / windowMinutes),
    wait: minutes(tape, "wait"),
  };
}

export function filmTrial(settings: Settings) {
  const runs = Array.from({ length: repetitions }, (_, i) =>
    filmRun(settings, 1234 + i * 7919),
  );
  const waits = runs.map((r) => r.wait).sort((a, b) => a - b);
  return {
    example: runs[0],
    oee: runs.reduce((sum, r) => sum + r.oee, 0) / repetitions,
    wait: waits.reduce((sum, wait) => sum + wait, 0) / repetitions,
    p90: waits[Math.ceil(0.9 * repetitions) - 1],
  };
}
