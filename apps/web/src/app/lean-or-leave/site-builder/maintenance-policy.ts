import type { Part } from "./model";

export type Service = NonNullable<Part["maintenance"]>;

// Older files only had a maintenance record if the component was scheduled.
export function scheduled(
  service: Part["maintenance"],
): service is Service & { scheduled?: true } {
  return !!service && service.scheduled !== false;
}

export const defaultService: Service = {
  duration: 60,
  elapsed: 0,
  scheduled: false,
};

// A date is a history record, never an estimate of productive hours.
export function serviceDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
