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
  const hasPublishedModelConditions = !!state.data?.streams.some(
    (stream) =>
      stream.stream_key.startsWith("model-narrative:") &&
      stream.current_revision.status === "PUBLISHED",
  );
  return { ...state, data, hasPublishedModelConditions };
}
