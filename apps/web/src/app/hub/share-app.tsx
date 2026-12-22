"use client";

import { Check, Share2 } from "lucide-react";
import { useState } from "react";
import { publicOrigin, sharePaths } from "@/lib/app-links";
import type { HubApp } from "./apps";
import styles from "./app-preview.module.css";

export function ShareApp({ app }: { app: HubApp }) {
  const [feedback, setFeedback] = useState<"copied" | "manual" | null>(null);
  const url = publicOrigin + sharePaths[app.id];
  const label = "Share " + app.name;

  async function share() {
    setFeedback(null);
    if (navigator.share) {
      try {
        await navigator.share({ title: app.name, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.share}
        onClick={share}
        aria-label={label}
        title={label}
      >
        {feedback === "copied" ? (
          <Check aria-hidden="true" size={21} />
        ) : (
          <Share2 aria-hidden="true" size={20} />
        )}
      </button>
      <span className={styles.feedback} role="status">
        {feedback === "copied" && "Link copied"}
        {feedback === "manual" && (
          <label>
            Copy public link
            <input
              readOnly
              value={url}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
        )}
      </span>
    </>
  );
}
