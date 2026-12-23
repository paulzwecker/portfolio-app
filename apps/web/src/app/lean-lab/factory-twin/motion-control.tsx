"use client";
import { Pause, Play } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import s from "./campus.module.css";

const reduce = "(prefers-reduced-motion: reduce)";
function listen(update: () => void) {
  const q = matchMedia(reduce);
  q.addEventListener("change", update);
  return () => q.removeEventListener("change", update);
}
export function MotionControl() {
  const reduced = useSyncExternalStore(
    listen,
    () => matchMedia(reduce).matches,
    () => true,
  );
  const [paused, setPaused] = useState<boolean>();
  const still = paused ?? reduced;
  return (
    <button
      type="button"
      className={s.control}
      data-paused={still}
      aria-label={still ? "Play factory animation" : "Pause factory animation"}
      onClick={() => setPaused(!still)}
    >
      {still ? (
        <Play size={14} fill="currentColor" />
      ) : (
        <Pause size={14} fill="currentColor" />
      )}
      <span>
        01<span aria-hidden="true"> → </span>02
      </span>
    </button>
  );
}
