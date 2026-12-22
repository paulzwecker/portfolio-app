"use client";

import { LayoutGrid, List } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./hub.module.css";

const storageKey = "personal-universe-app-view";

export function ViewSelector() {
  const list = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      if (list.current && localStorage.getItem(storageKey) === "list") {
        list.current.checked = true;
      }
    } catch {
      // The radio group still works when browser storage is disabled.
    }
  }, []);

  return (
    <fieldset className={styles.views}>
      <legend className="sr-only">App layout</legend>
      {(
        [
          ["Grid", LayoutGrid],
          ["List", List],
        ] as const
      ).map(([label, Icon]) => (
        <label key={label} title={`${label} view`}>
          <input
            ref={label === "List" ? list : undefined}
            className="sr-only"
            type="radio"
            name="app-view"
            value={label.toLowerCase()}
            aria-label={`${label} view`}
            defaultChecked={label === "Grid"}
            // A restored selection also unchecks the other radio natively.
            // Listen for input so the first switch back is always recorded.
            onInput={(event) => {
              try {
                localStorage.setItem(storageKey, event.currentTarget.value);
              } catch {
                // Storage is optional.
              }
            }}
          />
          <Icon aria-hidden="true" size={18} />
        </label>
      ))}
    </fieldset>
  );
}
