"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isModelInputEvidenceList,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, formatPercent, quantity } from "@/lib/display";
import {
  isCaptureRequest,
  isExpectationCapture,
  type ExpectationCapture,
  type CheckedGap,
  type CaptureRequest,
} from "@/lib/earnings-expectations";
import { evidenceLabels } from "../financial-statements/metric-outlook";

export type ModelScope = {
  companyId: string;
  modelId: string;
  listingId: string;
  revisionId: string;
};
export const control =
  "mt-1 block min-h-10 w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-ring";
export const textLink =
  "font-medium text-primary underline decoration-primary/40 underline-offset-4";
export const readable = (value: string) => value.replaceAll("_", " ");
export function evidenceAmount(value: string, unit: string) {
  const kind = unit.trim().toLowerCase();
  if (kind === "ratio" || kind === "fraction") return formatPercent(value, 4);
  if (kind === "%" || kind === "percent") return quantity(value) + "%";
  return quantity(value) + " " + unit;
}
export async function postReview<T>(
  path: string,
  body: unknown,
  validate: (v: unknown) => v is T,
) {
  const response = await fetch(`/api/research/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new Error(
        "Sign in with research-review access to save this record.",
      );
    if (response.status === 409) {
      let detail: unknown;
      try {
        detail = (await response.json()).detail;
      } catch {
        /* The proxy may have omitted the conflict reason. */
      }
      if (
        detail ===
        "Resolve the open model proposal before revisiting this decision"
      )
        throw new Error(
          "Resolve the open model proposal before revisiting this decision.",
        );
      if (
        detail ===
        "This release can no longer be captured as a pre-results expectation."
      )
        throw new Error(
          "Results are already public or the expected release date has passed. A pre-release snapshot can no longer be created.",
        );
      throw new Error(
        "The model or evidence has changed. Refresh the review before saving.",
      );
    }
    if (response.status === 422 || response.status === 400)
      throw new Error(
        "Check the dates, source and selected fields, then try again.",
      );
    throw new Error(
      "The save could not be confirmed. Check the saved records before retrying.",
    );
  }
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(
      "The save could not be confirmed. Check the saved records before retrying.",
    );
  }
  if (!validate(result))
    throw new Error(
      "The saved record could not be verified. Refresh before retrying.",
    );
  return result;
}
function GapEditor({
  gap,
  onChange,
  onRemove,
  index,
}: {
  gap: CheckedGap;
  onChange: (g: CheckedGap) => void;
  onRemove: () => void;
  index: number;
}) {
  return (
    <fieldset className="min-w-0 space-y-2 rounded-lg border px-3 pb-3">
      <legend className="px-1 text-xs font-semibold">
        Checked gap {index + 1}
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">
          Metric
          <input
            required
            value={gap.metric}
            onChange={(e) => onChange({ ...gap, metric: e.target.value })}
            className={control}
          />
        </label>
        <label className="text-xs">
          Source type
          <select
            value={gap.kind}
            className={control}
            onChange={(e) =>
              onChange({ ...gap, kind: e.target.value as CheckedGap["kind"] })
            }
          >
            {(
              [
                "ANALYST_CONSENSUS",
                "ANALYST_ESTIMATE",
                "MANAGEMENT_GUIDANCE",
              ] as const
            ).map((kind) => (
              <option key={kind} value={kind}>
                {evidenceLabels[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          Fiscal period
          <input
            required
            placeholder="e.g. FY 2027"
            value={gap.fiscal_period}
            onChange={(e) =>
              onChange({ ...gap, fiscal_period: e.target.value })
            }
            className={control}
          />
        </label>
        <label className="text-xs">
          Metric period end
          <input
            required
            type="date"
            value={gap.period_end}
            onChange={(e) => onChange({ ...gap, period_end: e.target.value })}
            className={control}
          />
        </label>
      </div>
      <label className="block text-xs">
        Source checked
        <input
          type="url"
          required
          placeholder="https://…"
          value={gap.source_url}
          onChange={(e) => onChange({ ...gap, source_url: e.target.value })}
          className={control}
        />
      </label>
      <label className="block text-xs">
        What was missing?
        <input
          required
          value={gap.reason}
          onChange={(e) => onChange({ ...gap, reason: e.target.value })}
          className={control}
        />
      </label>
      <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
        Remove gap
      </Button>
    </fieldset>
  );
}
export function CaptureForm({
  scope,
  onSaved,
  onCancel,
}: {
  scope: ModelScope;
  onSaved: (capture: ExpectationCapture) => void;
  onCancel: () => void;
}) {
  const evidence = useResearch(
    `companies/${scope.companyId}/model-input-evidence`,
    isModelInputEvidenceList,
  );
  const [reportEnd, setReportEnd] = useState("");
  const [releaseDate, setReleaseDate] = useState("");
  const [calendar, setCalendar] = useState("");
  const [anchor, setAnchor] = useState(false);
  const [anchorDate, setAnchorDate] = useState("");
  const [anchorUrl, setAnchorUrl] = useState("");
  const [anchorLocator, setAnchorLocator] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [gaps, setGaps] = useState<CheckedGap[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [metric, setMetric] = useState("");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const tomorrow = new Date(Date.parse(today) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const eligible = (evidence.data ?? []).filter(
    (row) =>
      row.revision_id === scope.revisionId &&
      row.kind !== "REPORTED_ACTUAL" &&
      row.as_of <= today &&
      (!reportEnd || row.period_end >= reportEnd),
  );
  const visible = eligible.filter((row) => !metric || row.metric === metric);
  function select(e: ModelInputEvidence) {
    setSelected((ids) =>
      ids.includes(e.id) ? ids.filter((i) => i !== e.id) : [...ids, e.id],
    );
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const request: CaptureRequest = {
      model_id: scope.modelId,
      listing_id: scope.listingId,
      revision_id: scope.revisionId,
      reporting_period_end: reportEnd,
      expected_release_date: releaseDate,
      evidence_ids: selected.filter((id) =>
        eligible.some((row) => row.id === id),
      ),
      gaps,
      release_source_url: calendar.trim(),
      year_one_anchor: anchor
        ? {
            period_end: anchorDate,
            source_url: anchorUrl,
            locator: anchorLocator,
          }
        : null,
    };
    if (
      !isCaptureRequest(request) ||
      releaseDate < tomorrow ||
      reportEnd >= releaseDate
    ) {
      setError(
        "Choose a future release with its calendar link, an earlier reporting period end, and a sourced forecast or checked gap.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const row = await postReview(
        `companies/${scope.companyId}/earnings-expectations`,
        request,
        isExpectationCapture,
      );
      if (
        row.company_id !== scope.companyId ||
        row.model_id !== scope.modelId ||
        row.listing_id !== scope.listingId ||
        row.revision_id !== scope.revisionId
      )
        throw new Error(
          "Saved model identity could not be verified. Refresh before retrying.",
        );
      onSaved(row);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to save expectations.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      aria-label="Capture expectations"
      onSubmit={submit}
      className="space-y-4"
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Reporting period end
            <input
              className={control}
              value={reportEnd}
              type="date"
              required
              max={releaseDate || undefined}
              onChange={(e) => setReportEnd(e.target.value)}
            />
          </label>
          <label className="text-sm font-medium">
            Expected release date
            <input
              className={control}
              value={releaseDate}
              type="date"
              required
              min={tomorrow}
              onChange={(e) => setReleaseDate(e.target.value)}
            />
          </label>
        </div>
        <label className="block text-sm">
          Issuer release calendar link
          <input
            type="url"
            required
            className={control}
            value={calendar}
            placeholder="https://…"
            onChange={(e) => setCalendar(e.target.value)}
          />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1 accent-primary"
            checked={anchor}
            onChange={(e) => setAnchor(e.target.checked)}
          />
          Link forecast year 1 to a documented fiscal year
        </label>
        {anchor && (
          <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
            <label className="text-xs">
              Forecast year 1 ends
              <input
                type="date"
                required
                className={control}
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
              />
            </label>
            <label className="text-xs">
              Model source URL
              <input
                type="url"
                required
                className={control}
                value={anchorUrl}
                placeholder="https://…"
                onChange={(e) => setAnchorUrl(e.target.value)}
              />
            </label>
            <label className="text-xs sm:col-span-2">
              Page, section or workbook cell
              <input
                required
                className={control}
                value={anchorLocator}
                onChange={(e) => setAnchorLocator(e.target.value)}
              />
            </label>
          </div>
        )}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">Expectations on file</h4>
          {!evidence.data ? (
            <PendingOrError {...evidence} />
          ) : !eligible.length ? (
            <p className="text-sm text-muted-foreground">
              No stored forecast or guidance for this revision and period.
              Record a checked source below if a figure was unavailable.
            </p>
          ) : (
            <>
              {new Set(eligible.map((row) => row.metric)).size > 1 && (
                <label className="block text-xs">
                  Filter by metric
                  <select
                    className={control}
                    value={metric}
                    onChange={(e) => setMetric(e.target.value)}
                  >
                    <option value="">All metrics</option>
                    {[...new Set(eligible.map((row) => row.metric))].map(
                      (value) => (
                        <option key={value} value={value}>
                          {readable(value)}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
              <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
                {visible.map((row) => (
                  <li key={row.id} className="p-3">
                    <label className="flex cursor-pointer items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 accent-primary"
                        checked={selected.includes(row.id)}
                        onChange={() => select(row)}
                      />
                      <span className="min-w-0">
                        <strong className="break-words">
                          {readable(row.metric)} ·{" "}
                          {evidenceAmount(row.value, row.unit)}
                        </strong>
                        <span className="block text-xs text-muted-foreground">
                          {evidenceLabels[row.kind]} · {row.fiscal_period} ·{" "}
                          {row.basis}
                        </span>
                      </span>
                    </label>
                    <p className="ml-5 mt-1 text-xs text-muted-foreground">
                      <a
                        className={textLink}
                        href={row.source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {row.publisher}
                      </a>{" "}
                      · As of {dateOnly(row.as_of)}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {gaps.map((gap, index) => (
          <GapEditor
            key={index}
            index={index}
            gap={gap}
            onChange={(updated) =>
              setGaps((prev) => prev.map((v, i) => (i === index ? updated : v)))
            }
            onRemove={() =>
              setGaps((prev) => prev.filter((_, i) => i !== index))
            }
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setGaps((prev) => [
              ...prev,
              {
                metric: "",
                kind: "ANALYST_CONSENSUS",
                fiscal_period: "",
                period_end: reportEnd,
                source_url: "",
                reason: "",
              },
            ])
          }
        >
          Add checked gap
        </Button>
        <p className="text-xs text-muted-foreground">
          This saves a dated copy of the selected evidence and accepted
          assumptions for this release.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            disabled={!evidence.data || (!gaps.length && !selected.length)}
          >
            {busy ? "Saving…" : "Save dated expectations"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
