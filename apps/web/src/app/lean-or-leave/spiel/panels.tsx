import { useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  Boxes,
  CalendarRange,
  Check,
  FlaskConical,
  HardHat,
  Radio,
  Snowflake,
  Timer,
  Truck,
  Wrench,
} from "lucide-react";
import {
  available,
  capacity,
  cold,
  cost,
  current,
  deliveredAt,
  held,
  lotName,
  onTime,
  pool,
  reserve,
  score,
  staffing,
  success,
  yieldCount,
  type Control,
  type Lot,
  type State,
} from "../engine";
import {
  dayNames,
  duration,
  kg,
  lanes,
  machine,
  money,
  names,
  num,
  qualifies,
  shifts,
  stages,
  startOf,
  systems,
  week,
  when,
} from "../parameters";
import { calls } from "../story";
import { Finale, Holger, Workshop } from "../workshop";
export type Send = (type: Control, id: number, value?: number) => void;
export type Props = { s: State; send: Send };
const pools = ["Mischer", "Film Lines", "Tape & Slitter"];
const locations = {
  cold: "Freezer",
  freezing: "Zum Freezer",
  thaw: "Taut auf",
  transport: "Transport",
  ready: "Bereit",
  used: "Verarbeitet",
  scrap: "Abgelaufen",
  shipped: "Versandt",
};
const qa = {
  open: "Prüfung offen",
  blocked: "Verdacht",
  ok: "Freigegeben",
  rework: "Nacharbeit",
};
const label = (l: Lot) =>
  ["Harz", l.side ? "Unterfilm" : "Oberfilm", "Mutterrolle", "Slit Tapes"][
    l.stage
  ];
const amount = (l: Lot) =>
  num(l.qty, 2) + (l.stage === 0 ? " kg" : l.stage === 3 ? " Rollen" : " m");
