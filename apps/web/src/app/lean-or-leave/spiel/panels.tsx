import {
  ArrowRight,
  Check,
  ClipboardList,
  Factory,
  HardHat,
  Radio,
  Settings2,
  Siren,
  Trophy,
  Undo2,
  Wrench,
} from "lucide-react";
import { days, type Choice } from "../story";
import {
  activePlan,
  batch,
  clock,
  cycles,
  euros,
  eventAt,
  limits,
  lotName,
  modes,
  paceCost,
  paceMood,
  reason,
  score,
  size,
  stations,
  success,
  target,
  totals,
  width,
  type Line,
  type Plan,
  type State,
  type Tempo,
} from "../engine";
import { Finale, Workshop, Holger } from "../workshop";

const sign = (n: number) => (n > 0 ? "+" : "") + n;
export function Machine({
  line: l,
  i,
  running,
  open,
}: {
  line: Line;
  i: number;
  running: boolean;
  open: () => void;
}) {
  const duration = cycles(i, l.lot);
  const stage = l.stop.findIndex((n) => n > 0);
  const total = size(l.lot, i);
  const phase = l.change / l.duration;
  const current = width(l.lot, i);
  return (
    <button
      className="machine"
      data-wide={current === 24}
      onClick={open}
      aria-label={`Details Linie ${i + 1}`}
    >
      <span className="line-title">
        <strong>
          <i className="lamp" />
          Linie {i + 1}
        </strong>
        <span className="lot">
          {lotName(l.lot, i)} · {current} mm
        </span>
        <span className="output">{l.good} gut</span>
        <Settings2 size={16} />
      </span>
      <span className="floor">
        <Workshop id={"game" + i} line={l} index={i} running={running} />
        {l.change > 0 && (
          <span className="change">
            <Wrench size={15} /> Changeover · {l.change} min
          </span>
        )}
        {!l.change && stage !== -1 && (
          <span className="change fault">
            {stations[stage]} · Stopp {l.stop[stage]} min
          </span>
        )}
      </span>
      {l.change > 0 ? (
        <span className="change-detail">
          <span>
            {phase > 0.66
              ? "Reinigen"
              : phase > 0.25
                ? "Messer umrüsten"
                : "Erstmuster prüfen"}
          </span>
          <b>
            → {lotName(l.lot + 1, i)} · {width(l.lot + 1, i)} mm
          </b>
          <progress value={l.duration - l.change} max={l.duration} />
        </span>
      ) : (
        <span className="stations">
          {stations.map((name, k) => {
            const status = reason(l, i, k);
            const text =
              k === 0
                ? `Batch ${Math.min(l.mixed / batch + 1, total / batch)}/${total / batch}`
                : k === 3
                  ? `${l.made}/${total} Rollen`
                  : `${l.buffers[k - 1]}/${limits[k - 1]} bereit`;
            return (
              <span key={name} data-wait={status !== "Aktiv"}>
                <b>{name}</b>
                <progress
                  value={status === "Fertig" ? duration[k] : l.work[k]}
                  max={duration[k]}
                />
                <small>
                  {status === "Stopp" ||
                  status === "Voll" ||
                  status === "Fertig"
                    ? status
                    : text}
                </small>
              </span>
            );
          })}
        </span>
      )}
    </button>
  );
}

