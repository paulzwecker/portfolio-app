"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ImagePlus,
  LockKeyhole,
  PencilLine,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  activityScreenshotAccept,
  recognizeActivityScreenshot,
  validateActivityScreenshot,
} from "@/lib/activity-screenshot-ocr";
import { useResearch } from "@/hooks/use-research";
import { isOverview, type Overview } from "@/lib/domain-contracts";
import { quantity } from "@/lib/display";
import type { ActivityReceipt } from "@/lib/activity-capture-contracts";
import {
  parseBrokerActivity,
  type BrokerActivityDraft,
} from "./broker-activity-parser";
import { hashOpeningStatement } from "./ledger-opening-draft";
import { readPreparedBookings } from "./prepared-bookings";
import { ActivityCaptureReview } from "./activity-capture-review";
import { ReceiptRow } from "./activity-capture-receipt";

type Source = {
  url: string;
  hash: string;
  fields: BrokerActivityDraft;
  confidence: number | null;
};
export function ActivityCaptureWorkspace({
  portfolioId,
  portfolioName,
  baseCurrency,
}: {
  portfolioId: string;
  portfolioName: string;
  baseCurrency?: string;
}) {
  const router = useRouter();
  useEffect(() => {
    if (window.location.hash === "#transaction-history") {
      router.replace(
        `/portfolio/overview?portfolio=${portfolioId}#portfolio-transactions`,
      );
    }
  }, [router, portfolioId]);
  const overview = useResearch(
    `portfolios/${portfolioId}/overview`,
    isOverview,
  );
  const balances = overview.data?.cash_valuations;
  const [mode, setMode] = useState<"MANUAL" | "SCREENSHOT">("MANUAL");
  const [source, setSource] = useState<Source | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<ActivityReceipt | null>(null);
  const [previouslySaved, setPreviouslySaved] = useState(false);
  const [locked, setLocked] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const image = useRef<string | null>(null);
  const [manualVersion, setManualVersion] = useState(0);
  const [prepared, setPrepared] = useState<Awaited<
    ReturnType<typeof readPreparedBookings>
  > | null>(null);
  const [draftIndex, setDraftIndex] = useState<number | null>(null);
  const [draftError, setDraftError] = useState("");
  const draft =
    draftIndex === null ? undefined : prepared?.bookings[draftIndex];
  const stagedReceipt =
    mode === "MANUAL" && draftIndex !== null && prepared !== null;
  const nextDraft = stagedReceipt && draftIndex + 1 < prepared.bookings.length;
  const clear = useCallback(() => {
    controller.current?.abort();
    if (image.current) URL.revokeObjectURL(image.current);
    image.current = null;
    setSource(null);
    setError("");
    setReading(false);
    setProgress(0);
    setReceipt(null);
    if (fileInput.current) fileInput.current.value = "";
  }, []);
  useEffect(
    () => () => {
      controller.current?.abort();
      if (image.current) URL.revokeObjectURL(image.current);
    },
    [],
  );

  const read = useCallback(
    async (file: File) => {
      clear();
      const job = new AbortController();
      controller.current = job;
      setReading(true);
      try {
        await validateActivityScreenshot(file);
        if (job.signal.aborted) return;
        const hash = await hashOpeningStatement(file);
        if (job.signal.aborted) return;
        // Some clipboards omit a MIME type. Keep a full-size preview restricted to an image document.
        const magic = new Uint8Array(await file.slice(0, 1).arrayBuffer())[0];
        if (job.signal.aborted) return;
        const url = URL.createObjectURL(
          file.slice(0, file.size, magic === 0xff ? "image/jpeg" : "image/png"),
        );
        image.current = url;
        let text = "",
          confidence: number | null = null;
        try {
          const result = await recognizeActivityScreenshot(file, {
            signal: job.signal,
            onProgress: (n) => {
              if (!job.signal.aborted) setProgress(n);
            },
          });
          text = result.text;
          confidence = result.confidence;
        } catch {
          if (job.signal.aborted) return;
        }
        if (!job.signal.aborted)
          setSource({
            url,
            hash,
            confidence,
            fields: parseBrokerActivity(text),
          });
      } catch (failure) {
        if (!job.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : "The screenshot could not be opened.",
          );
      } finally {
        if (!job.signal.aborted) setReading(false);
      }
    },
    [clear],
  );

  useEffect(() => {
    if (mode !== "SCREENSHOT" || source || reading || locked || receipt) return;
    const paste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.items ?? []).filter(
        (item) => item.kind === "file" && item.type.startsWith("image/"),
      );
      if (!files.length) return;
      event.preventDefault();
      if (files.length !== 1) {
        setError("Choose one screenshot per transaction.");
        return;
      }
      const file = files[0].getAsFile();
      if (file) void read(file);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [mode, source, reading, locked, receipt, read]);

  function onSaved(result: ActivityReceipt, existing: boolean) {
    setPreviouslySaved(existing);
    if (mode === "SCREENSHOT") clear();
    else setManualVersion((previous) => previous + 1);
    setReceipt(result);
    overview.retry();
  }
  async function loadDrafts(file: File) {
    setReading(true);
    setDraftError("");
    try {
      setPrepared(await readPreparedBookings(file, portfolioId));
      setDraftIndex(null);
    } catch (failure) {
      setDraftError(
        failure instanceof Error
          ? failure.message
          : "The booking file could not be opened.",
      );
    } finally {
      setReading(false);
    }
  }
  function showDraft(index: number | null) {
    setDraftIndex(index);
    setReceipt(null);
    setManualVersion((previous) => previous + 1);
    if (index === null) setPrepared(null);
  }
  return (
    <div className="space-y-7">
      <PageHeader
        title="Add transaction"
        eyebrow={portfolioName}
        actions={
          <div className="flex flex-wrap gap-1">
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/portfolio/overview?portfolio=${portfolioId}#portfolio-transactions`}
              >
                View history
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/portfolio/overview?portfolio=${portfolioId}`}>
                <ArrowLeft aria-hidden="true" />
                Portfolio
              </Link>
            </Button>
          </div>
        }
      />
      <div hidden={Boolean(receipt)} className="space-y-3">
        <div
          role="group"
          aria-label="Transaction entry method"
          className="inline-flex max-w-full gap-1 rounded-xl border bg-muted/50 p-1"
        >
          <Button
            size="sm"
            variant={mode === "MANUAL" ? "default" : "ghost"}
            disabled={locked || reading}
            aria-pressed={mode === "MANUAL"}
            onClick={() => setMode("MANUAL")}
          >
            <PencilLine aria-hidden="true" />
            Manual
          </Button>
          <Button
            size="sm"
            variant={mode === "SCREENSHOT" ? "default" : "ghost"}
            disabled={locked || reading || draftIndex !== null}
            aria-pressed={mode === "SCREENSHOT"}
            onClick={() => setMode("SCREENSHOT")}
          >
            <ImagePlus aria-hidden="true" />
            Screenshot (OCR)
          </Button>
        </div>
        <section aria-label="Manual entry" hidden={mode !== "MANUAL"}>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            {!prepared && (
              <details>
                <summary className="cursor-pointer text-muted-foreground">
                  Load prepared bookings
                </summary>
                <label className="mt-2 block text-sm">
                  <span className="sr-only">Load prepared bookings</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={reading || locked}
                    className="max-w-full text-xs file:mr-2 file:rounded-md file:border file:bg-background file:px-2 file:py-1.5 file:font-medium file:text-foreground"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void loadDrafts(file);
                    }}
                  />
                </label>
              </details>
            )}
            {prepared && (
              <>
                <span>
                  {draftIndex === null
                    ? `${prepared.bookings.length} prepared booking${prepared.bookings.length === 1 ? "" : "s"}`
                    : `Draft ${draftIndex + 1} of ${prepared.bookings.length}`}
                </span>
                {draftIndex === null && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={locked}
                    onClick={() => showDraft(0)}
                  >
                    Review first draft
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={locked}
                  onClick={() => {
                    if (draftIndex !== null) showDraft(null);
                    else setPrepared(null);
                  }}
                >
                  Close draft file
                </Button>
              </>
            )}
            {draftError && (
              <p role="alert" className="text-warning">
                {draftError}
              </p>
            )}
            {draft?.source_note && (
              <p className="w-full break-words text-muted-foreground">
                {draft.source_note}
              </p>
            )}
          </div>
          <ActivityCaptureReview
            key={manualVersion}
            portfolioId={portfolioId}
            baseCurrency={baseCurrency}
            overview={overview.data}
            prepared={
              draft && prepared
                ? {
                    booking: draft,
                    sourceId: `portfolio-manual-bookings-v1:${portfolioId}:${prepared.fileHash}:${draftIndex}`,
                  }
                : undefined
            }
            onLock={setLocked}
            onSaved={onSaved}
          />
        </section>
      </div>
      <section
        aria-label="Screenshot entry"
        hidden={mode !== "SCREENSHOT" || Boolean(receipt)}
        className="space-y-4"
      >
        {!source && !reading && !receipt && (
          <Card
            className={`border-dashed p-6 text-center sm:p-10 ${dragging ? "border-primary bg-primary/5" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (event.dataTransfer.files.length === 1)
                void read(event.dataTransfer.files[0]);
              else setError("Choose one screenshot per transaction.");
            }}
          >
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ImagePlus className="size-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-xl font-semibold">
              Import a broker screenshot
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Choose, paste or drop a confirmation for one settled trade,
              dividend or cash movement.
            </p>
            <input
              ref={fileInput}
              type="file"
              accept={activityScreenshotAccept}
              aria-label="Broker screenshot"
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void read(file);
              }}
            />
            <Button className="mt-4" onClick={() => fileInput.current?.click()}>
              <ImagePlus aria-hidden="true" />
              Choose screenshot
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              PNG or JPEG · Up to 10 MB
            </p>
            <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <LockKeyhole className="size-3.5" aria-hidden="true" />
              Your image stays on this device.
            </p>
          </Card>
        )}
        {error && (
          <p role="alert" className="text-sm text-warning">
            {error}
          </p>
        )}
        {reading && (
          <Card className="space-y-3 p-5">
            <p role="status" className="font-medium">
              Reading your screenshot…
            </p>
            <progress
              aria-label="Reading screenshot"
              max={1}
              value={progress || undefined}
              className="block h-2 w-full accent-primary"
            />
            <Button variant="outline" size="sm" onClick={clear}>
              Cancel
            </Button>
          </Card>
        )}
        {source && (
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <Card className="min-w-0 overflow-hidden lg:sticky lg:top-4">
              <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
                <h2 className="font-semibold">Original screenshot</h2>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={locked}
                  onClick={clear}
                >
                  <X aria-hidden="true" />
                  Remove
                </Button>
              </div>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                aria-label="View full-size broker screenshot on this device"
                className="block bg-muted/40 p-2 focus-visible:outline-ring"
              >
                {/* Local object URL contains private image bytes and must bypass image optimization. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={source.url}
                  alt="Original broker confirmation"
                  className="mx-auto max-h-48 w-auto max-w-full object-contain sm:max-h-72 lg:max-h-[65vh]"
                />
              </a>
            </Card>
            {source.fields.multiple || source.fields.unsupported ? (
              <Card className="space-y-3 p-5">
                <h2 className="text-lg font-semibold">
                  Choose a settled transaction
                </h2>
                <p className="text-sm text-muted-foreground">
                  {source.fields.multiple
                    ? "This image contains several transactions. Crop the broker confirmation to a single booking."
                    : "This confirmation describes an unsupported or unsettled transaction. Use its final booking confirmation."}
                </p>
                <Button variant="outline" onClick={clear}>
                  Choose another screenshot
                </Button>
              </Card>
            ) : (
              <ActivityCaptureReview
                key={source.hash}
                portfolioId={portfolioId}
                hash={source.hash}
                initial={source.fields}
                confidence={source.confidence}
                baseCurrency={baseCurrency}
                overview={overview.data}
                onLock={setLocked}
                onSaved={onSaved}
              />
            )}
          </div>
        )}
      </section>
      {receipt && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Check className="size-5 text-primary" aria-hidden="true" />
            {previouslySaved ? "Saved receipt" : "Activity saved"}
          </h2>
          <div className="rounded-lg border">
            <ReceiptRow receipt={receipt} />
          </div>
          <CashReadback
            cash={balances?.find(
              (row) => row.currency === receipt.draft.currency,
            )}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (stagedReceipt) showDraft(nextDraft ? draftIndex + 1 : null);
                else setReceipt(null);
              }}
            >
              {nextDraft ? "Review next draft" : "Add another transaction"}
            </Button>
            <Button asChild variant="outline">
              <Link
                href={`/portfolio/overview?portfolio=${portfolioId}#portfolio-performance`}
              >
                View portfolio
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link
                href={`/portfolio/overview?portfolio=${portfolioId}#portfolio-transactions`}
              >
                Transaction history
              </Link>
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function CashReadback({
  cash,
}: {
  cash?: Overview["cash_valuations"][number];
}) {
  if (cash?.balance == null) return null;
  return (
    <p className="text-sm">
      Current {cash.currency} cash{" "}
      <strong className="tabular-nums">
        {quantity(cash.balance)} {cash.currency}
      </strong>
    </p>
  );
}
