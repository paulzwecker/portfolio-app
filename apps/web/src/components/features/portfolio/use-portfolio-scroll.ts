"use client";

import { useEffect, type RefObject } from "react";
import {
  readPortfolioSession,
  writePortfolioSession,
} from "./portfolio-session";

export function usePortfolioScroll(
  frame: RefObject<HTMLDivElement | null>,
  portfolioId: string,
  section: string,
  hash: string,
  ready: boolean,
) {
  useEffect(() => {
    const root = frame.current;
    if (!ready || !root) return;
    const deepLink = [
      "#holdings-confirmation",
      "#portfolio-rank-heading",
      "#portfolio-performance",
      "#shared-exposures",
    ].includes(hash);
    if (deepLink) return;
    const pane = ["#decision-opportunity", "#decision-execution"].includes(hash)
      ? hash.slice(1)
      : section;
    const key = `portfolio:scroll:${portfolioId}:${pane}`;
    const path = location.pathname + location.search + hash;
    const isCurrent = () =>
      path === location.pathname + location.search + location.hash;
    const saved = Number(readPortfolioSession(key));
    let restoring = Number.isFinite(saved) && saved > 0;
    const observer = new ResizeObserver(restore);

    function restore() {
      if (!restoring || !isCurrent()) return;
      const scroller = document.scrollingElement;
      if (!scroller || scroller.scrollHeight - scroller.clientHeight < saved)
        return;
      restoring = false;
      observer.disconnect();
      window.scrollTo({ top: saved, behavior: "instant" });
    }

    function record() {
      if (!restoring && isCurrent())
        writePortfolioSession(key, String(window.scrollY), false);
    }

    function stopRestoring() {
      if (!restoring) return;
      restoring = false;
      observer.disconnect();
    }

    // The target may be below the temporary loading state of a remounted tab.
    if (restoring) observer.observe(root);
    const request = requestAnimationFrame(restore);
    // A tab click can change the URL before the browser delivers its next scroll event.
    // Capture the departing position while this section still owns the URL.
    const tabs = root.querySelector("[data-portfolio-tabs]");
    tabs?.addEventListener("click", record, true);
    window.addEventListener("scroll", record, { passive: true });
    window.addEventListener("wheel", stopRestoring, { passive: true });
    window.addEventListener("touchstart", stopRestoring, { passive: true });
    window.addEventListener("keydown", stopRestoring);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(request);
      tabs?.removeEventListener("click", record, true);
      window.removeEventListener("scroll", record);
      window.removeEventListener("wheel", stopRestoring);
      window.removeEventListener("touchstart", stopRestoring);
      window.removeEventListener("keydown", stopRestoring);
    };
  }, [frame, portfolioId, section, hash, ready]);
}
