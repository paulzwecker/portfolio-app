import { useMemo, useState } from "react";
import { ArrowRight, CalendarRange, ChartNoAxesCombined } from "lucide-react";
import {
  baselineV7Study,
  forecastLoad,
  forecastWeeks,
  referenceWeek,
} from "./baseline-v7";
import type { Site } from "./model";
import type { WeekStudy } from "./week-study";
import "./baseline-v7.css";

const format = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 })
  .format;
const percent = (value: number) => format(value) + " %";
const hours = (minutes: number) => format(minutes / 60) + " h";
const delta = (value: number) => (value > 0 ? "+" : "") + format(value);

const experiments = [
  { label: "Baseline", options: {} },
  { label: "+1 relief operator", options: { crewBonus: 1 } },
  { label: "+2 relief operators", options: { crewBonus: 2 } },
  { label: "1 vehicle", options: { vehicles: 1 } },
  {
    label: "24/7",
    options: { production24: true, logistics24: true, lab24: true },
  },
];

type Props = { site?: Site; onExplore?: (study: WeekStudy) => void };
function attempt<T>(calculate: () => T) {
  try {
    return { data: calculate() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Check the plant data." };
  }
}

function BaseWeek({
  study,
  onExplore,
}: {
  study: WeekStudy;
  onExplore?: Props["onExplore"];
}) {
  const [test, choose] = useState(0);
  const base = useMemo(() => attempt(() => referenceWeek(study)), [study]);
  const scenario = useMemo(
    () => ({
      ...study,
      options: { ...study.options, ...experiments[test].options },
    }),
    [study, test],
  );
  const trial = useMemo(
    () => (test === 0 ? base : attempt(() => referenceWeek(scenario))),
    [base, scenario, test],
  );
  const current = trial.data;
  if (!base.data)
    return (
      <p className="ww-alert" role="alert">
        {base.error}
      </p>
    );
  return (
    <section className="ww-card" aria-label="Baseline week">
      <h3>
        <CalendarRange size={17} /> Reference week
      </h3>
      <p>
        {base.data.orders} orders · {base.data.lots} lots · synthetic demand.
        Each scenario uses the same orders and due dates.
      </p>
      <div
        role="group"
        aria-label="Compare weekly scenarios"
        className="bv7-switch"
      >
        {experiments.map(({ label }, i) => (
          <button
            type="button"
            key={label}
            onClick={() => choose(i)}
            aria-pressed={test === i}
          >
            {label}
          </button>
        ))}
      </div>
      {!current ? (
        <div role="alert">{trial.error}</div>
      ) : (
        <>
          <dl className="bv7-stats" aria-live="polite">
            <div>
              <dt>OTIF · release</dt>
              <dd>{percent(current.otif)}</dd>
              <small>
                {current.onTime} of {current.orders} on time
              </small>
            </div>
            <div>
              <dt>Released area</dt>
              <dd>{format(current.area)} m²</dd>
              <small>Slit Tapes</small>
            </div>
            {current.lines
              .filter((line) => line.id === "F2" || line.id === "T2")
              .map((line) => (
                <div key={line.id}>
                  <dt>Estimated OEE · {line.id}</dt>
                  <dd>{percent(line.percent)}</dd>
                  <small>
                    {hours(line.ideal)} of {hours(line.planned)}
                  </small>
                </div>
              ))}
          </dl>
          {test > 0 && (
            <div className="bv7-impact" role="status">
              Change from baseline &nbsp;{" "}
              {delta(current.onTime - base.data.onTime)} orders on time ·{" "}
              {delta(current.area - base.data.area)} m²
            </div>
          )}
          <p>
            {scenario.options.vehicles === 1 ? "One vehicle" : "Two vehicles"}{" "}
            for cold storage and shipping ·{" "}
            {scenario.options.crewBonus > 0
              ? scenario.options.crewBonus + " extra staff per shift"
              : "regular staffing"}{" "}
            ·{" "}
            {scenario.options.production24
              ? "all services run continuously"
              : "weekend break except for mixers"}
            .
          </p>
          <div className="bv7-wait" role="status">
            <b>Waiting for staff</b>
            <span>
              {test > 0 &&
                "Baseline " + format(base.data.staffWait) + " min → "}
              {format(current.staffWait)} min
            </span>
          </div>
          <p>
            The total counts each waiting activity separately. Sampling requires
            staff. Changeover times use planned staffing.
          </p>
          {onExplore && (
            <button
              type="button"
              className="bv7-open"
              onClick={() => onExplore(scenario)}
            >
              Explore week <ArrowRight size={15} />
            </button>
          )}
          <details>
            <summary>How are OTIF and OEE calculated?</summary>
            <p>
              The week starts Monday at 06:00 with no lots in progress. Mixers
              run full batches, targeting four lots per campaign. Orders are due
              96 hours after production release or at the end of the week,
              whichever comes first. On-time in-full (OTIF) counts complete
              orders within ±10% of the target quantity. The deadline applies to
              release for slit tapes and handoff to shipping for resin. Customer
              arrival time is unknown.
            </p>
            <p>
              Each released roll contributes ideal minutes based on its length
              and recipe speed. The film line counts both film sides separately.
              Dividing the sum by scheduled operating time gives an estimate of
              overall equipment effectiveness (OEE). Release serves as a proxy
              for quality. A longer operating window can lower the percentage
              even if released output stays the same.
            </p>
            <div className="ww-grid">
              <table>
                <thead>
                  <tr>
                    <th>Line</th>
                    <th>Released metres</th>
                    <th>Ideal time</th>
                    <th>OEE</th>
                  </tr>
                </thead>
                <tbody>
                  {current.lines.map((line) => (
                    <tr key={line.id}>
                      <th scope="row">{line.id}</th>
                      <td>{format(line.metres)}</td>
                      <td>{hours(line.ideal)}</td>
                      <td>{percent(line.percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function LoadPlan({ site }: { site: Site }) {
  const [moved, move] = useState(0);
  const { data: rows, error } = useMemo(
    () => attempt(() => forecastLoad(site, moved)),
    [site, moved],
  );
  const top = rows?.[0];
  const scale = Math.max(110, Math.ceil((top?.percent ?? 0) / 10) * 10);
  return (
    <section className="ww-card" aria-label="Next year’s capacity plan">
      <h3>
        <ChartNoAxesCombined size={17} /> Next year’s bookings
      </h3>
      <p>
        The baseline product mix plus six H2 lots and one H3 lot per week on M2.
        Experiments with the reference week leave this plan unchanged.
      </p>
      <label className="bv7-move">
        Move H2 lots from M2 to M1
        <select
          value={moved}
          onChange={(e) => move(Number(e.currentTarget.value))}
        >
          {Array.from({ length: 7 }, (_, i) => (
            <option value={i} key={i}>
              {i === 0
                ? "No transfer"
                : i === 1
                  ? "1 lot per week"
                  : i + " lots per week"}
            </option>
          ))}
        </select>
      </label>
      {!rows || !top ? (
        <div role="alert">{error}</div>
      ) : (
        <>
          <div role="status" className="bv7-impact" data-over={top.gap > 0}>
            <strong>
              {top.id} · {percent(top.percent)}
            </strong>
            <span>
              {hours(Math.abs(top.gap))} {top.gap > 0 ? "short" : "free"} in{" "}
              {forecastWeeks} weeks
            </span>
          </div>
          <div className="bv7-load">
            <div className="bv7-row bv7-scale" aria-hidden="true">
              <span />
              <div>
                <span style={{ left: 10000 / scale + "%" }}>100 %</span>
              </div>
              <span>Demand</span>
            </div>
            {rows.map((r) => (
              <div className="bv7-row" key={r.id} data-over={r.gap > 0}>
                <b>{r.id}</b>
                <div className="bv7-track" aria-hidden="true">
                  <div style={{ width: (r.percent * 100) / scale + "%" }} />
                  <i style={{ left: 10000 / scale + "%" }} />
                </div>
                <span>{percent(r.percent)}</span>
              </div>
            ))}
          </div>
          <p>
            {top.id} needs {hours(top.work)} for {format(top.cycles)}{" "}
            {top.id.startsWith("M") ? "batches" : "runs"} and {hours(top.setup)}{" "}
            for changeovers. Available time is {hours(top.capacity)}.
          </p>
          <details>
            <summary>Capacity calculation and limits</summary>
            <p>
              The plan repeats weekly demand, including the additional lots,{" "}
              {forecastWeeks}×. Changeovers between weeks count. Each week
              groups lots by resin. Mixers have 168 hours a week and lines have
              144. Demand above 100% exceeds available capacity.
            </p>
            <p>
              Only H2-A Carbon with the same order quantity and an approved
              route can switch mixers. The film line and downstream stages stay
              the same. This calculation checks machine hours. Queues, staffing,
              service schedules and disruptions can further limit output.
            </p>
            <div className="ww-grid">
              <table>
                <thead>
                  <tr>
                    <th>Equipment</th>
                    <th>Recipe</th>
                    <th>Changeovers</th>
                    <th>Capacity</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{r.id}</th>
                      <td>{hours(r.work)}</td>
                      <td>{hours(r.setup)}</td>
                      <td>{hours(r.capacity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

export function BaselineV7({ site, onExplore }: Props) {
  const { data: study, error } = useMemo(
    () => attempt(() => baselineV7Study(site)),
    [site],
  );
  if (!study)
    return (
      <div role="alert" className="ww-alert">
        {error}
      </div>
    );
  return (
    <div className="bv7">
      <BaseWeek study={study} onExplore={onExplore} />
      <LoadPlan site={study.site} />
      <span className="bv7-context">
        Model run with example orders. The weekly schedule and capacity
        calculation run separately from the detailed function block preview.
      </span>
    </div>
  );
}
