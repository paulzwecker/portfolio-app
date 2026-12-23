"use client";
import { useEffect, useState } from "react";
import lab from "../lab.module.css";
import styles from "./twin.module.css";

export function ChapterLinks({
  chapters,
}: {
  chapters: { id: string; name: string }[];
}) {
  const [active, setActive] = useState("");
  useEffect(() => {
    // Anchor the highlight just below the sticky navigation, including tall mobile sections.
    const sections = chapters.map(({ id }) => document.getElementById(id)!);
    function sync() {
      const section = sections.findLast(
        (node) =>
          node.getBoundingClientRect().top <=
          Math.max(82, window.innerHeight * 0.24),
      );
      setActive(section?.id ?? "");
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [chapters]);
  return (
    <nav className={styles.index} aria-label="Factory Twin examples">
      <div className={lab.frame}>
        {chapters.map(({ id, name }, i) => (
          <a
            key={id}
            href={"#" + id}
            aria-current={active === id ? "location" : undefined}
          >
            <span aria-hidden="true">0{i + 1}</span> {name}
          </a>
        ))}
      </div>
    </nav>
  );
}
