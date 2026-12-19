"use client";

import { useMemo } from "react";
import { useResearch } from "@/hooks/use-research";
import { isCompanyInvestmentThesis } from "@/lib/domain-contracts";

export function companyThesisStreams<T extends { stream_key: string }>(
  streams: T[],
) {
  return streams.filter(
    (stream) => !stream.stream_key.startsWith("model-narrative:"),
  );
}

// A current model paper wins over a newer company note. A prior brief can
// only be carried into another revision of that same model.
export function papersForModels<
  T extends { stream_key: string; current_revision: { recorded_at: string } },
>(rows: T[], models: { id: string; revision: string }[]) {
  const streams = companyThesisStreams(rows).sort(
    (a, b) =>
      Date.parse(b.current_revision.recorded_at) -
      Date.parse(a.current_revision.recorded_at),
  );
  const active =
    streams.find((s) =>
      models.some((m) => s.stream_key === `model-brief:${m.id}:${m.revision}`),
    ) ??
    streams.find(
      (s) =>
        !s.stream_key.startsWith("model-brief:") ||
        models.some((m) =>
          s.stream_key.startsWith("model-brief:" + m.id + ":"),
        ),
    );
  return { streams, active };
}

export function useCompanyThesis(companyId: string, enabled = true) {
  const state = useResearch(
    `companies/${encodeURIComponent(companyId)}/thesis`,
    isCompanyInvestmentThesis,
    0,
    enabled,
  );
  const data = useMemo(() => {
    if (!state.data) return undefined;
    return { ...state.data, streams: companyThesisStreams(state.data.streams) };
  }, [state.data]);
  const modelStreams =
    state.data?.streams.filter(
      (stream) =>
        stream.stream_key.startsWith("model-narrative:") &&
        stream.current_revision.status === "PUBLISHED",
    ) ?? [];
  return { ...state, data, modelStreams };
}
