export type Station = 0 | 1 | 2;
export type Tempo = 0 | 1 | 2;
export type Plan = { helper: Station; tempo: Tempo; choice: 0 | 1 };
type Option = {
  label: string;
  effect: string;
  cost: number;
  mood: number;
  delay?: [Station, number];
  scrap?: number;
};
type Incident = {
  day: string;
  title: string;
  story: string;
  options: [Option, Option];
};

export const incidents: Incident[] = [
  {
    day: "Montag",
    title: "Der Montag klemmt",
    story:
      "Die Presse quietscht im Takt. Holger aus der Instandhaltung nennt das »akustische Prozessüberwachung«.",
    options: [
      {
        label: "Lager heute tauschen",
        effect: "−450 € · Presse steht 35 min · Freitag läuft sie",
        cost: 450,
        mood: 0,
        delay: [0, 35],
      },
      {
        label: "Holgers Playlist aufdrehen",
        effect: "Heute freie Fahrt · Freitag 150 min Ausfall",
        cost: 0,
        mood: 0,
      },
    ],
  },
  {
    day: "Dienstag",
    title: "Ein Schnäppchen mit 48 Paletten",
    story:
      "Der Einkauf bekommt Mengenrabatt. Der freie Platz dafür liegt praktischerweise auf dem Weg zur Montage.",
    options: [
      {
        label: "Die ganze Halle vollstellen",
        effect: "+350 € · Montage verliert 75 min · Laune −8",
        cost: -350,
        mood: -8,
        delay: [1, 75],
      },
      {
        label: "Passend zum Bedarf bestellen",
        effect: "−120 € · Freie Wege · Laune +6",
        cost: 120,
        mood: 6,
      },
    ],
  },
  {
    day: "Mittwoch",
    title: "Das Meeting zum Meeting",
    story:
      "Die Geschäftsführung will 10 % effizienter werden. Dafür soll das Prüfteam zwei Stunden im Konferenzraum sitzen.",
    options: [
      {
        label: "Am Band kurz abstimmen",
        effect: "Prüfung steht 15 min · Laune +8",
        cost: 0,
        mood: 8,
        delay: [2, 15],
      },
      {
        label: "Workshop mit Schnittchen",
        effect:
          "Prüfung steht 120 min · Ab jetzt 3 Prozentpunkte weniger Ausschuss",
        cost: 0,
        mood: 0,
        delay: [2, 120],
      },
    ],
  },
  {
    day: "Donnerstag",
    title: "Ein Roboter hat Rücken",
    story:
      "Die Montage läuft heiß. Die Vertretung kann einspringen, kennt aber die Anleitung nur aus der Übersetzung.",
    options: [
      {
        label: "Techniker kommen lassen",
        effect: "−600 € · Montage steht 20 min · Laune +5",
        cost: 600,
        mood: 5,
        delay: [1, 20],
      },
      {
        label: "Die Vertretung übernimmt",
        effect: "Keine Pause · Ausschuss +9 Prozentpunkte · Laune −6",
        cost: 0,
        mood: -6,
        scrap: 9,
      },
    ],
  },
  {
    day: "Freitag",
    title: "Der Lkw steht schon da",
    story:
      "Der Fahrer hat die Rampe gefunden. Jetzt fehlt nur noch die Ware. Der Vertrieb hat vorsorglich schon »versandt« angeklickt.",
    options: [
      {
        label: "Späte Abholung buchen",
        effect: "−500 € · 60 min länger · Laune −10",
        cost: 500,
        mood: -10,
      },
      {
        label: "Pünktlich Feierabend",
        effect: "Reguläre Schicht · Laune +6",
        cost: 0,
        mood: 6,
      },
    ],
  },
];

export const target = 620;
export const names = ["Presse", "Montage", "Prüfung"] as const;
export const speeds = ["Schonend", "Normal", "Eilgang"] as const;
export const bufferSize = 12;
export const start = () => ({
  day: 0,
  good: 0,
  rejects: 0,
  spentMinutes: 0,
  cash: 1500,
  mood: 78,
  pressed: 0,
  first: 0,
  second: 0,
  serviced: false,
  trained: false,
});
export type Factory = ReturnType<typeof start>;
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

