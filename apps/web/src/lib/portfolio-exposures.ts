import type { components } from "@portfolio/contracts";
import { isRecord } from "./domain-contracts";

export type ExposureBreakdown = components["schemas"]["ExposureBreakdown"];
type PortfolioExposures = components["schemas"]["PortfolioExposures"];

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isWeight(value: unknown): boolean {
  return isAmount(value) && value <= 1;
}

function isBreakdown(value: unknown): boolean {
  return (
    isRecord(value) &&
    isAmount(value.total_value) &&
    isWeight(value.coverage) &&
    isAmount(value.unvalued_count) &&
    Number.isInteger(value.unvalued_count) &&
    Array.isArray(value.slices) &&
    value.slices.every(
      (slice: unknown) =>
        isRecord(slice) &&
        typeof slice.label === "string" &&
        typeof slice.unknown === "boolean" &&
        isWeight(slice.weight) &&
        isAmount(slice.value) &&
        Array.isArray(slice.contributors) &&
        slice.contributors.every(
          (c: unknown) =>
            isRecord(c) &&
            typeof c.name === "string" &&
            typeof c.ticker === "string" &&
            typeof c.basis === "string" &&
            isWeight(c.weight) &&
            (c.holding_share == null || isWeight(c.holding_share)) &&
            (c.period == null || typeof c.period === "string") &&
            (c.source_label == null || typeof c.source_label === "string") &&
            (c.source_url == null ||
              (typeof c.source_url === "string" &&
                /^https:\/\//i.test(c.source_url))),
        ),
    )
  );
}

export function isPortfolioExposures(v: unknown): v is PortfolioExposures {
  return isRecord(v) && isBreakdown(v.country) && isBreakdown(v.technology);
}
