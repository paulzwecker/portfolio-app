import { ArrowLeft } from "lucide-react";
import localFont from "next/font/local";
import Link from "next/link";
import { ThemeSelector } from "@/components/app/theme-selector";
import hub from "../hub/hub.module.css";
import styles from "./lab.module.css";

const dmSans = localFont({
  src: "../hub/fonts/dm-sans.woff2",
  weight: "100 1000",
});
const instrumentSerif = localFont({
  src: "../hub/fonts/instrument-serif-italic.woff2",
  weight: "400",
  style: "italic",
  adjustFontFallback: "Times New Roman",
});

export const labPage = `${hub.hub} ${dmSans.className} ${styles.lab}`;

export function Masthead({ twin = false }) {
  return (
    <>
      <div className={styles.top}>
        <Link href={twin ? "/lean-lab" : "/"}>
          <ArrowLeft size={18} aria-hidden="true" />
          {twin ? "Lean Lab" : "App Hub"}
        </Link>
        <div className={hub.account}>
          <ThemeSelector />
        </div>
      </div>
      <h1 className={styles.title}>
        {twin ? "Factory" : "Lean"}{" "}
        <em className={instrumentSerif.className}>{twin ? "Twin" : "Lab"}</em>
      </h1>
    </>
  );
}
