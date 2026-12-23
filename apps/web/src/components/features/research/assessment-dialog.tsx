"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronRight } from "lucide-react";
import type { components } from "@portfolio/contracts";
import { Button } from "@/components/ui/button";
import { formatCurrency, marketDate } from "@/lib/display";
import type { EarningsInbox, Workspace } from "@/lib/earnings-inbox";
import { sourceUrl } from "@/lib/earnings-expectations";

type Report = EarningsInbox["rows"][number];
type Note = components["schemas"]["ReviewNote"];
type Link = components["schemas"]["ForecastYearLink"];
type Context = Workspace["context"];
type DialogProps = {
  busy: boolean;
  error: string;
  close: () => void;
};

const input =
  "mt-1.5 block w-full min-w-0 rounded-lg border bg-background p-2.5 text-sm font-normal text-foreground focus-visible:outline-primary";

function Dialog({
  title,
  busy,
  error,
  close,
  children,
  actions,
}: DialogProps & {
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    // Keep the mobile keyboard closed until the investor actually wants to edit.
    el.setAttribute("autofocus", "");
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      className="m-auto w-[94vw] max-w-xl rounded-2xl border bg-card text-sm text-card-foreground shadow-xl backdrop:bg-black/60"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <h2 className="border-b px-5 py-4 text-lg font-semibold">{title}</h2>
        <div className="min-h-0 space-y-4 overflow-y-auto p-5 leading-relaxed [overflow-wrap:anywhere]">
          {children}
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t p-4">
          {error && (
            <p role="alert" className="basis-full text-destructive">
              {error}
            </p>
          )}
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>
            {actions ? "Cancel" : "Close"}
          </Button>
          {actions}
        </footer>
      </div>
    </dialog>
  );
}

export function ConfirmAssessment({
  row,
  data,
  answer,
  save,
  edit,
  ...props
}: DialogProps & {
  row: Report;
  data: Workspace;
  answer?: Note;
  save: (note: Note) => void;
  edit: (note: Note) => void;
}) {
  const [reason, setReason] = useState(
    answer?.reasoning ||
      (row.outcome === "RETAIN" ? (row.rationale ?? "") : ""),
  );
  const [next, setNext] = useState(
    answer?.next_check ||
      row.reopen_trigger ||
      "Review the next results release.",
  );
  const note: Note = {
    reasoning: reason.trim(),
    next_check: next.trim(),
    counterargument: "",
    falsifier: "",
  };
  const problem =
    note.reasoning.length < 5 || reason.length > 1200
      ? "Add a short reason (5–1,200 characters)."
      : note.next_check.length < 3 || next.length > 600
        ? "Add a next check (3–600 characters)."
        : "";
  const mapping = data.context.year_one;
  const year = mapping?.confirmed ?? mapping?.matched;
  return (
    <Dialog
      {...props}
      title="Keep current assumptions?"
      actions={
        <Button disabled={props.busy || !!problem} onClick={() => save(note)}>
          <Check size={16} /> {props.busy ? "Saving…" : "Confirm & save"}
        </Button>
      }
    >
      <div className="space-y-1">
        <p className="font-semibold">
          {row.company} · {row.period ?? row.title}
        </p>
        <p className="text-muted-foreground">
          This closes the review. Model r{data.revision_number}, fair value and
          expected IRR stay unchanged.
        </p>
        <p className="text-xs text-muted-foreground">
          {year
            ? "Y1" +
              (year.fiscal_year ? " · FY" + year.fiscal_year : "") +
              " ends " +
              marketDate(year.period_end)
            : "Y1 has no confirmed fiscal period."}
          {data.mandate && " · Strategy v" + data.mandate.version}
        </p>
        {mapping?.matched && (
          <p className="text-xs text-muted-foreground">
            Saving also records the fiscal year matched to the model’s base
            revenue.{" "}
            <a
              className="underline"
              href={mapping.matched.source_url}
              target="_blank"
              rel="noreferrer"
            >
              Check the annual report ↗
            </a>
          </p>
        )}
      </div>
      <label className="block font-medium">
        Reason for keeping the assumptions
        <textarea
          className={input}
          value={reason}
          rows={4}
          maxLength={1200}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <label className="block font-medium">
        Next check
        <textarea
          className={input}
          value={next}
          rows={2}
          maxLength={600}
          onChange={(e) => setNext(e.target.value)}
        />
      </label>
      {problem && <p className="text-sm text-warning">{problem}</p>}
      <button
        type="button"
        className="flex items-center gap-1 text-primary hover:underline"
        disabled={props.busy}
        onClick={() =>
          edit({
            ...answer,
            ...note,
            counterargument: answer?.counterargument ?? "",
            falsifier: answer?.falsifier ?? "",
          })
        }
      >
        Edit full assessment <ChevronRight size={14} />
      </button>
    </Dialog>
  );
}

