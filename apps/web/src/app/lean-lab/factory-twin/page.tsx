import Link from "next/link";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { linkPreview } from "@/lib/app-metadata";
import {
  baselineV7Study,
  forecastLoad,
} from "../../lean-or-leave/site-builder/baseline-v7";
import { labPage, Masthead } from "../masthead";
import lab from "../lab.module.css";
import { ChapterLinks } from "./chapter-links";
import { Campus } from "./campus";
import { CapacityTrial, MapTrial, ProcessTrial } from "./experiments";
import { FilmTrial } from "./film-trial";
import { MixerTrial } from "./mixer-trial";
import styles from "./twin.module.css";

export const metadata = linkPreview(
  "lean-or-leave",
  "Factory Twin · Lean Lab",
  "Explore a working factory model. Change roll lengths, move machines and test staffing decisions before you change the production plan.",
  "/lean-lab/factory-twin",
);

const plant = "/lean-lab/factory-twin/plant";
const { site } = baselineV7Study();
const loads = Array.from({ length: 7 }, (_, moved) => {
  const machines = forecastLoad(site, moved);
  return {
    m1: machines.find((a) => a.id === "M1")!.percent,
    m2: machines.find((a) => a.id === "M2")!.percent,
  };
});

const chapters = [
  {
    id: "simulation",
    name: "Simulation",
    title: "Can longer rolls slow the tape line?",
    description:
      "Longer paper rolls mean fewer stops on the film line. But the tape line needs both a top and a bottom roll. How long will it wait for the next pair?",
    hint: "Try 2,000 m, then narrow the time spread. Compare the averages across 128 simulated shifts.",
    link: "Open the plant baseline",
    target: "#baseline",
    trial: <FilmTrial />,
  },
  {
    id: "map",
    name: "Plant map",
    title: "Give each roll a shorter trip.",
    description:
      "Drag the film line closer to the mixer and the tape line. This floor plan measures travel along the grid, with 10 metres per square.",
    hint: "Try moving F2 between M2 and T2.",
    trial: <MapTrial />,
  },
  {
    id: "equipment",
    name: "Equipment",
    title: "Where will the bottleneck move?",
    description:
      "Mixer 2 is overbooked. Both mixers can make H2 resin. Move weekly lots to Mixer 1 and see how much capacity each machine has left.",
    hint: "This 52-week plan includes changeovers. It assumes no breakdowns or staff delays.",
    trial: <CapacityTrial runs={loads} />,
  },
  {
    id: "people",
    name: "People",
    title: "Put the right skills on shift.",
    description:
      "An operator can set up the mixer while a second prepares the material. Some recipes also need the oven. Watch which task sets the start time.",
    hint: "Add a third operator, then switch to the direct recipe.",
    trial: <MixerTrial />,
  },
  {
    id: "processes",
    name: "Processes",
    title: "Follow a batch through a decision.",
    description:
      "Connect work, messages and decisions in one process. A lab result determines whether this resin batch moves to coating or stays on hold.",
    hint: "Switch the result to Suspect. Open Test sample to see the steps inside the block.",
    link: "Explore function blocks",
    target: "#processes",
    trial: <ProcessTrial />,
  },
];
function OpenPlant() {
  return (
    <Link href={plant + "#guide"} prefetch={false} className={styles.cta}>
      Open The Plant <ArrowUpRight size={19} aria-hidden="true" />
    </Link>
  );
}
export default function FactoryTwinPage() {
  return (
    <main className={labPage}>
      <header className={styles.hero}>
        <div className={lab.frame}>
          <Masthead twin />
          <div className={styles.lead}>
            <div>
              <h1>
                Factory <em>Twin</em>
              </h1>
              <p>
                Build a digital model of your plant. See how one change ripples
                down the line.
              </p>
              <div className={styles.actions}>
                <OpenPlant />
                <a href="#simulation">
                  Try a scenario <ArrowDown size={17} aria-hidden="true" />
                </a>
              </div>
            </div>
            <Campus />
          </div>
        </div>
      </header>
      <ChapterLinks chapters={chapters.map(({ id, name }) => ({ id, name }))} />
      <div className={lab.frame}>
        {chapters.map(
          ({ id, name, title, description, hint, link, target, trial }, i) => (
            <section
              key={id}
              id={id}
              aria-labelledby={id + "-heading"}
              className={styles.chapter}
            >
              <div className={styles.copy}>
                <span className={styles.kicker}>
                  <b aria-hidden="true">0{i + 1}</b>
                  {name}
                </span>
                <h2 id={id + "-heading"}>{title}</h2>
                <p>{description}</p>
                <p className={styles.hint}>{hint}</p>
                {link && (
                  <Link href={plant + target} prefetch={false}>
                    {link} <ArrowUpRight size={17} aria-hidden="true" />
                  </Link>
                )}
              </div>
              <div className={styles.pane}>{trial}</div>
            </section>
          ),
        )}
        <section className={styles.invitation}>
          <div>
            <h2>Run your own experiment.</h2>
            <p>Explore the full plant. Guest changes stay in this tab.</p>
          </div>
          <OpenPlant />
        </section>
      </div>
    </main>
  );
}