export function Inspector({ s, i }: { s: State; i: Choice }) {
  const l = s.lines[i];
  const plan = activePlan(s);
  return (
    <>
      <div className="code">
        <Factory size={16} /> Prozessdaten
      </div>
      <h2>
        Linie {i + 1} · {lotName(l.lot, i)}
      </h2>
      <p>
        {width(l.lot, i)} mm · {l.made} von {size(l.lot, i)} Rollen bearbeitet.
        Danach folgt Los {lotName(l.lot + 1, i)} mit {width(l.lot + 1, i)} mm.
      </p>
      {l.change > 0 && (
        <p>
          Changeover · noch {l.change} von {l.duration} Minuten
        </p>
      )}
      <dl>
        {stations.map((name, k) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {reason(l, i, k)}{" "}
              {l.stop[k] > 0 && ` · ${l.stop[k]} min gesperrt`}
            </dd>
          </div>
        ))}
      </dl>
      <h3>Zwischenlager</h3>
      <dl>
        {limits.map((n, k) => (
          <div key={k}>
            <dt>Vor {stations[k + 1]}</dt>
            <dd>
              {l.buffers[k]} / {n}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        {l.good} gute Rollen · {l.rejects} Ausschuss · {l.changeMinutes}{" "}
        Rüstminuten seit Montag.
      </p>
      {s.phase !== "plan" && (
        <p>
          {modes[plan.speed[i]]} ·{" "}
          {plan.helper === i ? "Mit Springer" : "Ohne Springer"}
        </p>
      )}
    </>
  );
}

export function PlanPanel({
  s,
  plan,
  update,
  begin,
  ready,
}: {
  s: State;
  plan: Plan;
  update: (p: Plan) => void;
  begin: () => void;
  ready: boolean;
}) {
  const speeds = plan.speed;
  return (
    <>
      <div className="code">
        <ClipboardList size={16} /> Auftrag · {days[s.day].day}
      </div>
      <h2>
        {
          [
            "Rettet Werk 07",
            "Doppeltes Spiel",
            "Bitte lächeln",
            "Aufschlag für Ralf",
            "Matchball",
          ][s.day]
        }
      </h2>
      <p>{days[s.day].briefing}</p>
      {s.day === 4 && (
        <p className="notice">
          {s.repaired
            ? "Das neue Lager hält. Holger vermisst den Beat."
            : "Der Montag holt dich ein. Slitter 1 steht die ersten 90 Minuten."}
        </p>
      )}
      {s.mood < 40 && (
        <p className="notice">
          Erschöpftes Team · beide Linien heute 12 % langsamer
        </p>
      )}
      {speeds.map((speed, i) => (
        <div key={i} className="selector">
          <h3>Tempo · Linie {i + 1}</h3>
          <div>
            {modes.map((mode, n) => (
              <button
                key={mode}
                aria-pressed={speed === n}
                onClick={() => {
                  const copy: [Tempo, Tempo] = [...speeds];
                  copy[i] = n as Tempo;
                  update({ ...plan, speed: copy });
                }}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="selector">
        <h3>
          <HardHat size={17} /> Springer · 12 % schneller
        </h3>
        <div>
          {[0, 1].map((n) => (
            <button
              key={n}
              aria-pressed={plan.helper === n}
              onClick={() => update({ ...plan, helper: n as Choice })}
            >
              Linie {n + 1}
            </button>
          ))}
        </div>
      </div>
      <p className="small">
        Tempo · {euros(0 - paceCost(speeds[0]) - paceCost(speeds[1]))} ·{" "}
        {sign(paceMood(speeds[0]) + paceMood(speeds[1]))} Laune
      </p>
      <button className="go" disabled={!ready} onClick={begin}>
        Schicht starten <ArrowRight />
      </button>
    </>
  );
}

export function Incoming({
  s,
  answer,
}: {
  s: State;
  answer: (n: Choice) => void;
}) {
  const event = s.pending[0],
    call = eventAt(s.day, event);
  const i = s.lines.findIndex((l, k) => !l.change && l.made === size(l.lot, k));
  return (
    <>
      <div className="code">
        {event === 2 ? <Wrench size={17} /> : <Radio size={17} />}{" "}
        {event === 2 ? "Loswechsel" : "Werksfunk"} · {clock(s.minute)} Uhr
      </div>
      <h2>{call.title}</h2>
      <div className="dispatch">
        {call.name.startsWith("Holger") ? (
          <Holger />
        ) : (
          <span className="avatar">{call.name[0]}</span>
        )}
        <div>
          <h3>{call.name}</h3>
          <p>{call.story}</p>
        </div>
      </div>
      {event === 2 && i >= 0 && (
        <p className="notice">
          Linie {i + 1} · {lotName(s.lines[i].lot, i)} →{" "}
          {lotName(s.lines[i].lot + 1, i)} · {width(s.lines[i].lot, i)} →{" "}
          {width(s.lines[i].lot + 1, i)} mm. Wähle die Rüststrategie für alle
          weiteren Loswechsel heute. Sie gilt ab sofort auf beiden Linien.
        </p>
      )}
      <p className="small">
        {euros(s.cash)} übrig · Laune {s.mood} / 100 · Zeit angehalten
      </p>
      {call.options.map((o, n) => (
        <button
          className="option"
          key={o.label}
          onClick={() => answer(n as Choice)}
        >
          <span>
            <b>{o.label}</b>
            <small>{o.effect}</small>
          </span>
          <ArrowRight size={19} />
        </button>
      ))}
    </>
  );
}
export function Report({
  s,
  best,
  proceed,
}: {
  s: State;
  best: number | null;
  proceed: () => void;
}) {
  const final = s.phase === "final";
  const t = totals(s);
  const b = s.shifts[s.day].before;
  const won = success(s);
  const stats = final
    ? [
        ["Auftrag", `${t.good} / ${target} ${t.good >= target ? "✓" : "✗"}`],
        ["Budget ≥ 0 €", euros(s.cash) + (s.cash >= 0 ? " ✓" : " ✗")],
        ["Laune ≥ 40", s.mood + (s.mood >= 40 ? " ✓" : " ✗")],
        ["Rüstzeit beider Linien", t.changeMinutes + " min"],
        ["Wochenpunkte", score(s)],
        ["Beste gewonnene Woche", best ?? "–"],
      ]
    : [
        [
          "Linie 1 / Linie 2",
          `${t.byLine[0] - b.byLine[0]} / ${t.byLine[1] - b.byLine[1]} gut`,
        ],
        ["Ausschuss", t.rejects - b.rejects + " Rollen"],
        ["Beendete Changeover", t.changes - b.changes],
        ["Rüstzeit beider Linien", t.changeMinutes - b.changeMinutes + " min"],
        ["Budgetänderung", sign(t.cash - b.cash) + " €"],
        ["Launenänderung", sign(t.mood - b.mood)],
      ];
  return (
    <>
      <div className="code">
        {final ? <Trophy size={18} /> : <Check size={18} />}{" "}
        {final ? "Wochenbilanz" : "Schichtbericht · " + days[s.day].day}
      </div>
      <h2>
        {final
          ? won
            ? "Lean. Ihr bleibt!"
            : "Leave. Satz und Sieg für Ralf."
          : `${t.good - b.good} gute Rollen`}
      </h2>
      {final && <Finale won={won} />}
      <p>
        {final
          ? won
            ? "Der Lkw ist raus. Der Kunstrasen auch. Ralf hat Holger zum Lean Manager befördert. Holger hat als Erstes den Posten eingespart."
            : t.good < target
              ? "Zu wenig Slit Tapes. Der einzige Auftrag für Montag ist eine weiße Linie in der Mitte der Halle."
              : s.cash < 0
                ? "Das Controlling hat nachgerechnet. Leider zweimal. Ab Montag gibt es hier Leihschläger."
                : "Die Lieferung ist raus. Das Team auch. Holger trainiert jetzt die Betriebsmannschaft."
          : t.good >= target
            ? "Auftrag voll! Jetzt Budget und Teamlaune absichern."
            : s.day === 4
              ? "Der Lkw wartet. Holger zählt die Rollen vorsichtshalber ein zweites Mal."
              : `Noch ${target - t.good} Rollen. Das sind rund ${Math.ceil((target - t.good) / (4 - s.day))} pro verbleibender Schicht.`}
      </p>
      <dl>
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <button className="go" onClick={proceed}>
        {final
          ? "Neue Woche"
          : s.day === 4
            ? "Zur Wochenbilanz"
            : "Weiter zum " + days[s.day + 1].day}{" "}
        {final ? <Undo2 /> : <ArrowRight />}
      </button>
    </>
  );
}
export function Diary({ s }: { s: State }) {
  return (
    <>
      <div className="code">
        <Radio size={16} /> Funkprotokoll
      </div>
      <h2>Schichtbuch</h2>
      {s.shifts.length === 0 && <p>Der Funk ist noch still.</p>}
      {s.shifts.map(({ choices, plan }, d) => (
        <section className="entry" key={d}>
          <h3>
            {days[d].day} · Springer an Linie {plan.helper + 1}
          </h3>
          <p>{plan.speed.map((t, i) => `L${i + 1} ${modes[t]}`).join(" · ")}</p>
          {choices.map((c) => {
            const o = eventAt(d, c.event).options[c.answer];
            return (
              <div key={c.event}>
                <b>
                  {clock(c.time)} · {o.label}
                </b>
                <p>
                  {o.effect}. {o.reply}
                </p>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
export function Rules() {
  return (
    <>
      <div className="code">
        <Siren size={16} /> Werk 07
      </div>
      <h2>So bleibt ihr hier</h2>
      <p>
        Bis Freitag, 14 Uhr, braucht ihr {target} gute Rollen Slit Tapes,
        mindestens 0 € und 40 Punkte Teamlaune. Beide Breiten zählen. Alle
        Zahlen sind fiktive Spielwerte.
      </p>
      <h3>Materialfluss</h3>
      <p>
        Ein Mischer liefert pro Batch Material für zehn Rollen auf einmal. Film
        Line, Tape Line und Slitter verarbeiten es nacheinander. Fehlt Material
        oder Platz im Puffer, wartet die Station. Tippe auf eine Linie für
        Details.
      </p>
      <h3>Changeover</h3>
      <p>
        Ein Los umfasst 30 oder 40 Rollen. Erst nach der letzten Rolle wird auf
        die andere Breite umgestellt. Beim ersten Loswechsel wählst du die
        Rüstzeit für alle neuen Wechsel des Tages. Angefangene Wechsel, Lose und
        Puffer bleiben über Nacht erhalten.
      </p>
      <h3>Tempo und Qualität</h3>
      <p>
        Schonend bringt +4 Laune, 9 % weniger Tempo und 2 % Ausschussrisiko.
        Normal hat 5 % Risiko. Sprint bringt 21 % mehr Tempo, kostet 95 € und 8
        Laune und erhöht das Risiko auf 12 %. Jeder Ausschuss kostet 5 €. Unter
        40 Laune arbeiten beide Linien am nächsten Morgen 12 % langsamer.
      </p>
      <h3>Werksfunk und Rekord</h3>
      <p>
        Die Uhr hält für jede Entscheidung an. Auch der Schnellvorlauf stoppt
        dort. Ein Sieg bringt 10 Punkte je gute Rolle und Launepunkt plus
        Restbudget, abzüglich 10 je Ausschussrolle. Der Spielstand bleibt in
        diesem Browser.
      </p>
    </>
  );
}
