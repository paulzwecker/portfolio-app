"use client";

import { useEffect, useState } from "react";
import { isTransactionPage, type Transaction } from "@/lib/transaction-history";

class HistoryChanged extends Error {}

async function readHistory(portfolioId: string, signal: AbortSignal) {
  const entries = new Map<string, Transaction>();
  let snapshot: string | undefined;
  const path = `/api/research/portfolios/${encodeURIComponent(portfolioId)}/transactions`;
  while (true) {
    const response = await fetch(`${path}?limit=100&offset=${entries.size}`, {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok)
      throw new Error("Transaction history could not be loaded.");
    const page: unknown = await response.json();
    if (!isTransactionPage(page) || (page.has_more && !page.items.length))
      throw new Error("Transaction history could not be verified.");
    if (!entries.size) snapshot = page.history_sha256;
    else if (snapshot !== page.history_sha256) throw new HistoryChanged();
    for (const row of page.items) {
      if (row.portfolio_id !== portfolioId)
        throw new Error("Transaction history could not be verified.");
      if (entries.has(row.id)) throw new HistoryChanged();
      entries.set(row.id, row);
    }
    if (!page.has_more) return [...entries.values()];
  }
}

export function useTransactionHistory(portfolioId: string) {
  const [result, setResult] = useState<{
    portfolioId: string;
    rows?: Transaction[];
    error?: string;
  }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const refresh = () => setAttempt((current) => current + 1);
    window.addEventListener("portfolio:data-refreshed", refresh);
    return () =>
      window.removeEventListener("portfolio:data-refreshed", refresh);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const rows = await readHistory(portfolioId, signal).catch(
          (error: unknown) => {
            if (error instanceof HistoryChanged && !signal.aborted)
              return readHistory(portfolioId, signal);
            throw error;
          },
        );
        if (!signal.aborted) setResult({ portfolioId, rows });
      } catch (error) {
        if (!signal.aborted)
          setResult({
            portfolioId,
            error:
              error instanceof HistoryChanged
                ? "Transactions changed while loading. Retry history."
                : "Transaction history could not be loaded.",
          });
      }
    }

    void load();
    return () => controller.abort();
  }, [portfolioId, attempt]);

  const current = result?.portfolioId === portfolioId ? result : undefined;
  return {
    ...current,
    retry: () => {
      setResult(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