export function FiscalYearSummary({
  context,
  open,
  disabled,
}: {
  context: Context;
  open: () => void;
  disabled: boolean;
}) {
  const mapping = context.year_one;
  const year = mapping?.confirmed ?? mapping?.matched;
  return (
    <button
      type="button"
      className="col-span-2 flex min-w-0 items-center gap-2 border-t border-primary/20 pt-2 text-left hover:text-primary sm:col-span-1 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0"
      disabled={disabled}
      onClick={open}
    >
      <CalendarDays size={17} className="shrink-0 text-primary" />
      <span className="flex-1">
        <span className="block text-xs text-muted-foreground">
          Year 1{year?.fiscal_year && " · FY" + year.fiscal_year}
        </span>
        <span className="font-semibold text-primary">
          {mapping?.conflict
            ? "Check conflicting dates"
            : year
              ? (mapping?.matched ? "Matched · " : "Ends ") +
                marketDate(year.period_end)
              : "Link fiscal year"}
        </span>
      </span>
      <ChevronRight size={16} aria-hidden />
    </button>
  );
}

export function FiscalYearDialog({
  row,
  data,
  save,
  ...props
}: DialogProps & {
  row: Report;
  data: Workspace;
  save: (link: Link) => void;
}) {
  const mapping = data.context.year_one!;
  const year = mapping.confirmed;
  const seed = year ?? mapping.matched ?? mapping.suggestion;
  const [fy, setFy] = useState(
    String(seed?.fiscal_year ?? mapping.suggestion?.fiscal_year ?? ""),
  );
  const [end, setEnd] = useState(seed?.period_end ?? "");
  const [source, setSource] = useState(seed?.source_url ?? "");
  const [locator, setLocator] = useState(seed?.locator ?? "");
  const [comparable, setComparable] = useState(false);
  const number = Number(fy);
  const validYear =
    /^\d{4}$/.test(fy) &&
    number >= 1900 &&
    !!end &&
    Math.abs(Number(end.slice(0, 4)) - number) <= 1;
  const valid =
    validYear && sourceUrl(source.trim()) && locator.trim().length > 0;
  const locked = !!year?.comparable_revenue || mapping.conflict;
  const verifying = !!year?.fiscal_year && !locked;
  const fiscal = data.context.year_one_revenue;
  return (
    <Dialog
      {...props}
      title={"Year 1 · Model r" + data.revision_number}
      actions={
        locked ? null : (
          <Button
            disabled={props.busy || !valid || (verifying && !comparable)}
            onClick={() =>
              save({
                fiscal_year: number,
                period_end: end,
                source_url: source.trim(),
                locator: locator.trim(),
                comparable_revenue: comparable,
              })
            }
          >
            {props.busy
              ? "Saving…"
              : verifying
                ? "Verify revenue"
                : "Confirm Y1"}
          </Button>
        )
      }
    >
      <p className="text-muted-foreground">
        {row.company} · Reviewing {row.period ?? row.title}
        {data.context.period_evidence &&
          " · Period ended " +
            marketDate(data.context.period_evidence.period_end)}
      </p>
      {mapping.conflict && (
        <p role="alert">
          Sources disagree on the fiscal period. Resolve the conflicting records
          before comparing forecasts.
        </p>
      )}
      {year && (
        <div className="space-y-1">
          <h3 className="font-semibold">
            {year.fiscal_year && "FY" + year.fiscal_year + " · "}Year ending{" "}
            {marketDate(year.period_end)}
          </h3>
          <a
            className="text-primary underline"
            href={year.source_url}
            target="_blank"
            rel="noreferrer"
          >
            {year.locator} ↗
          </a>
          <p className="text-xs text-muted-foreground">
            Recorded {marketDate(year.recorded_at)} · This link applies only to
            revision {data.revision_number}.
          </p>
        </div>
      )}
      {fiscal && (
        <div className="space-y-2 rounded-xl border p-3 tabular-nums">
          <h3 className="font-semibold">Annual revenue · {fiscal.currency}</h3>
          <p>
            Base forecast · {formatCurrency(fiscal.expected, fiscal.currency)}
          </p>
          {fiscal.actual != null && (
            <>
              <p>Reported · {formatCurrency(fiscal.actual, fiscal.currency)}</p>
              <p>
                Reported minus forecast ·{" "}
                {formatCurrency(
                  fiscal.actual_minus_expected ?? null,
                  fiscal.currency,
                )}
              </p>
              {fiscal.published_at && (
                <p className="text-xs">
                  Published {marketDate(fiscal.published_at)}
                </p>
              )}
              {fiscal.source &&
                (sourceUrl(fiscal.source) ? (
                  <a
                    href={fiscal.source}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline"
                  >
                    Reported result ↗
                  </a>
                ) : (
                  <p>{fiscal.source}</p>
                ))}
            </>
          )}
          {fiscal.reason && (
            <p className="text-muted-foreground">{fiscal.reason}</p>
          )}
        </div>
      )}
      {!locked && !verifying && (
        <>
          <p>
            {mapping.matched
              ? "The model’s base revenue matches the annual report. Y1 follows that fiscal year. "
              : !year && mapping.suggestion
                ? "Annual guidance suggests this period. "
                : ""}
            Check the full year this model forecasts. Confirming fixes Y1 for
            this revision.
          </p>
          <div className="grid gap-3 min-[370px]:grid-cols-[1fr_1.5fr]">
            <label className="min-w-0 font-medium">
              Fiscal year
              <input
                className={input}
                inputMode="numeric"
                placeholder="YYYY"
                maxLength={4}
                value={fy}
                onChange={(e) => setFy(e.target.value)}
              />
            </label>
            <label className="min-w-0 font-medium">
              Fiscal year end
              <input
                type="date"
                disabled={!!year}
                className={input}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <label className="block font-medium">
            Source URL
            <input
              type="url"
              className={input}
              placeholder="https://"
              value={source}
              maxLength={1000}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          {sourceUrl(source.trim()) && (
            <a
              className="inline-block text-primary underline"
              href={source.trim()}
              target="_blank"
              rel="noreferrer"
            >
              Check source ↗
            </a>
          )}
          <label className="block font-medium">
            Where does the source identify the year?
            <input
              className={input}
              placeholder="Page, section or table"
              value={locator}
              maxLength={350}
              onChange={(e) => setLocator(e.target.value)}
            />
          </label>
        </>
      )}
      {!locked && (
        <>
          <label className="flex gap-2">
            <input
              type="checkbox"
              className="mt-1 size-4 shrink-0"
              checked={comparable}
              onChange={(e) => setComparable(e.target.checked)}
            />
            <span>
              The model uses the same revenue definition as the consolidated
              annual report.
              <span className="block text-xs text-muted-foreground">
                You can verify this later. Only forecasts verified by year-end
                can be scored.
              </span>
            </span>
          </label>
          {!valid && (
            <p className="text-xs text-muted-foreground">
              Enter the fiscal year, matching year end, HTTPS source and section
              to continue.
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
