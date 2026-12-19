"use client";

import {
  useMemo,
  useState,
  useSyncExternalStore,
  type SetStateAction,
} from "react";

const change = "portfolio:session-change";
const fallback = new Map<string, string>();

export function readPortfolioSession(key: string) {
  try {
    return fallback.get(key) ?? sessionStorage.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

export function writePortfolioSession(
  key: string,
  value: string | null,
  notify = true,
) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
    fallback.delete(key);
  } catch {
    if (value === null) fallback.delete(key);
    else fallback.set(key, value);
  }
  if (notify) window.dispatchEvent(new Event(change));
}

function subscribe(notify: () => void) {
  window.addEventListener(change, notify);
  return () => window.removeEventListener(change, notify);
}

function decode<T>(raw: string | null, initial: T): T {
  try {
    return raw === null ? initial : (JSON.parse(raw) as T);
  } catch {
    return initial;
  }
}

// Keep view state and manual form fields in this browser tab.
export function usePortfolioSession<T>(
  key: string | null,
  initial: T | (() => T),
) {
  const [local, setLocal] = useState(initial);
  const raw = useSyncExternalStore(
    subscribe,
    () => (key ? readPortfolioSession(key) : null),
    () => null,
  );
  const value = useMemo(() => decode(raw, local), [raw, local]);
  function setValue(next: SetStateAction<T>) {
    if (!key) {
      setLocal(next);
      return;
    }
    const updated =
      typeof next === "function"
        ? (next as (value: T) => T)(decode(readPortfolioSession(key), local))
        : next;
    writePortfolioSession(key, JSON.stringify(updated));
  }
  return [value, setValue] as const;
}
