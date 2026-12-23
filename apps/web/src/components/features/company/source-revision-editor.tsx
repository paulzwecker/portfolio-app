"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  dateOnly,
  formatCurrency,
  formatPercent,
  quantity,
} from "@/lib/display";
import { sourceUrl } from "@/lib/earnings-expectations";
import {
  sourcePreview,
  sourceReceipt,
  type SourcePreview,
} from "@/lib/source-revisions";

const labels: Record<string, string> = {
  revenue_growth: "Revenue growth",
  ebit_margin: "EBIT margin",
  capex_to_revenue: "Capex / revenue",
  loan_growth: "Loan growth",
  loan_capital: "Equity / incremental lending",
  remainco_revenue_growth: "RemainCo · Revenue growth",
  remainco_ebit_margin: "RemainCo · EBIT margin",
  remainco_capex_to_revenue: "RemainCo · Capex / revenue",
  ciq_revenue_growth: "Capital IQ · Revenue growth",
  ciq_ebit_margin: "Capital IQ · EBIT margin",
};
const control =
  "min-h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm focus-visible:outline-primary";
const outputs = {
  weighted_fv: "Weighted fair value",
  expected_cash_flow_irr: "Expected IRR",
  bear_fv: "Bear",
  base_fv: "Base",
  bull_fv: "Bull",
} as const;
const value = (impact: SourcePreview["accepted"], key: keyof typeof outputs) =>
  key === "expected_cash_flow_irr"
    ? formatPercent(impact[key], 2, "Unavailable")
    : formatCurrency(impact[key], "USD");