export type Draft = Omit<Plan, "choice"> & { choice: Plan["choice"] | null };
export function settings(state: Factory, plan: Draft) {
  const option =
    plan.choice === null ? null : incidents[state.day].options[plan.choice];
  const minutes = state.day === 4 && plan.choice === 0 ? 540 : 480;
  const stops = [0, 0, 0];
  if (option?.delay) stops[option.delay[0]] = option.delay[1];
  if (state.day === 4 && !state.serviced) stops[0] = 150;
  const mood = clamp(
    state.mood + (option?.mood ?? 0) + [8, 0, -13][plan.tempo],
    0,
    100,
  );
  const cost = (option?.cost ?? 0) + [0, 0, 140][plan.tempo];
  const trained = state.trained || (state.day === 2 && plan.choice === 1);
  const defects = Math.max(
    1,
    [2, 5, 11][plan.tempo] + (option?.scrap ?? 0) - (trained ? 3 : 0),
  );
  // Seconds per unit. The helper is allocated for the entire shift.
  const cycle = [210, 250, 195].map((t, i) =>
    Math.round(
      t *
        [1.1, 1, 0.86][plan.tempo] *
        (plan.helper === i ? 0.76 : 1) *
        (state.mood < 40 ? 1.12 : 1),
    ),
  );
  const capacities = cycle.map((t, i) =>
    Math.floor(((minutes - stops[i]) * 60) / t),
  );
  const bottleneck = capacities.indexOf(Math.min(...capacities));
  return { minutes, cycle, bottleneck, stops, defects, mood, cost, trained };
}

export type Snapshot = Factory & {
  minute: number;
  completed: number[];
  active: boolean[];
};
export function simulate(before: Factory, plan: Plan) {
  const setup = settings(before, plan);
  const { minutes, stops, cycle, defects, mood, cost, trained } = setup;
  const state = {
    ...before,
    mood,
    cash: before.cash - cost,
    trained,
    serviced: before.serviced || (before.day === 0 && plan.choice === 0),
  };
  const progress = [0, 0, 0],
    completed = [0, 0, 0];
  const frames: Snapshot[] = [];
  // One minute per step. Process downstream first, so parts cannot cross two stations in a tick.
  // A unit under work remains in its upstream buffer until the operation completes.
  for (let minute = 0; minute <= minutes; minute++) {
    const active = [false, false, false];
    for (let i = 2; i >= 0; i--) {
      if (minute <= stops[i]) continue;
      if (
        (i === 0 && state.first >= bufferSize) ||
        (i === 1 && (state.first === 0 || state.second >= bufferSize)) ||
        (i === 2 && state.second === 0)
      )
        continue;
      active[i] = true;
      progress[i] += 60;
      if (progress[i] < cycle[i]) continue;
      progress[i] -= cycle[i];
      completed[i]++;
      if (i === 0) {
        state.first++;
        state.pressed++;
      }
      if (i === 1) {
        state.first--;
        state.second++;
      }
      if (i === 2) {
        state.second--;
        // Spread defects deterministically so the same choices always give the same result.
        if ((completed[i] * 37 + before.day * 19) % 100 < defects) {
          state.rejects++;
          state.cash -= 5;
        } else state.good++;
      }
    }
    frames.push({ ...state, minute, completed: [...completed], active });
  }
  const after = {
    ...state,
    day: state.day + 1,
    spentMinutes: before.spentMinutes + minutes,
  };
  return { before, after, frames, plan, setup };
}
export type Shift = ReturnType<typeof simulate>;
export const success = (state: Factory) =>
  state.day === incidents.length &&
  state.good >= target &&
  state.cash >= 0 &&
  state.mood >= 40;
export const score = (s: Factory) =>
  s.good * 10 + s.cash + 10 * s.mood - 10 * s.rejects;
export function tips(shift: Shift) {
  const { after } = shift;
  if (after.day === incidents.length)
    return after.good >= target
      ? "Die Rampe ist voll. Jetzt wird abgerechnet."
      : "Der Fahrer zählt noch einmal nach. Leider mit demselben Ergebnis.";
  if (after.mood < 40)
    return "Das Team ist erschöpft. Die nächste Schicht braucht pro Teil 12 % länger.";
  if (after.second === bufferSize)
    return "Vor der Prüfung staut es sich. Hier kann der Springer den Abfluss beschleunigen.";
  if (after.first === bufferSize)
    return "Der Puffer vor der Montage ist voll. Die Presse muss immer wieder warten.";
  if (after.good - shift.before.good < target / 5)
    return "Unter dem Tagessoll. Prüfe, welche Station morgen die geringste Kapazität hat.";
  return "Tagessoll erreicht. Behalte die Kosten und die Stimmung im Blick.";
}

export function restore(raw: string | null): {
  plans: Plan[];
  best: number | null;
} {
  const empty = { plans: [], best: null };
  if (!raw) return empty;
  try {
    const { plans, best } = JSON.parse(raw);
    if (
      !Array.isArray(plans) ||
      plans.length > incidents.length ||
      !plans.every(
        (p) =>
          p &&
          [0, 1, 2].includes(p.helper) &&
          [0, 1, 2].includes(p.tempo) &&
          [0, 1].includes(p.choice),
      )
    )
      return empty;
    return { plans, best: Number.isSafeInteger(best) ? best : null };
  } catch {
    return empty;
  }
}
