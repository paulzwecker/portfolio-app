"use client";

import { SunMoon } from "lucide-react";
import { useEffect, useRef } from "react";

const storageKey = "personal-universe-theme";
type Theme = "system" | "light" | "dark";

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

function applyTheme(theme: Theme, darkSystem: boolean) {
  document.documentElement.dataset.theme =
    theme === "system" ? (darkSystem ? "dark" : "light") : theme;
}

// Full-screen tools can follow the same preference without rendering a second picker.
export function useThemeSync() {
  const select = useRef<HTMLSelectElement>(null);
  const selectedRef = useRef<Theme>("system");
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const theme = readTheme();
      selectedRef.current = theme;
      if (select.current) select.current.value = theme;
      applyTheme(theme, media.matches);
    };
    sync();
    const syncSystem = () => applyTheme(selectedRef.current, media.matches);
    media.addEventListener("change", syncSystem);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", syncSystem);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function choose(theme: Theme) {
    selectedRef.current = theme;
    try {
      if (theme === "system") localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, theme);
    } catch {
      // The selected appearance still applies to this page without storage.
    }
    applyTheme(
      theme,
      window.matchMedia("(prefers-color-scheme: dark)").matches,
    );
  }
  function toggleTheme() {
    choose(
      document.documentElement.dataset.theme === "dark" ? "light" : "dark",
    );
  }
  return { select, choose, toggleTheme };
}

export function ThemeSelector() {
  const { select, choose } = useThemeSync();
  return (
    <label className="relative flex shrink-0 items-center rounded-lg border bg-card text-foreground focus-within:ring-2 focus-within:ring-ring">
      <SunMoon
        aria-hidden="true"
        className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
      />
      <select
        ref={select}
        aria-label="Appearance"
        defaultValue="system"
        className="size-10 cursor-pointer appearance-none rounded-lg pl-9 text-transparent sm:h-10 sm:w-auto sm:appearance-auto sm:pr-2 sm:text-xs sm:text-foreground [&_option]:bg-card [&_option]:text-foreground"
        onChange={(event) => choose(event.currentTarget.value as Theme)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
