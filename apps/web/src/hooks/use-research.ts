"use client";

import { usePublication } from "@/components/app/publication";
import { useEffect, useState } from "react";

export function useResearch<T>(
  path: string,
  validate: (data: unknown) => data is T,
  refreshIntervalMs: number | ((data: T | undefined) => number) = 0,
  enabled = true,
  conflictMessage?: string,
) {
  const publication = usePublication();
  enabled = enabled && !publication;
  const [state, setState] = useState<{
    path: string;
    data?: T;
    error?: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        controller.abort();
        setState({
          path,
          error: "Loading took longer than expected. Please retry.",
        });
      },
      path.includes("/paper-data/") ||
        path.endsWith("/decisions") ||
        path.includes("/assumption-") ||
        path.includes("/earnings-calendar/") ||
        /\/(?:gain-history|risk|allocation)$/.test(path.split("?")[0])
        ? 35_000
        : 10_000,
    );

    fetch(`/api/research/${path}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (
          path === "portfolios" &&
          (response.status === 401 || response.status === 403)
        ) {
          if (!controller.signal.aborted)
            setState({
              path,
              error:
                response.status === 401
                  ? "We couldn’t verify your session. Refresh the page and sign in again to load your portfolio."
                  : "This account doesn’t have access to the private portfolio.",
            });
          return;
        }
        const data: unknown = await response.json();
        if (!response.ok)
          throw new Error(
            response.status === 404
              ? "This record was not found."
              : response.status === 409 && conflictMessage
                ? conflictMessage
                : "Research data is unavailable. Please retry in a moment.",
          );
        if (!validate(data))
          throw new Error(
            "Research data could not be verified. Retry after checking the API.",
          );
        if (!controller.signal.aborted) setState({ path, data });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted)
          setState({
            path,
            error:
              failure instanceof Error &&
              (failure.message === "This record was not found." ||
                (conflictMessage !== undefined &&
                  failure.message === conflictMessage))
                ? failure.message
                : "Research data is unavailable. Please retry in a moment.",
          });
      })
      .finally(() => clearTimeout(timer));

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, validate, attempt, enabled, conflictMessage]);

  const current = state?.path === path ? state : null;
  const refreshAfterResponse = typeof refreshIntervalMs === "function";
  const refreshState = refreshAfterResponse ? current : null;
  const intervalMs = refreshAfterResponse
    ? refreshIntervalMs(refreshState?.data)
    : refreshIntervalMs;

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;
    const refresh = () => setAttempt((current) => current + 1);
    if (refreshAfterResponse) {
      if (!refreshState) return;
      const timer = setTimeout(refresh, intervalMs);
      return () => clearTimeout(timer);
    }
    const timer = setInterval(refresh, intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs, path, refreshAfterResponse, refreshState]);

  useEffect(() => {
    const refreshAfterManualOperation = () =>
      setAttempt((current) => current + 1);
    window.addEventListener(
      "portfolio:data-refreshed",
      refreshAfterManualOperation,
    );
    return () =>
      window.removeEventListener(
        "portfolio:data-refreshed",
        refreshAfterManualOperation,
      );
  }, []);

  return {
    data: enabled ? current?.data : undefined,
    error: enabled ? current?.error : undefined,
    retry: () => {
      setState(null);
      setAttempt((currentAttempt) => currentAttempt + 1);
    },
  };
}
