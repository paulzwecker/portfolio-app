"use client";

import Image from "next/image";
import { ArrowUpRight, Boxes, Gamepad2 } from "lucide-react";
import { useRef, useState } from "react";
import { AppPreview, type LabApp } from "../hub/app-preview";
import hub from "../hub/hub.module.css";
import styles from "./lab.module.css";

const apps = [
  {
    id: "game",
    name: "Lean or Leave",
    icon: Gamepad2,
    category: "Strategy game",
    image: { src: "/lean-lab/game.svg", width: 800, height: 420 },
    summary: "Deliver three orders in seven days to save the factory.",
    description:
      "Your factory could become a padel court. You have 21 shifts to prove it can deliver. Pick the next order, keep two lines moving and make every changeover count.",
    detail: "Owner sign-in",
    action: "Play Lean or Leave",
    href: "/lean-lab/lean-or-leave",
  },
  {
    id: "twin",
    name: "Factory Twin",
    icon: Boxes,
    category: "Simulation",
    image: { src: "/lean-lab/twin.svg", width: 800, height: 420 },
    summary: "Model your plant and see where bottlenecks move.",
    description:
      "Would a bigger crew get more orders out on time? Build a model of the plant, connect machines and people, then replay a week with different decisions. Try the example in your browser.",
    detail: "Open to everyone",
    action: "Explore Factory Twin",
    href: "/lean-lab/factory-twin",
  },
] as const satisfies readonly (LabApp & {
  summary: string;
  detail: string;
  href: string;
})[];

function LabCard({ app }: { app: (typeof apps)[number] }) {
  const [preview, setPreview] = useState(false);
  const cover = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const Icon = app.icon;
  return (
    <li className={styles[app.id]}>
      <div className={hub.card}>
        <div className={hub.art} ref={cover}>
          <Image src={app.image} alt="" unoptimized />
        </div>
        <div className={styles.caption}>
          <span>
            <Icon size={18} aria-hidden="true" />
            {app.category}
          </span>
          <h2>
            <button
              type="button"
              ref={trigger}
              className={hub.discover}
              aria-haspopup="dialog"
              aria-describedby={app.id + "-summary"}
              onClick={() => setPreview(true)}
            >
              {app.name}
            </button>
          </h2>
          <p id={app.id + "-summary"}>{app.summary}</p>
          <ArrowUpRight aria-hidden="true" className={styles.arrow} />
        </div>
      </div>
      {preview && (
        <AppPreview
          app={app}
          href={app.href}
          shared={false}
          detail={app.detail}
          cover={cover}
          onDismiss={() => {
            setPreview(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </li>
  );
}

export function LabApps() {
  return (
    <ul className={styles.apps}>
      {apps.map((app) => (
        <LabCard app={app} key={app.id} />
      ))}
    </ul>
  );
}
