import type { Overview } from "@/lib/domain-contracts";
import { nullableNumber } from "./portfolio-data";

export type AllocationWeights = {
  actual: string | null;
  target: string | null;
  gap: string | null;
};

export const allocationLabels = {
  add: "Review adding",
  trim: "Review trimming",
  exit: "Review exiting",
  aligned: "At target",
  "no-target": "No accepted target",
  unavailable: "Gap unavailable",
} as const;
export type AllocationKind = keyof typeof allocationLabels;
export type AllocationFilter = AllocationKind | "all";

export function allocationKind({
  actual,
  target,
  gap,
}: AllocationWeights): AllocationKind {
  if (target === null) return "no-target";
  const current = nullableNumber(actual);
  const goal = nullableNumber(target);
  const distance = nullableNumber(gap);
  if (
    current === null ||
    goal === null ||
    distance === null ||
    current < 0 ||
    goal < 0
  )
    return "unavailable";
  if (distance === 0) return current === goal ? "aligned" : "unavailable";
  if (distance > 0 && goal > current) return "add";
  if (distance < 0 && current > goal) return goal === 0 ? "exit" : "trim";
  return "unavailable";
}

export function formatGap(gap: string | null) {
  const amount = nullableNumber(gap);
  if (amount === null) return "Unavailable";
  const pp = amount * 100;
  const digits =
    pp !== 0 && Math.abs(pp) < 0.01
      ? { maximumSignificantDigits: 2 }
      : { maximumFractionDigits: 2 };
  return `${new Intl.NumberFormat("en", { signDisplay: "exceptZero", ...digits }).format(pp)} pp`;
}

export function rankByGap<T>(
  items: T[],
  weights: (row: T) => AllocationWeights,
  name: (row: T) => string,
): T[] {
  function size(row: T) {
    const data = weights(row);
    const kind = allocationKind(data);
    return kind === "unavailable" || kind === "no-target"
      ? -1
      : Math.abs(Number(data.gap));
  }
  return [...items].sort(
    (left, right) =>
      size(right) - size(left) || name(left).localeCompare(name(right)),
  );
}

export function overviewGapRows(overview: Overview) {
  const targets = new Map(
    overview.target_revision?.status === "ACCEPTED"
      ? overview.target_revision.allocations.map((row) => [
          row.company_id,
          row.weight,
        ])
      : [],
  );
  const rows = overview.companies.flatMap((row) => {
    const target = targets.get(row.company.id) ?? null;
    const holding = row.positions.find(
      (position) => position.quantity !== null && Number(position.quantity) > 0,
    );
    if (
      !holding &&
      target === null &&
      !row.positions.some((position) => position.quantity === null)
    )
      return [];
    const valued =
      overview.snapshot?.completeness === "COMPLETE" &&
      overview.valuation_status === "VALUED" &&
      row.allocation_status === "VALUED";
    const actual = valued ? row.current_weight : null;
    const gap =
      valued &&
      target !== null &&
      row.target_weight !== null &&
      Number(row.target_weight) === Number(target)
        ? row.allocation_gap
        : null;
    const kind = allocationKind({ actual, target, gap });
    return [
      {
        id: row.company.id,
        name: row.company.name,
        actual,
        target,
        gap,
        kind,
        label: allocationLabels[kind],
        held: Boolean(holding),
        listingId: holding?.listing_id ?? null,
      },
    ];
  });
  return rankByGap(
    rows,
    (row) => row,
    (row) => row.name,
  );
}

export type AllocationReviewRow = ReturnType<typeof overviewGapRows>[number];
