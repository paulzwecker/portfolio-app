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
const pools = ["Mixers", "Film Lines", "Tape & Slitter"];
const locations = {
  cold: "Freezer",
  freezing: "To freezer",
  thaw: "Thawing",
  transport: "In transit",
  ready: "Ready",
  used: "Used",
  scrap: "Expired",
  shipped: "Shipped",
};
const qa = {
  open: "Test pending",
  blocked: "Suspect",
  ok: "Cleared",
  rework: "Rework",
};
const label = (l: Lot) =>
  ["Resin", l.side ? "Bottom film" : "Top film", "Master roll", "Slit tapes"][
    l.stage
  ];
const amount = (l: Lot) =>
  num(l.qty, 2) + (l.stage === 0 ? " kg" : l.stage === 3 ? " rolls" : " m");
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
    <section className="machines" aria-label="Production lines">
      {[0, 1].map((i) => {
        const machines = stages.map((_, k) => s.machines[2 * k + i]);
        return (
          <div key={i} className="machine" data-wide={i === 1}>
            <div className="line-title">
              <strong>
                <i className="lamp" /> Line {i + 1}
              </strong>
              <span className="lot">
                {" "}
                {machines[2].job ? names[machines[2].job!.product] : "Prepreg"}
              </span>
              <span className="output">{machines[3].done} cut</span>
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
                      {m.status === "Running" && j
                        ? k === 0
                          ? systems[s.cfg.products[j.product].resin]
                          : k === 1
                            ? j.side
                              ? "Bottom film"
                              : "Top film"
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
        <Wrench size={15} /> Machine · {m.status}
      </div>
      <h2>{machine(i)}</h2>
      {j && p ? (
        <>
          <p>
            {names[j.product]} · {systems[p.resin]} ·{" "}
            {
              [
                num(s.cfg.mixKg[i] ?? 0) + " kg per batch",
                (j.side ? "Bottom film" : "Top film") +
                  " · " +
                  num(p.metres * p.plies) +
                  " m · " +
                  num(kg(p, j.side), 1) +
                  " kg resin",
                num(p.metres) + " m · " + p.fibre + " g/m² fibre",
                lanes(p) + " tapes at " + num(p.slit, 2) + " mm",
              ][k]
            }
          </p>
          <dl>
            <div>
              <dt>Progress</dt>
              <dd>{num((100 * j.work) / j.total)} %</dd>
            </div>
            {j.clean > 0 && (
              <div>
                <dt>{j.deep ? "Resin change" : "Cleaning"}</dt>
                <dd>{Math.ceil(j.clean)} min left</dd>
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
              <dt>Assigned staff</dt>
              <dd>{m.staff}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p>
          {k === 0
            ? "Both mixers supply eligible film lines. Once a line takes resin from a batch, that batch stays with the line."
            : "Priority and remaining outlife determine which eligible batch runs next."}
        </p>
      )}
      {m.fault + m.stop > 0 && (
        <p className="notice">
          Downtime or repairs remaining · {duration(m.fault + m.stop)}
        </p>
      )}
      <label className="field pick">
        Next jobs
        <select
          disabled={s.time === week}
          value={m.pin}
          onChange={(e) => send("pin", i, +e.target.value)}
        >
          <option value="-1">Automatic by priority</option>
          {s.cfg.products.map((p, n) => (
            <option key={n} value={n} disabled={!qualifies(p, i)}>
              {names[n]}
              {!qualifies(p, i) ? " · ineligible" : ""}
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
        Use available operators for setup
      </label>
      <button
        className="go"
        disabled={s.time === week}
        onClick={() => send("pause", i, +!m.paused)}
      >
        {m.paused ? "Resume machine" : "Pause machine"}
        <ArrowRight />
      </button>
      <dl>
        <div>
          <dt>Lots completed</dt>
          <dd>{m.done}</dd>
        </div>
        <div>
          <dt>Production time</dt>
          <dd>{duration(m.running)}</dd>
        </div>
        <div>
          <dt>Setup</dt>
          <dd>{duration(m.cleaning)}</dd>
        </div>
        <div>
          <dt>Waiting for staff</dt>
          <dd>{duration(m.short)}</dd>
        </div>
        <div>
          <dt>Faults and stops</dt>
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
            {blocked ? "On hold" : l.busy ? "In progress" : locations[l.place]}
          </b>
          <small>
            {vehicle
              ? duration(l.until - s.time) + " left"
              : duration(l.life) + " Outlife"}
          </small>
        </span>
      </summary>
      <progress max={s.cfg.life * 60} value={Math.max(l.life, 0)} />
      <p>
        {qa[l.qa]} · {duration(l.life)} Outlife · {l.cycles}× refrozen
      </p>
      {l.line !== -1 && <p>Reserved for {machine(l.line)}</p>}
      {l.parents.length > 0 ? (
        <p>
          Made from {l.parents.map((n) => lotName(s.lots[n])).join(" + ")} ·
          Sources {l.sources.map((n) => lotName(s.lots[n])).join(" / ")}
        </p>
      ) : (
        <p>
          {l.created === 0
            ? "Cleared opening stock"
            : "Batch finished " + when(l.created)}
        </p>
      )}
      {affected.length > 0 && (
        <p>
          {affected.length} active downstream lots ·{" "}
          {affected.map((a) => lotName(a)).join(", ")}
        </p>
      )}
      {blocked && (
        <p className="warn">
          On hold pending review. Outlife continues to run down outside the
          freezer.
        </p>
      )}
      {l.place === "cold" && (
        <div className="row">
          <button
            disabled={locked || vehicle}
            onClick={() => send("stock", l.id, 0)}
          >
            {vehicle
              ? "Cooling · " + duration(l.until - s.time)
              : "Thaw · " + num(s.cfg.thaw, 1) + " h"}
          </button>
          <button disabled={locked} onClick={() => send("stock", l.id, 2)}>
            {l.hold ? "Allow automatic thaw" : "Keep frozen"}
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
          Freeze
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
      <h2>Material flow</h2>
      <p>
        {groups[1].length} frozen or on the way · {reserve(s)} slots reserved
        for mixers · {groups[2].length} at room temperature.
      </p>
      <label className="field pick">
        Storage policy
        <select
          disabled={s.time === week}
          value={s.auto}
          onChange={(e) => send("storage", +e.target.value)}
        >
          <option value={0}>Thaw on demand</option>
          <option value={1}>Pass film and tape straight through</option>
          <option value={2}>Only thaw on command</option>
        </select>
      </label>
      <p className="fine">
        {s.auto === 2
          ? "Select a frozen batch to thaw it."
          : "Automatic scheduling accounts for thaw and transport time. Rolls you freeze manually stay frozen until you release them."}
      </p>
      <div className="row filter">
        {["All", "Freezer", "Ambient", "Archive"].map((n, i) => (
          <button key={i} aria-pressed={i === filter} onClick={() => choose(i)}>
            {n}
          </button>
        ))}
      </div>
      {list.length === 0 && <p>No lots here yet.</p>}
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
        <Truck size={16} /> Shipping · {onTime(s)} / 3 on time
      </div>
      <h2>Order book</h2>
      <p>
        Available machines follow this order. Jobs already running will finish
        first.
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
                  ? "Overdue"
                  : qty === goal
                    ? "Delivered"
                    : when(p.due * 60)}
              </strong>
            </div>
            <progress max={goal} value={qty} />
            <p>
              {num(qty)} / {num(goal)} slit tapes · {s.shipping[i]} / {p.count}{" "}
              master rolls
            </p>
            <p>
              {p.web} mm → {lanes(p)} × {num(p.slit, 2)} mm · {p.metres} m
            </p>
            <p>
              {qty === goal || late ? "Due " + when(p.due * 60) + " · " : ""}
              {qty === goal
                ? "Delivered " + when(deliveredAt(s, i))
                : "Remaining " + num(goal - qty)}
            </p>
            <small>
              Eligible machines ·{" "}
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
                <ArrowUp size={15} /> Move up
              </button>
            )}
          </article>
        );
      })}
      <h3>
        <CalendarRange size={16} /> Machine timeline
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
        Readings every 30 minutes from 06:00 each day. Turquoise shows Atlas,
        orange Boreal and purple Comet. Yellow means setup, red means a stop or
        hold.
      </p>
    </section>
  );
}

export function Crew({ s, send }: Props) {
  const c = s.cfg;
  return (
    <section className="panel wide">
      <div className="code">
        <HardHat size={17} /> {shifts[startOf(Math.min(s.time, week - 1))]}{" "}
        shift
      </div>
      <h2>Staffing</h2>
      <p>
        Relief operators cover breaks and speed up changeovers. Each operator
        can only work on equipment they’re qualified to use.
      </p>
      {staffing(s).map((a, i) => (
        <div className="order" key={i}>
          <div>
            <b>{pools[i]}</b>
            <strong>
              {a.head} + {a.flex} relief
            </strong>
          </div>
          <p>
            {a.breaks} on break ·{" "}
            {s.machines
              .filter((m) => pool(m.id) === i)
              .reduce((n, m) => n + m.staff, 0)}{" "}
            assigned
          </p>
        </div>
      ))}
      <label className="field pick">
        Extra operator · {money(c.hourCost)}/h
        <select
          disabled={s.time === week}
          value={s.boost}
          onChange={(e) => send("crew", +e.target.value)}
        >
          <option value={-1}>None</option>
          {pools.map((p, j) => (
            <option key={j} value={j}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <h3>Output by shift</h3>
      <p>{shifts.map((n, i) => n + " " + c.shiftRate[i] + " %").join(" · ")}</p>
      <h3>Setup discipline · {s.discipline} %</h3>
      <p>
        The chance of completing external setup before the machine stops. Each
        extra operator increases setup speed by {c.assistRate}%, up to two per
        machine.
      </p>
      <h3>
        <Wrench size={15} /> Maintenance · {c.maintenance} on duty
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
            {machine(m.id)} · {m.fault} min · Prioritise
          </button>
        ))}
      {!s.machines.some((m) => m.fault > 0) && <p>No outstanding faults.</p>}
    </section>
  );
}
export function Lab({ s, send }: Props) {
  const slots = s.cfg.labStaff + s.extraLab;
  return (
    <section className="panel wide">
      <div className="code">
        <FlaskConical size={16} /> Quality
      </div>
      <h2>{s.lab.length} pending samples</h2>
      <p>
        {slots} Lab stations · {s.reworked} failed tests ·{" "}
        {current(s).filter((l) => held(s, l, s.strict)).length} active holds
      </p>
      <label className="toggle">
        <input
          type="checkbox"
          disabled={s.time === week}
          checked={s.strict}
          onChange={(e) => send("quality", 0, +e.target.checked)}
        />
        Wait for clearance before each step
      </label>
      <p className="fine">
        {s.strict
          ? "Only cleared material can proceed."
          : "Production continues at risk unless a lot is suspect."}{" "}
        A late failure puts downstream lots on hold until rework is complete.
        All stages must pass before shipping.
      </p>
      {s.lab.map((id, i) => (
        <div key={id}>
          <h3>
            {i < slots
              ? "In lab · " + duration(s.lots[id].test)
              : "Queue position " + (i + 1 - slots)}{" "}
            · {qa[s.lots[id].qa]}
          </h3>
          <Material l={s.lots[id]} s={s} send={send} />
          {i > slots && s.time < week && (
            <button className="minor" onClick={() => send("lab", id)}>
              Test {lotName(s.lots[id])} next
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
        <Boxes size={16} /> {done ? "Weekly results" : "Key figures"}
      </div>
      <h2>
        {done
          ? s.mode === 1
            ? "Experiment complete"
            : success(s)
              ? "Lean. You stay!"
              : "Leave. Game, set and match to Ralf."
          : "Plant 07"}
      </h2>
      {done && s.mode !== 1 && (
        <>
          <Finale won={success(s)} />
          <p>
            {success(s)
              ? "The turf is going back. Holger became Lean Manager and promptly eliminated his own position."
              : onTime(s) < 3
                ? "You missed a delivery deadline. The only job left for Monday is to paint a white line down the middle of the hall."
                : s.mood < 40
                  ? "The orders went out. So did the team. Holger now coaches the company padel squad."
                  : "Finance checked the numbers. Unfortunately, they checked twice."}
          </p>
        </>
      )}
      <dl>
        <div>
          <dt>OTIF · on time and in full</dt>
          <dd>{onTime(s)} / 3</dd>
        </div>
        <div>
          <dt>Slit tapes shipped</dt>
          <dd>{num(names.reduce((n, _, i) => n + yieldCount(s, i), 0))}</dd>
        </div>
        <div>
          <dt>Area sold</dt>
          <dd>{num(sold)} m²</dd>
        </div>
        <div>
          <dt>Cost per m² sold</dt>
          <dd>{sold ? num(cost(s) / sold, 2) + " €" : "–"}</dd>
        </div>
        <div>
          <dt>Revenue</dt>
          <dd>{money(s.sales)}</dd>
        </div>
        <div>
          <dt>Simulated costs</dt>
          <dd>{money(cost(s))}</dd>
        </div>
        <div>
          <dt>Balance</dt>
          <dd>{money(s.sales - cost(s))}</dd>
        </div>
        <div>
          <dt>Team morale</dt>
          <dd>{s.mood} / 100</dd>
        </div>
        <div>
          <dt>Peak WIP</dt>
          <dd>{s.peak} lots</dd>
        </div>
        <div>
          <dt>Expired</dt>
          <dd>{s.expired} lots</dd>
        </div>
        <div>
          <dt>Resin left below one roll</dt>
          <dd>{num(s.lost, 1)} kg</dd>
        </div>
        <div>
          <dt>Total setup time</dt>
          <dd>{duration(s.machines.reduce((n, m) => n + m.cleaning, 0))}</dd>
        </div>
        <div>
          <dt>Machine runtime</dt>
          <dd>{num(100 * occupancy, 1)} %</dd>
        </div>
        <div>
          <dt>Performance vs target</dt>
          <dd>{num(100 * performance, 1)} %</dd>
        </div>
        <div>
          <dt>First-pass yield</dt>
          <dd>{quality === null ? "–" : num(100 * quality, 1) + " %"}</dd>
        </div>
        <div>
          <dt>Estimated OEE</dt>
          <dd>
            {quality === null
              ? "–"
              : num(100 * occupancy * performance * quality, 1) + " %"}
          </dd>
        </div>
        <div>
          <dt>Score</dt>
          <dd>{num(score(s))}</dd>
        </div>
      </dl>
      <p className="fine">
        The balance includes materials, labour, rework, disposal, late fees and
        decisions made over the radio. Runtime covers all eight machines,
        including idle time between orders. Estimated OEE multiplies the share
        of time running by performance and first-pass yield across all stages.
        Pending tests count only once results arrive.
      </p>
    </section>
  );
}

export function Incoming({ s, send }: Props) {
  const call = calls[s.decisions.length];
  return (
    <>
      <div className="code">
        <Radio size={16} /> Plant radio · {when(s.time)}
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
        {money(s.sales - cost(s))} · Morale {s.mood} / 100 · Clock paused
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
        <Timer size={15} /> Shift log
      </div>
      <h2>Handover</h2>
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
        <Check size={16} /> How to play
      </div>
      <h2>Save Plant 07</h2>
      <p>
        You have 21 shifts from Monday at 06:00 to the same time next Monday.
        Ship all three orders on time, finish at break-even or better and keep
        morale at 40 or above. Below 40, the lines slow down by 10%.
      </p>
      <h3>First steps</h3>
      <p>
        Start the week. Jobs run in due date order. Use Orders to move one up,
        select a machine to assign its next jobs, or open WIP to freeze and thaw
        stock. Each resin batch can only feed one film line.
      </p>
      <h3>From resin to roll</h3>
      <p>
        Each batch goes into the freezer first. The film line melts the resin
        and coats the paper. On the tape line, resin from the top and bottom
        films soaks into the fibres between them. The shorter remaining outlife
        applies. The slitter trims the edges and cuts the master roll into
        tapes. Fibre and paper are always available.
      </p>
      <h3>Time and testing</h3>
      <p>
        Outlife is the time a lot can spend outside the freezer after
        production. Plant setup determines whether thawing counts. Expired lots
        become scrap. The lab tests samples after every stage. Suspect or failed
        lots put the affected chain on hold. Rework and clearance are automatic.
      </p>
      <h3>Scoring</h3>
      <p>
        Challenge uses fixed settings. Your score starts with your balance
        divided by 100. Add 1,000 per on-time order and 10 per morale point.
        Subtract 10 per lot at peak inventory. Sandbox skips radio calls. All
        figures are fictional.
      </p>
    </>
  );
}
