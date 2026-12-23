"use client";
import { useThemeSync } from "@/components/app/theme-selector";
import { useEffect, useState } from "react";
import { isToken } from "../site-builder/project-model";
import { parseDemo, type Demo } from "../site-builder/project-demo";
import { DemoView } from "../site-builder/project-demo-view";

export function PublishedDemo() {
  useThemeSync();
  const [demo, set] = useState<Demo | null>();
  useEffect(() => {
    let current = 0;
    async function load() {
      const seq = ++current;
      set(undefined);
      try {
        const token = location.hash.slice(1);
        if (!isToken(token)) throw Error();
        const response = await fetch("/api/lean-or-leave/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          referrerPolicy: "same-origin",
        });
        if (!response.ok) throw Error();
        const view = parseDemo(await response.json());
        if (seq === current) set(view);
      } catch {
        if (seq === current) set(null);
      }
    }
    void load();
    window.addEventListener("hashchange", load);
    window.addEventListener("pageshow", load);
    return () => {
      current++;
      window.removeEventListener("hashchange", load);
      window.removeEventListener("pageshow", load);
    };
  }, []);
  return (
    <main className="ld-page">
      {demo ? (
        <DemoView demo={demo} />
      ) : (
        <p role="status">
          {demo === null
            ? "This study is unavailable. Check the link or ask the owner to share it again."
            : "Loading plant study…"}
        </p>
      )}
    </main>
  );
}
