import {
  planningReport,
  type PlanningInput,
  type PlanningResponse,
} from "./production-plan";
self.onmessage = ({ data }: MessageEvent<PlanningInput>) => {
  try {
    self.postMessage({
      report: planningReport(data),
    } satisfies PlanningResponse);
  } catch (e) {
    self.postMessage({
      error:
        e instanceof Error
          ? e.message
          : "Could not calculate the selected planning period.",
    } satisfies PlanningResponse);
  }
};