export function Lines({
  s,
  running,
  open,
}: {
  s: State;
  running: boolean;
  open: (id: number) => void;
}) {
  return (
    <section className="machines" aria-label="Fertigungslinien">
      {[0, 1].map((i) => {
        const machines = stages.map((_, k) => s.machines[2 * k + i]);
        return (
          <div key={i} className="machine" data-wide={i === 1}>
            <div className="line-title">
              <strong>
                <i className="lamp" /> Linie {i + 1}
              </strong>
              <span className="lot">
                {" "}
                {machines[2].job ? names[machines[2].job!.product] : "Prepreg"}
              </span>
              <span className="output">{machines[3].done} geschnitten</span>
            </div>
            <Workshop
              id={"game" + i}
              index={i}
              machines={machines}
              running={running}
            />
            <div className="cells">
              {machines.map((m, k) => {
                const j = m.job;
                return (
                  <button
                    key={m.id}
                    aria-label={machine(m.id)}
                    data-status={m.status}
                    onClick={() => open(m.id)}
                  >
                    <b>{stages[k]}</b>
                    <progress
                      max={j ? (j.clean ? j.required : j.total) : 1}
                      value={!j ? 0 : j.clean ? j.required - j.clean : j.work}
                    />
                    <span>
                      {m.status === "Aktiv" && j
                        ? k === 0
                          ? systems[s.cfg.products[j.product].resin]
                          : k === 1
                            ? j.side
                              ? "Unterfilm"
                              : "Oberfilm"
                            : names[j.product]
                        : m.status}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function Inspector({ s, send, i }: Props & { i: number }) {
  const m = s.machines[i],
    j = m.job,
    k = Math.floor(i / 2),
    p = j && s.cfg.products[j.product];
  return (
    <>
      <div className="code">
        <Wrench size={15} /> Anlage · {m.status}
      </div>
      <h2>{machine(i)}</h2>
      {j && p ? (
        <>
          <p>
            {names[j.product]} · {systems[p.resin]} ·{" "}
            {
              [
                num(s.cfg.mixKg[i] ?? 0) + " kg je Batch",
                (j.side ? "Unterfilm" : "Oberfilm") +
                  " · " +
                  num(p.metres * p.plies) +
                  " m · " +
                  num(kg(p, j.side), 1) +
                  " kg Harz",
                num(p.metres) + " m · " + p.fibre + " g/m² Fasern",
                lanes(p) + " Bänder à " + num(p.slit, 2) + " mm",
              ][k]
            }
          </p>
          <dl>
            <div>
              <dt>Fortschritt</dt>
              <dd>{num((100 * j.work) / j.total)} %</dd>
            </div>
            {j.clean > 0 && (
              <div>
                <dt>{j.deep ? "Harzsystemwechsel" : "Reinigung"}</dt>
                <dd>{Math.ceil(j.clean)} min Restarbeit</dd>
              </div>
            )}
            {j.input.map((id) => (
              <div key={id}>
                <dt>
                  {label(s.lots[id])} · {lotName(s.lots[id])}
                </dt>
                <dd>{duration(s.lots[id].life)} Outlife</dd>
              </div>
            ))}
            <div>
              <dt>Personal im Einsatz</dt>
              <dd>{m.staff}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p>
          {k === 0
            ? "Beide Mischer beliefern die qualifizierten Film Lines. Ein Los bleibt ab der ersten Entnahme einer Anlage zugeordnet."
            : "Die nächste passende Charge wird nach Priorität und verbleibender Outlife gewählt."}
        </p>
      )}
      {m.fault + m.stop > 0 && (
        <p className="notice">
          Noch {duration(m.fault + m.stop)} Stillstand oder Reparaturbedarf.
        </p>
      )}
      <label className="field pick">
        Folgeaufträge
        <select
          disabled={s.time === week}
          value={m.pin}
          onChange={(e) => send("pin", i, +e.target.value)}
        >
          <option value="-1">Automatisch nach Priorität</option>
          {s.cfg.products.map((p, n) => (
            <option key={n} value={n} disabled={!qualifies(p, i)}>
              {names[n]}
              {!qualifies(p, i) ? " · nicht qualifiziert" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          disabled={s.time === week}
          checked={m.assist}
          onChange={(e) => send("assist", i, +e.target.checked)}
        />
        Freie Fachkräfte beim Rüsten einsetzen
      </label>
      <button
        className="go"
        disabled={s.time === week}
        onClick={() => send("pause", i, +!m.paused)}
      >
        {m.paused ? "Anlage freigeben" : "Anlage anhalten"}
        <ArrowRight />
      </button>
      <dl>
        <div>
          <dt>Erledigte Lose</dt>
          <dd>{m.done}</dd>
        </div>
        <div>
          <dt>Produktionszeit</dt>
          <dd>{duration(m.running)}</dd>
        </div>
        <div>
          <dt>Rüsten</dt>
          <dd>{duration(m.cleaning)}</dd>
        </div>
        <div>
          <dt>Personal fehlt</dt>
          <dd>{duration(m.short)}</dd>
        </div>
        <div>
          <dt>Störungen und Stopps</dt>
          <dd>{duration(m.down)}</dd>
        </div>
      </dl>
    </>
  );
}

function Material({ s, send, l }: { s: State; send: Send; l: Lot }) {
  const blocked = held(s, l),
    vehicle = l.until > s.time && available(l);
  const affected = current(s).filter((a) => a.sources.includes(l.id));
  const locked = s.time === week || l.busy;
  return (
    <details className="material">
      <summary>
        <span>
          <b>
            {lotName(l)} · {label(l)}
          </b>
          <small>
            {names[l.product]} · {amount(l)} ·{" "}
            {systems[s.cfg.products[l.product].resin]}
          </small>
        </span>
        <span className={blocked || l.life < 12 * 60 ? "warn" : ""}>
          <b>
            {blocked ? "Gesperrt" : l.busy ? "In Arbeit" : locations[l.place]}
          </b>
          <small>
            {vehicle
              ? duration(l.until - s.time) + " übrig"
              : duration(l.life) + " Outlife"}
          </small>
        </span>
      </summary>
      <progress max={s.cfg.life * 60} value={Math.max(l.life, 0)} />
      <p>
        {qa[l.qa]} · {duration(l.life)} Outlife · {l.cycles}× nachgekühlt
      </p>
      {l.line !== -1 && <p>Fest reserviert für {machine(l.line)}</p>}
      {l.parents.length > 0 ? (
        <p>
          Direkt aus {l.parents.map((n) => lotName(s.lots[n])).join(" + ")} ·
          Herkunft {l.sources.map((n) => lotName(s.lots[n])).join(" / ")}
        </p>
      ) : (
        <p>
          {l.created === 0
            ? "Freigegebener Anfangsbestand"
            : "Batchende " + when(l.created)}
        </p>
      )}
      {affected.length > 0 && (
        <p>
          {affected.length} aktive Folgeposten ·{" "}
          {affected.map((a) => lotName(a)).join(", ")}
        </p>
      )}
      {blocked && (
        <p className="warn">
          Bis zur Klärung blockiert. Die Restzeit läuft außerhalb des Freezers
          weiter.
        </p>
      )}
      {l.place === "cold" && (
        <div className="row">
          <button
            disabled={locked || vehicle}
            onClick={() => send("stock", l.id, 0)}
          >
            {vehicle
              ? "Kühlt · " + duration(l.until - s.time)
              : "Auftauen · " + num(s.cfg.thaw, 1) + " h"}
          </button>
          <button disabled={locked} onClick={() => send("stock", l.id, 2)}>
            {l.hold ? "Automatik erlauben" : "Kalt halten"}
          </button>
        </div>
      )}
      {l.place === "ready" && l.stage < 3 && (
        <button
          className="minor"
          disabled={
            locked ||
            l.cycles >= s.cfg.refreeze ||
            current(s).filter(cold).length + reserve(s) >= capacity(s)
          }
          onClick={() => send("stock", l.id, 1)}
        >
          Einfrieren
        </button>
      )}
    </details>
  );
}
export function Warehouse({ s, send }: Props) {
  const [filter, choose] = useState(0);
  const stock = current(s);
  const groups = [
    stock,
    stock.filter(cold),
    stock.filter((l) => !cold(l)),
    s.lots.filter((l) => !available(l)).reverse(),
  ];
  const list =
    filter === 3
      ? groups[filter]
      : groups[filter].sort((a, b) => a.life - b.life);
  return (
    <section className="panel wide">
      <div className="code">
        <Snowflake size={16} /> WIP · Outlife
      </div>
      <h2>Materialfluss</h2>
      <p>
        {groups[1].length} kalt oder auf dem Weg · {reserve(s)} Plätze für
        Mischer reserviert · {groups[2].length} bei Raumtemperatur.
      </p>
      <label className="field pick">
        Lagerstrategie
        <select
          disabled={s.time === week}
          value={s.auto}
          onChange={(e) => send("storage", +e.target.value)}
        >
          <option value={0}>Automatisch nach Bedarf</option>
          <option value={1}>Film und Tape direkt weitergeben</option>
          <option value={2}>Auftauen nur auf Anweisung</option>
        </select>
      </label>
      <p className="fine">
        {s.auto === 2
          ? "Öffne eine kalte Charge, um sie aufzutauen."
          : "Die Automatik berücksichtigt Auftau- und Transportzeit. Manuell eingelagerte Rollen bleiben bis zu deiner Freigabe kalt."}
      </p>
      <div className="row filter">
        {["Alle", "Freezer", "Raum", "Archiv"].map((n, i) => (
          <button key={i} aria-pressed={i === filter} onClick={() => choose(i)}>
            {n}
          </button>
        ))}
      </div>
      {list.length === 0 && <p>Aktuell keine Posten.</p>}
      {list.map((l) => (
        <Material key={l.id} s={s} send={send} l={l} />
      ))}
    </section>
  );
}

export function Orders({ s, send }: Props) {
  return (
    <section className="panel wide">
      <div className="code">
        <Truck size={16} /> Versand · {onTime(s)} / 3 pünktlich
      </div>
      <h2>Auftragsbuch</h2>
      <p>
        Die Reihenfolge gilt für freie Maschinen. Angefangene Lose laufen zu
        Ende.
      </p>
      {s.priority.map((i, rank) => {
        const p = s.cfg.products[i],
          goal = p.count * lanes(p),
          qty = yieldCount(s, i),
          late = s.time >= p.due * 60 && deliveredAt(s, i) > p.due * 60;
        return (
          <article className="order" key={i}>
            <div>
              <b>
                {rank + 1}. {names[i]} · {systems[p.resin]}
              </b>
              <strong className={late ? "warn" : ""}>
                {late
                  ? "Verspätet"
                  : qty === goal
                    ? "Geliefert"
                    : when(p.due * 60)}
              </strong>
            </div>
            <progress max={goal} value={qty} />
            <p>
              {num(qty)} / {num(goal)} Slit Tapes · {s.shipping[i]} / {p.count}{" "}
              Mutterrollen
            </p>
            <p>
              {p.web} mm → {lanes(p)} × {num(p.slit, 2)} mm · {p.metres} m
            </p>
            <p>
              {qty === goal || late ? "Termin " + when(p.due * 60) + " · " : ""}
              {qty === goal
                ? "Geliefert " + when(deliveredAt(s, i))
                : "Offen " + num(goal - qty)}
            </p>
            <small>
              Freigaben ·{" "}
              {stages
                .map(
                  (n, k) =>
                    ["M", "F", "T", "S"][k] +
                    [1, 2].filter((j) => qualifies(p, k * 2 + j - 1)).join("/"),
                )
                .join(" · ")}
            </small>
            {rank !== 0 && qty < goal && s.time < week && (
              <button className="minor" onClick={() => send("priority", i)}>
                <ArrowUp size={15} /> Vorziehen
              </button>
            )}
          </article>
        );
      })}
      <h3>
        <CalendarRange size={16} /> Maschinenverlauf
      </h3>
      <div className="timeline">
        <div className="keys">
          <span />
          {dayNames.slice(0, 7).map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        {s.chart.map((hist, k) => (
          <div className="chart-row" key={k}>
            <b>
              {["M", "F", "T", "S"][Math.floor(k / 2)]}
              {(k % 2) + 1}
            </b>
            <svg
              viewBox="0 0 336 10"
              preserveAspectRatio="none"
              aria-label={machine(k)}
            >
              {hist.map((v, j) =>
                v ? (
                  <rect
                    key={j}
                    x={j}
                    width="1.1"
                    height={10}
                    fill={
                      [
                        "",
                        "#53e1c4",
                        "#ff9560",
                        "#99a8ff",
                        "#ffd050",
                        "#f36983",
                      ][v]
                    }
                  />
                ) : null,
              )}
              {[1, 2, 3, 4, 5, 6].map((d) => (
                <path key={d} d={`M${48 * d} 0v10`} stroke="#baddfa45" />
              ))}
            </svg>
          </div>
        ))}
      </div>
      <p className="fine">
        Alle 30 Min. · Türkis Atlas, Orange Boreal, Violett Comet, Gelb Rüsten,
        Rot Stopp oder Sperre. Jeder Tag beginnt um 06 Uhr.
      </p>
    </section>
  );
}

export function Crew({ s, send }: Props) {
  const c = s.cfg;
  return (
    <section className="panel wide">
      <div className="code">
        <HardHat size={17} /> {shifts[startOf(Math.min(s.time, week - 1))]}
        schicht
      </div>
      <h2>Besetzung</h2>
      <p>
        Springer decken Pausen und beschleunigen Wechsel. Die Besetzung folgt
        der Qualifikation.
      </p>
      {staffing(s).map((a, i) => (
        <div className="order" key={i}>
          <div>
            <b>{pools[i]}</b>
            <strong>
              {a.head} + {a.flex} Springer
            </strong>
          </div>
          <p>
            {a.breaks} in Pause ·{" "}
            {s.machines
              .filter((m) => pool(m.id) === i)
              .reduce((n, m) => n + m.staff, 0)}{" "}
            im Einsatz
          </p>
        </div>
      ))}
      <label className="field pick">
        Zusätzliche Fachkraft · {money(c.hourCost)}/h
        <select
          disabled={s.time === week}
          value={s.boost}
          onChange={(e) => send("crew", +e.target.value)}
        >
          <option value={-1}>Keine</option>
          {pools.map((p, j) => (
            <option key={j} value={j}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <h3>Leistung je Schicht</h3>
      <p>{shifts.map((n, i) => n + " " + c.shiftRate[i] + " %").join(" · ")}</p>
      <h3>Rüstdisziplin · {s.discipline} %</h3>
      <p>
        Chance, dass das Team die externen Tätigkeiten vor dem Stillstand
        erledigt. Jede zusätzliche Fachkraft leistet beim Rüsten {c.assistRate}{" "}
        % Mehrarbeit, maximal zwei pro Maschine.
      </p>
      <h3>
        <Wrench size={15} /> Instandhaltung · {c.maintenance} im Dienst
      </h3>
      {s.machines
        .filter((m) => m.fault > 0)
        .map((m) => (
          <button
            key={m.id}
            className="minor"
            disabled={s.time === week}
            aria-pressed={s.firstRepair === m.id}
            onClick={() => send("maintenance", m.id)}
          >
            {machine(m.id)} · {m.fault} min · Vorrang
          </button>
        ))}
      {!s.machines.some((m) => m.fault > 0) && <p>Keine offenen Störungen.</p>}
    </section>
  );
}
export function Lab({ s, send }: Props) {
  const slots = s.cfg.labStaff + s.extraLab;
  return (
    <section className="panel wide">
      <div className="code">
        <FlaskConical size={16} /> Qualität
      </div>
      <h2>{s.lab.length} offene Proben</h2>
      <p>
        {slots} Laborplätze · {s.reworked} Beanstandungen ·{" "}
        {current(s).filter((l) => held(s, l, s.strict)).length} aktive Sperren
      </p>
      <label className="toggle">
        <input
          type="checkbox"
          disabled={s.time === week}
          checked={s.strict}
          onChange={(e) => send("quality", 0, +e.target.checked)}
        />
        Vor jedem Schritt auf Freigabe warten
      </label>
      <p className="fine">
        {s.strict
          ? "Nur freigegebenes Material läuft."
          : "Ohne Verdacht wird auf Risiko weiterproduziert."}{" "}
        Späte Beanstandungen sperren auch Folgeprodukte bis zum Ende der
        Nacharbeit. Versand immer erst nach vollständiger Freigabe.
      </p>
      {s.lab.map((id, i) => (
        <div key={id}>
          <h3>
            {i < slots
              ? "Im Labor · " + duration(s.lots[id].test)
              : "Wartet · Platz " + (i + 1 - slots)}{" "}
            · {qa[s.lots[id].qa]}
          </h3>
          <Material l={s.lots[id]} s={s} send={send} />
          {i > slots && s.time < week && (
            <button className="minor" onClick={() => send("lab", id)}>
              {lotName(s.lots[id])} als Nächstes prüfen
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export function Results({ s }: { s: State }) {
  const done = s.time === week;

  const utilized = s.machines.reduce((n, m) => n + m.running, 0);
  const ideal = s.machines.reduce(
    (n, m) => n + m.ideal + (m.job?.work ?? 0),
    0,
  );
  const occupancy = utilized / (8 * (s.time || 1));
  const performance = ideal / (utilized || 1);
  const tested = s.lots.filter(
    (l) => l.created > 0 && (l.qa === "ok" || l.qa === "rework"),
  ).length;
  const quality = tested ? 1 - s.reworked / tested : null;
  const sold = s.cfg.products.reduce(
    (n, p, i) => n + (yieldCount(s, i) * p.slit * p.metres) / 1000,
    0,
  );

  return (
    <section className="panel wide">
      <div className="code">
        <Boxes size={16} /> {done ? "Wochenbilanz" : "Kennzahlen"}
      </div>
      <h2>
        {done
          ? s.mode === 1
            ? "Versuch beendet"
            : success(s)
              ? "Lean. Ihr bleibt!"
              : "Leave. Satz und Sieg für Ralf."
          : "Werk 07"}
      </h2>
      {done && s.mode !== 1 && (
        <>
          <Finale won={success(s)} />
          <p>
            {success(s)
              ? "Der Kunstrasen fährt zurück. Holger ist jetzt Lean Manager und hat als Erstes den Posten eingespart."
              : onTime(s) < 3
                ? "Nicht alle Aufträge sind pünktlich raus. Der einzige Auftrag für Montag ist eine weiße Linie in der Mitte der Halle."
                : s.mood < 40
                  ? "Die Ware ist raus. Das Team auch. Holger trainiert jetzt die Betriebsmannschaft."
                  : "Das Controlling hat nachgerechnet. Leider zweimal."}
          </p>
        </>
      )}
      <dl>
        <div>
          <dt>OTIF · pünktlich und vollständig</dt>
          <dd>{onTime(s)} / 3</dd>
        </div>
        <div>
          <dt>Ausgelieferte Slit Tapes</dt>
          <dd>{num(names.reduce((n, _, i) => n + yieldCount(s, i), 0))}</dd>
        </div>
        <div>
          <dt>Verkaufte Fläche</dt>
          <dd>{num(sold)} m²</dd>
        </div>
        <div>
          <dt>Kosten je verkauftem m²</dt>
          <dd>{sold ? num(cost(s) / sold, 2) + " €" : "–"}</dd>
        </div>
        <div>
          <dt>Umsatz</dt>
          <dd>{money(s.sales)}</dd>
        </div>
        <div>
          <dt>Simulierte Kosten</dt>
          <dd>{money(cost(s))}</dd>
        </div>
        <div>
          <dt>Saldo</dt>
          <dd>{money(s.sales - cost(s))}</dd>
        </div>
        <div>
          <dt>Teamlaune</dt>
          <dd>{s.mood} / 100</dd>
        </div>
        <div>
          <dt>Spitzenbestand WIP</dt>
          <dd>{s.peak} Posten</dd>
        </div>
        <div>
          <dt>Outlife abgelaufen</dt>
          <dd>{s.expired} Posten</dd>
        </div>
        <div>
          <dt>Harzreste unter Rollengröße</dt>
          <dd>{num(s.lost, 1)} kg</dd>
        </div>
        <div>
          <dt>Rüstzeit gesamt</dt>
          <dd>{duration(s.machines.reduce((n, m) => n + m.cleaning, 0))}</dd>
        </div>
        <div>
          <dt>Maschinenlaufzeit</dt>
          <dd>{num(100 * occupancy, 1)} %</dd>
        </div>
        <div>
          <dt>Leistung relativ zum Soll</dt>
          <dd>{num(100 * performance, 1)} %</dd>
        </div>
        <div>
          <dt>Erstprüfung bestanden</dt>
          <dd>{quality === null ? "–" : num(100 * quality, 1) + " %"}</dd>
        </div>
        <div>
          <dt>OEE-Schätzung</dt>
          <dd>
            {quality === null
              ? "–"
              : num(100 * occupancy * performance * quality, 1) + " %"}
          </dd>
        </div>
        <div>
          <dt>Spielpunkte</dt>
          <dd>{num(score(s))}</dd>
        </div>
      </dl>
      <p className="fine">
        Der Saldo enthält Material, Personal, Nacharbeit, Entsorgung,
        Terminabzüge und Funkentscheidungen. Die Laufzeit bezieht sich auf alle
        acht Anlagen, einschließlich der Zeiten ohne Auftrag. Die OEE-Schätzung
        multipliziert diesen Laufzeitanteil mit der Leistung und dem Anteil
        bestandener Erstprüfungen aller Stufen. Offene Proben zählen erst nach
        dem Befund.
      </p>
    </section>
  );
}

export function Incoming({ s, send }: Props) {
  const call = calls[s.decisions.length];
  return (
    <>
      <div className="code">
        <Radio size={16} /> Werksfunk · {when(s.time)}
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
      <p className="small">
        {money(s.sales - cost(s))} · Laune {s.mood} / 100 · Zeit angehalten
      </p>
      {call.options.map((o, i) => (
        <button
          className="option"
          key={o.label}
          onClick={() => send("answer", i)}
        >
          <span>
            <b>{o.label}</b>
            <small>{o.effect}</small>
          </span>
          <ArrowRight size={18} />
        </button>
      ))}
    </>
  );
}
export function Diary({ s }: { s: State }) {
  return (
    <>
      <div className="code">
        <Timer size={15} /> Schichtbuch
      </div>
      <h2>Übergabe</h2>
      {s.log.map((a, i) => (
        <div className="entry" key={i}>
          <h3>{when(a.time)}</h3>
          <p>{a.text}</p>
        </div>
      ))}
    </>
  );
}
export function Rules() {
  return (
    <>
      <div className="code">
        <Check size={16} /> Spielregeln
      </div>
      <h2>Rettet Werk 07</h2>
      <p>
        Von Montag 06 Uhr bis nächsten Montag 06 Uhr laufen 21 Schichten. Für
        den Sieg müssen alle drei Aufträge pünktlich raus, der Saldo mindestens
        0 € und die Laune mindestens 40 sein. Unter 40 sinkt das Linientempo um
        10 %.
      </p>
      <h3>Erste Schritte</h3>
      <p>
        Starte die Woche. Die Disposition plant nach Liefertermin. Unter
        Aufträge kannst du vorziehen. Tippe auf eine Maschine, um Folgeaufträge
        zuzuweisen, oder nutze WIP zum Einfrieren und Auftauen. Jedes Los darf
        nur eine Film Line versorgen.
      </p>
      <h3>Vom Harz zur Rolle</h3>
      <p>
        Ein Batch geht zuerst ins Kühlhaus. Die Film Line schmilzt das Harz und
        beschichtet damit Papier. Auf der Tape Line durchtränkt das Harz aus
        Ober- und Unterfilm die Fasern dazwischen. Die kürzere Outlife gilt
        weiter. Der Slitter teilt die Mutterrolle abzüglich Randbeschnitt. Faser
        und Papier werden als verfügbar angenommen.
      </p>
      <h3>Zeit und Labor</h3>
      <p>
        Außerhalb des Freezers läuft die Uhr ab Batchende. Auftauen zählt gemäß
        Werksetup. Beim Verfall wird ausgesondert. Proben durchlaufen nach jeder
        Stufe das Labor, Verdachtsfälle und Reklamationen sperren die betroffene
        Kette. Nacharbeit und Freigabe erfolgen automatisch.
      </p>
      <h3>Wettbewerb</h3>
      <p>
        Die Challenge hat feste Werte. Punkte gibt es für den Saldo geteilt
        durch 100, je 1.000 für pünktliche Aufträge und 10 pro Launepunkt. Je
        Posten im Spitzenbestand gehen 10 Punkte ab. Die Sandbox läuft ohne
        Funksprüche. Alle Werte sind Spielannahmen.
      </p>
    </>
  );
}