async function submit(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetch("/api/research/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok)
    throw new Error(
      response.status === 409
        ? "Check the accepted revision and price. Reopen the model if they changed."
        : response.status === 422
          ? "Check the percentages and evidence. This change could not be calculated."
          : "Unable to confirm the result. Check revision history before retrying.",
    );
  return response.json();
}

export function SourceRevisionEditor({
  model,
  revision,
  onDone,
  status,
}: {
  model: string;
  revision: string;
  onDone: (accepted: boolean) => void;
  status: (s: { dirty: boolean; busy: boolean }) => void;
}) {
  const path =
    "canonical-financial-models/" + model + "/source-scenarios/revisions";
  const [start, setStart] = useState<SourcePreview | null>(null);
  const [review, setReview] = useState<SourcePreview | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [scenario, setScenario] = useState("BASE");
  const [metric, setMetric] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState("");
  const [reason, setReason] = useState("");
  const keys = Object.keys(edits).filter(
    (k) => !edits[k] || Number(edits[k]) !== Number(start?.drivers[k].percent),
  );
  const dirty = !!(keys.length || source || reason);
  useEffect(() => {
    status({ dirty, busy });
  }, [busy, dirty, status]);
  useEffect(() => {
    const abort = new AbortController();
    submit(
      path + "/preview",
      { base_revision_id: revision, changes: {} },
      abort.signal,
    )
      .then((result) => {
        if (abort.signal.aborted) return;
        if (
          !sourcePreview(result, model) ||
          result.base_revision_id !== revision
        )
          throw Error();
        setStart(result);
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setError(
            "Cannot verify the original calculation. Refresh the model before editing.",
          );
      });
    return () => abort.abort();
  }, [path, model, revision]);
  if (!start)
    return (
      <p role={error ? "alert" : "status"} className="text-sm">
        {error || "Checking the accepted calculation…"}
      </p>
    );
  const fields = [...new Set(Object.values(start.drivers).map((d) => d.field))];
  const field = metric || fields[0];
  function input(key: string, raw: string, previous: string) {
    const changes = { ...edits };
    const next = raw.trim().replace(",", ".");
    if (next === previous) delete changes[key];
    else changes[key] = next;
    setEdits(changes);
    setReview(null);
    setError("");
  }
  async function calculate(accepted: SourcePreview) {
    setError("");
    setBusy(true);
    const payload = {
      base_revision_id: revision,
      changes: Object.fromEntries(keys.map((k) => [k, edits[k]])),
    };
    try {
      if (!review) {
        const result = await submit(path + "/preview", payload);
        if (
          !sourcePreview(result, model) ||
          result.base_revision_id !== revision ||
          result.revision_number !== accepted.revision_number
        )
          throw Error("Reopen the model to review its current revision.");
        setReview(result);
      } else {
        const result = await submit(path, {
          ...payload,
          preview_id: review.preview_id,
          source_url: source.trim(),
          rationale: reason.trim(),
        });
        if (
          !sourceReceipt(result, model) ||
          result.revision_number !== accepted.revision_number + 1 ||
          result.revision_id === revision
        )
          throw Error("Check the new revision in History.");
        onDone(true);
      }
    } catch (e) {
      setReview(null);
      setError(
        e instanceof Error ? e.message : "Unable to verify the revision.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Scenario"
        >
          {["BEAR", "BASE", "BULL"].map((s) => (
            <Button
              type="button"
              key={s}
              size="sm"
              variant={s === scenario ? "default" : "outline"}
              aria-pressed={s === scenario}
              onClick={() => setScenario(s)}
            >
              {s}
            </Button>
          ))}
        </div>
        <label className="min-w-0 max-w-full">
          <span className="sr-only">Operating driver</span>
          <select
            className={control}
            value={field}
            onChange={(e) => setMetric(e.target.value)}
          >
            {fields.map((f) => (
              <option key={f} value={f}>
                {labels[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Edit percentages for revision {start.revision_number}. Scenario weights,
        share basis and conversion rates stay fixed.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Object.entries(start.drivers)
          .filter(([, d]) => d.scenario === scenario && d.field === field)
          .sort((a, b) => a[1].year - b[1].year)
          .map(([key, d]) => {
            const previous = quantity(d.percent);
            return (
              <label key={key} className="min-w-0 space-y-1">
                <span className="text-xs font-medium">Y{d.year} · %</span>
                <input
                  aria-label={scenario + " " + labels[field] + " Y" + d.year}
                  className={
                    control +
                    " tabular-nums " +
                    (keys.includes(key) ? "border-primary" : "")
                  }
                  disabled={busy}
                  inputMode="decimal"
                  value={edits[key] ?? previous}
                  onChange={(e) => input(key, e.target.value, previous)}
                />
              </label>
            );
          })}
      </div>
      {keys.length > 0 && (
        <div className="divide-y border-y">
          {keys.map((key) => {
            const d = start.drivers[key];
            return (
              <div
                className="flex flex-wrap items-center justify-between gap-1 py-2"
                key={key}
              >
                <span>
                  {d.scenario} · {labels[d.field]} · Y{d.year}
                </span>
                <span className="min-w-0 break-words tabular-nums">
                  {quantity(d.percent)}% → {edits[key] || "—"}%{" "}
                  <button
                    type="button"
                    className="ml-1 text-primary underline"
                    disabled={busy}
                    onClick={() => input(key, d.percent, d.percent)}
                  >
                    Reset
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {review && (
        <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
          <h3 className="font-semibold">
            Review revision {review.revision_number + 1}
          </h3>
          <table className="w-full text-right text-xs tabular-nums sm:text-sm [&_td]:py-1">
            <thead>
              <tr>
                <th className="text-left">USD</th>
                <th>Accepted</th>
                <th>Draft</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(outputs) as (keyof typeof outputs)[]).map((k) => (
                <tr key={k}>
                  <td className="text-left">{outputs[k]}</td>
                  <td>{value(review.accepted, k)}</td>
                  <td className="font-medium text-primary">
                    {value(review.proposed, k)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            {review.price_at && review.price
              ? "Both calculations use " +
                formatCurrency(review.price, "USD") +
                " · " +
                dateOnly(review.price_at) +
                " · " +
                review.price_status
              : "No listing price available."}{" "}
            {review.replaces_imported_cagr &&
              "The workbook growth estimate (CAGR) stays on the previous revision. The new revision has no verified estimate."}
          </p>
          <label className="block space-y-1">
            <span>Evidence URL</span>
            <input
              type="url"
              disabled={busy}
              value={source}
              maxLength={1000}
              placeholder="https://"
              className={control}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span>Why change these assumptions?</span>
            <textarea
              rows={2}
              maxLength={2000}
              placeholder="Explain the evidence in at least 8 characters."
              disabled={busy}
              className={control}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Accepting saves a new model revision. The original inputs and
            results stay in history.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        type="button"
        disabled={
          busy ||
          !keys.length ||
          keys.some((k) => !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(edits[k])) ||
          !!(review && (!sourceUrl(source.trim()) || reason.trim().length < 8))
        }
        onClick={() => void calculate(start)}
      >
        {busy
          ? review
            ? "Saving…"
            : "Calculating…"
          : review
            ? "Accept revision"
            : "Preview changes"}
      </Button>
    </div>
  );
}
