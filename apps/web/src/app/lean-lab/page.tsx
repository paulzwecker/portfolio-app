import Image from "next/image";
import { linkPreview } from "@/lib/app-metadata";
import factory from "../hub/factory.webp";
import { LabApps } from "./lab-apps";
import { labPage, Masthead } from "./masthead";
import styles from "./lab.module.css";

export const metadata = linkPreview(
  "lean-or-leave",
  "Lean Lab · Personal Universe",
  "Run a factory in Lean or Leave or build a digital twin and test production decisions in Factory Twin.",
);

export default function LeanLab() {
  return (
    <div className={labPage}>
      <header className={styles.sky}>
        <Image
          src={factory}
          alt=""
          className={styles.panorama}
          unoptimized
          preload
        />
        <div className={styles.frame}>
          <Masthead />
          <p>
            Take charge of a factory or build a digital twin to test your ideas.
          </p>
        </div>
      </header>
      <main className={styles.frame}>
        <LabApps />
      </main>
    </div>
  );
}
