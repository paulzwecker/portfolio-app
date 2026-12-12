import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PipelineTimeline,
  filingResult,
  timelineDays,
  scheduleState,
  severity,
} from "./pipeline-timeline";
import type {
  RecurringOperationJob,
  RecurringOperationsStatus,
} from "@/lib/domain-contracts";
const at = "2026-01-02T00:01:00Z";
const job: RecurringOperationJob = {
  job_name: "SEC_FILINGS",
  status: "SUCCEEDED",
  last_attempt_at: at,
  last_successful_at: null,
  next_attempt_at: "2026-01-02T00:02:00Z",
  cadence_seconds: 60,
  result: {},
  failure_code: null,
  failure_message: null,
};
describe("operations timeline", () => {
  it("uses UTC calendar days across a year boundary", () =>
    expect(timelineDays(Date.parse(at))).toEqual([
      "2025-12-27",
      "2025-12-28",
      "2025-12-29",
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
    ]));
  it("retains failures and distinguishes overdue from unobserved", () => {
    expect(scheduleState(job, Date.parse(at) + 61000)).toBe("OVERDUE");
    expect(
      scheduleState({ ...job, status: "BLOCKED" }, Date.parse(at) + 61000),
    ).toBe("BLOCKED");
    expect(severity("NO_DATA")).toBe(0);
    expect(severity("FAILED")).toBeGreaterThan(severity("SUCCEEDED"));
  });
  it("keeps all results for a mixed day accessible without disclosures", () => {
    const data: RecurringOperationsStatus = {
      enabled: true,
      manual_operations_enabled: true,
      worker_state: "RUNNING",
      worker_last_seen_at: at,
      worker_started_at: at,
      workbook_sync_enabled: false,
      portfolio_workbook_source_configured: false,
      portfolio_workbook_credentials_available: false,
      sec_user_agent_configured: true,
      google_sheets_configured: false,
      google_sheets_credentials_available: false,
      google_sheets_poll_seconds: 0,
      fmp_consensus_ingestion_enabled: false,
      market_data: {
        state: "UNAVAILABLE",
        message: null,
        last_attempt_at: null,
        last_successful_update: null,
        fx_run_id: null,
        market_run_id: null,
      },
      jobs: [job],
      observed_at: at,
      recent_runs: ["FAILED", "SUCCEEDED"].map((status, i) => ({
        pipeline: job.job_name,
        id: String(i),
        status,
        started_at: at,
        finished_at: at,
        failure_message: null,
        failure_code: null,
      })),
    };
    const html = renderToStaticMarkup(
      <PipelineTimeline data={data} action={() => null} />,
    );
    expect(html).toContain("SEC filings · 2026-01-02 UTC · FAILED, SUCCEEDED");
    expect(html).not.toContain("<details");
    expect(html).toContain("text-negative");
  });
});

it("distinguishes confirmed unchanged filings from gaps and failed attempts", () => {
  const receipt = {
    domain: "SOURCE_DOCUMENTS",
    provider_id: "sec_edgar",
    status: "COMPLETE",
    idempotent_reuse: false,
    report: {
      provider_result: {
        status: "IMPORTED",
        documents_imported: 0,
        documents_reused: 42,
      },
    },
  };
  const checked = { ...job, result: { report: { domains: [receipt] } } };
  expect(filingResult(checked)).toBe("Checked · No new filings");
  expect(filingResult({ ...checked, status: "FAILED" })).toBeUndefined();
  expect(filingResult({ ...checked, status: "PARTIAL" })).toBe(
    "0 new · 42 existing",
  );
  receipt.idempotent_reuse = true;
  expect(filingResult(checked)).toBeUndefined();
  expect(filingResult(job)).toBeUndefined();
});
