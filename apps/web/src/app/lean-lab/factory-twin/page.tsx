import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  ChevronRight,
  Flame,
  Forklift,
  HardHat,
} from "lucide-react";
import { linkPreview } from "@/lib/app-metadata";
import {
  baselineV7Study,
  forecastLoad,
  referenceWeek,
} from "../../lean-or-leave/site-builder/baseline-v7";
import { isMachine } from "../../lean-or-leave/site-builder/model";
import { labPage, Masthead } from "../masthead";
import lab from "../lab.module.css";
import { CapacityTrial, StaffingTrial } from "./experiments";
import styles from "./twin.module.css";

export const metadata = linkPreview(
  "lean-or-leave",
  "Factory Twin · Lean Lab",
  "Build a digital twin of your plant. Compare staffing, test capacity and see how a change affects production.",
  "/lean-lab/factory-twin",
);

const plant = "/lean-lab/factory-twin/plant";

// Keep the examples reproducible and independent of private drafts, the current
// publication and visitor edits. Only the displayed results go to the client.
const study = baselineV7Study();
const weeks = [0, 1, 2].map((crewBonus) => {
  const { staffWait, area, orders, onTime } = referenceWeek({
    ...study,
    options: { ...study.options, crewBonus },
  });
  return { staffWait, area, orders, onTime };
});
const loads = Array.from({ length: 7 }, (_, moved) => {
  const machines = forecastLoad(study.site, moved);
  return {
    m1: machines.find((a) => a.id === "M1")!.percent,
    m2: machines.find((a) => a.id === "M2")!.percent,
  };
});

function PlantMap() {
  const { width, height, assets } = study.site;
  return (
    <figure className={styles.map}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Sample plant layout with mixers at the top, two production lines in the middle and shipping at the bottom right."
      >
        {assets.map((asset) => {
          const { id, kind, x, y, width, height } = asset;
          const machine = isMachine(asset);
          return (
            <g key={id} data-kind={kind}>
              <rect
                x={x}
                y={y}
                width={width}
                height={height}
                rx={machine ? 6 : 3}
                fill={machine ? "#88f4e3" : "#438aa6"}
              />
              {machine && (
                <text
                  x={x + width / 2}
                  y={y + height / 2 + 7}
                  textAnchor="middle"
                >
                  {id}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        {width} × {height} m <span>Sample site</span>
      </figcaption>
    </figure>
  );
}

function Crew() {
  const changes = study.site.assets
    .find((a) => a.id === "M3")!
    .changeovers!.filter((c) => c.from === "H1" && c.to === "H2");
  return (
    <figure className={styles.experiment}>
      <figcaption>Mixer 3 · H1 to H2</figcaption>
      {changes.map(({ people, setup, cleaning }) => (
        <div key={people} className={styles.crew}>
          <div>
            <span>
              {Array.from({ length: people }, (_, i) => (
                <HardHat key={i} aria-hidden="true" size={23} />
              ))}
              {people} operators
            </span>
            <b>{setup + cleaning} min</b>
          </div>
          <div className={styles.track}>
            <div style={{ width: (100 * setup) / 150 + "%" }} />
            <div style={{ width: (100 * cleaning) / 150 + "%" }} />
          </div>
          <p>
            Setup {setup} min · Cleaning {cleaning} min
          </p>
        </div>
      ))}
    </figure>
  );
}

function Routing() {
  return (
    <figure className={styles.flow}>
      <figcaption>
        Resin production <ChevronRight size={16} /> Preparation{" "}
        <ChevronRight size={16} /> Preheating
      </figcaption>
      <b>Does the material need heat?</b>
      <div className={styles.branches}>
        <div>
          <small>Yes</small>
          <Flame aria-hidden="true" />
          Preheat in oven
        </div>
        <div>
          <small>No</small>
          <Forklift aria-hidden="true" />
          Deliver directly
        </div>
      </div>
      <b>Material ready at mixer</b>
    </figure>
  );
}

export default function FactoryTwinIntro() {
  return (
    <main className={labPage}>
      <header className={styles.hero}>
        <div className={lab.frame}>
          <Masthead twin />
          <p>
            Build a digital twin of your plant. Test a new shift or a different
            product mix before you change the production plan.
          </p>
          <div className={styles.actions}>
            <Link href={plant} prefetch={false} className={styles.cta}>
              Open The Plant <ArrowUpRight size={20} aria-hidden="true" />
            </Link>
            <a href="#simulation">
              Try a scenario <ArrowDown size={17} aria-hidden="true" />
            </a>
          </div>
          <Image
            className={styles.twin}
            src="/lean-lab/twin.svg"
            alt=""
            width={800}
            height={420}
            unoptimized
            preload
          />
        </div>
      </header>
      <div className={lab.frame}>
        <section id="simulation" className={styles.chapter}>
          <div>
            <span>Simulation</span>
            <h2>Would a bigger crew deliver more orders?</h2>
            <p>
              Replay a week of {weeks[0].orders} sample orders. Keep the due
              dates fixed and change the crew on every shift. Each activity
              waiting for staff adds minutes to the total.
            </p>
            <Link href={plant + "#baseline"} prefetch={false}>
              Open the baseline <ArrowUpRight size={18} />
            </Link>
          </div>
          <StaffingTrial runs={weeks} />
        </section>
        <section className={styles.chapter}>
          <div>
            <span>Plant map</span>
            <h2>Start with the floor.</h2>
            <p>
              Place buildings, machines and stores on the map. Group a whole
              line to move it together. Trace material routes between machines
              and model each operation in the process editor.
            </p>
          </div>
          <PlantMap />
        </section>
        <section className={styles.chapter}>
          <div>
            <span>Equipment &amp; materials</span>
            <h2>Where will the bottleneck move?</h2>
            <p>
              Link materials to recipes and approved machines. In this 52-week
              example, move H2 resin lots from Mixer 2 to Mixer 1. The load
              includes changeovers and excludes staff waits and breakdowns.
            </p>
          </div>
          <CapacityTrial runs={loads} />
        </section>
        <section className={styles.chapter}>
          <div>
            <span>People</span>
            <h2>Put the right skills on shift.</h2>
            <p>
              Assign operators by shift and qualification. A third operator can
              shorten a changeover on Mixer 3. Check the full week to see
              whether those minutes help the next order.
            </p>
          </div>
          <Crew />
        </section>
        <section className={styles.chapter}>
          <div>
            <span>Processes</span>
            <h2>One process, different routes.</h2>
            <p>
              Group tasks into reusable steps. Connect function blocks with
              material flows, messages and decisions. A recipe can send material
              through the oven or straight to the mixer.
            </p>
            <p>
              Preview states and transitions in detail, separately from the
              weekly simulation.
            </p>
            <Link href={plant + "#processes"} prefetch={false}>
              Explore function blocks <ArrowUpRight size={18} />
            </Link>
          </div>
          <Routing />
        </section>
        <section className={styles.invitation}>
          <h2>Try it in The Plant.</h2>
          <p>
            Guests can change the published model in this tab. Reload to start
            over. Only the owner can save and publish a new version.
          </p>
          <Link href={plant} prefetch={false} className={styles.cta}>
            Open The Plant <ArrowUpRight size={20} />
          </Link>
        </section>
      </div>
    </main>
  );
}
