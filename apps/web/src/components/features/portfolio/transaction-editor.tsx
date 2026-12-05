"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  isActivityDraft,
  isActivityPreview,
  sameActivityDraft,
  type ActivityDraft,
} from "@/lib/activity-capture-contracts";
import {
  isTransactionDetail,
  isImportedDraft,
  isExportDraft,
  isExportCorrectionPreview,
  type ExportCorrectionPreview,
  type ExportDraft,
  sameEditableDraft,
  transactionKinds,
  type EditableDraft,
  type ImportedDraft,
  type TransactionDetail,
} from "@/lib/transaction-history";
import { isOverview, isRecord } from "@/lib/domain-contracts";
import { useResearch } from "@/hooks/use-research";
import { ActivityCaptureReview } from "./activity-capture-review";
import { CashEffect } from "./activity-capture-receipt";
import { draftFields } from "./transaction-fields";

const fieldClass =
  "mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-ring";

function ImportedEditor({
  original,
  listing,
  save,
  onSaved,
  onCancel,
  reason,
}: {
  original: ImportedDraft;
  listing: TransactionDetail["listing"];
  save: (d: ImportedDraft) => Promise<void>;
  onSaved: () => void;
  onCancel: () => void;
  reason: string;
}) {
  const [draft, setDraft] = useState(original);
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isTrade = draft.kind === "BUY" || draft.kind === "SELL";
  function preview(event: FormEvent) {
    event.preventDefault();
    if (
      !isImportedDraft(draft) ||
      sameEditableDraft(original, draft) ||
      !reason.trim()
    ) {
      setError(
        !reason.trim()
          ? "Add a reason for this correction."
          : "Change a transaction field before reviewing.",
      );
      return;
    }
    setError("");
    setReview(true);
  }
  async function submit() {
    if (saving) return;
    setSaving(true);
    try {
      await save(draft);
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The correction could not be verified.",
      );
      setReview(false);
    } finally {
      setSaving(false);
    }
  }
  const before = new Map(draftFields(original, listing));
  const after = new Map(draftFields(draft, listing));
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (key) => before.get(key) !== after.get(key),
  );
  return (
    <div className="space-y-3">
      {review ? (
        <>
          <h4 className="font-semibold">Review changes</h4>
          <p className="text-sm text-muted-foreground">
            This corrects the transaction journal. Updating published returns
            requires a separate return review.
          </p>
          <dl className="divide-y rounded-lg border bg-background px-3">
            {changed.map((key) => (
              <div key={key} className="py-2">
                <dt className="text-xs text-muted-foreground">{key}</dt>
                <dd className="text-sm">
                  <del>{before.get(key) ?? "—"}</del>{" "}
                  <span aria-label="changes to">→</span>{" "}
                  <strong>{after.get(key) ?? "—"}</strong>
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={saving || !reason.trim()}
              onClick={() => void submit()}
            >
              {saving ? "Saving…" : "Save correction"}
            </Button>
            <Button
              disabled={saving}
              variant="outline"
              onClick={() => setReview(false)}
            >
              Back to edit
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={preview} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Type
            <select
              value={draft.kind}
              className={fieldClass}
              onChange={(e) => {
                const kind = e.target.value as ImportedDraft["kind"];
                setDraft({
                  ...draft,
                  kind,
                  quantity:
                    kind === "BUY" || kind === "SELL"
                      ? (draft.quantity ?? "")
                      : null,
                });
              }}
            >
              {(["BUY", "SELL", "DIVIDEND", "SPLIT"] as const).map((kind) => (
                <option key={kind} value={kind}>
                  {transactionKinds[kind]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Booking date
            <input
              className={fieldClass}
              required
              type="date"
              value={draft.booking_date}
              onChange={(e) =>
                setDraft({ ...draft, booking_date: e.target.value })
              }
            />
          </label>
          <label className="text-sm font-medium">
            {draft.kind === "SPLIT"
              ? "Split ratio"
              : "Net cash amount · " + draft.currency}
            <input
              required
              className={fieldClass}
              inputMode="decimal"
              pattern="[0-9]+([.,][0-9]+)?"
              value={draft.amount}
              onChange={(e) =>
                setDraft({ ...draft, amount: e.target.value.replace(",", ".") })
              }
            />
          </label>
          {isTrade && (
            <label className="text-sm font-medium">
              Shares
              <input
                required
                className={fieldClass}
                inputMode="decimal"
                pattern="[0-9]+([.,][0-9]+)?"
                value={draft.quantity ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    quantity: e.target.value.replace(",", "."),
                  })
                }
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit">Review changes</Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function ExportEditor({
  original,
  portfolioId,
  reason,
  preview,
  approve,
  onSaved,
  onCancel,
}: {
  original: ExportDraft;
  portfolioId: string;
  reason: string;
  preview: (draft: ExportDraft) => Promise<ExportCorrectionPreview>;
  approve: (draft: ExportDraft, digest: string) => Promise<void>;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(original);
  const [review, setReview] = useState<ExportCorrectionPreview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!reason.trim() || sameEditableDraft(original, draft)) {
      setError(
        !reason.trim()
          ? "Add a reason for this correction."
          : "Change a transaction field before reviewing.",
      );
      return;
    }
    setPending(true);
    setError("");
    try {
      if (review) {
        await approve(review.draft, review.review_sha256);
        onSaved();
      } else setReview(await preview(draft));
    } catch (issue) {
      setError(
        issue instanceof Error
          ? issue.message
          : "The correction could not be verified.",
      );
    } finally {
      setPending(false);
    }
  }
  const trade = draft.kind === "BUY" || draft.kind === "SELL";
  const overview = useResearch(
    `portfolios/${portfolioId}/overview`,
    isOverview,
  );
  const currencies = Array.from(
    new Set([
      original.currency,
      ...(overview.data?.cash_valuations.map((row) => row.currency) ?? []),
    ]),
  );
  const kinds: ExportDraft["kind"][] = original.isin
    ? ["BUY", "SELL", "DIVIDEND"]
    : ["DEPOSIT", "WITHDRAWAL", "INTEREST"];
  const amounts: [
    keyof Pick<
      ExportDraft,
      "gross_cash" | "fees" | "taxes" | "quantity" | "price"
    >,
    string,
  ][] = [
    ["gross_cash", "Gross amount"],
    ["fees", "Fees"],
    ["taxes", "Taxes"],
  ];
  if (trade)
    amounts.push(["quantity", "Quantity"], ["price", "Price per share"]);
  const before = new Map(draftFields(original, null));
  return (
    <form onSubmit={submit} className="space-y-3">
      {review ? (
        <>
          <h4 className="font-semibold">Review changes</h4>
          <CashEffect
            value={review.cash_effect}
            currency={review.draft.currency}
          />
          <dl className="space-y-2 text-sm">
            {draftFields(review.draft, null)
              .filter(([key, after]) => before.get(key) !== after)
              .map(([key, after]) => (
                <div key={key}>
                  <dt className="text-muted-foreground">{key}</dt>
                  <dd>
                    <del>{before.get(key) ?? "—"}</del> →{" "}
                    <strong>{after}</strong>
                  </dd>
                </div>
              ))}
          </dl>
        </>
      ) : (
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Activity type
            <select
              className={fieldClass}
              value={draft.kind}
              onChange={(e) => {
                const kind = e.target.value as ExportDraft["kind"];
                const isTrade = kind === "BUY" || kind === "SELL";
                setDraft({
                  ...draft,
                  kind,
                  quantity: isTrade ? (draft.quantity ?? "") : null,
                  price: isTrade ? (draft.price ?? "") : null,
                });
              }}
            >
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {transactionKinds[kind]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Cash currency
            <select
              className={fieldClass}
              value={draft.currency}
              onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium">
            Booking date
            <input
              required
              type="date"
              className={fieldClass}
              value={draft.booking_date}
              onChange={(e) =>
                setDraft({ ...draft, booking_date: e.target.value })
              }
            />
          </label>
          {amounts.map(([field, label]) => (
            <label key={field} className="text-sm font-medium">
              {label}
              {field !== "quantity" && ` · ${draft.currency}`}
              <input
                required
                inputMode="decimal"
                pattern="[0-9]+([.,][0-9]+)?"
                className={fieldClass}
                value={draft[field] ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [field]: e.target.value.replace(",", "."),
                  })
                }
              />
            </label>
          ))}
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} type="submit">
          {review ? "Save correction" : "Review changes"}
        </Button>
        <Button
          disabled={pending}
          type="button"
          variant="outline"
          onClick={review ? () => setReview(null) : onCancel}
        >
          {review ? "Edit fields" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}

export function TransactionEditor({
  transaction,
  onCancel,
  onReload,
  onSaved,
}: {
  transaction: TransactionDetail;
  onCancel: () => void;
  onReload: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [needsReload, setNeedsReload] = useState("");
  const [busy, setBusy] = useState(false);
  const correctionUrl =
    "/api/research/portfolios/" +
    transaction.portfolio_id +
    "/transactions/" +
    transaction.id +
    "/corrections";
  async function request(url: string, body: unknown, write: boolean) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      const message = write
        ? "The save could not be verified. Reload the transaction and check its correction history."
        : "The preview is unavailable. Try again.";
      if (write) setNeedsReload(message);
      throw new Error(message);
    }
    if (!response.ok) {
      if (response.status === 409) {
        const conflict: unknown = await response.json().catch(() => null);
        const message =
          isRecord(conflict) && conflict.code === "DUPLICATE"
            ? "Another transaction already matches these fields or broker reference. Check transaction history before editing again."
            : "This booking changed. Reload the transaction and review its latest version.";
        setNeedsReload(message);
        throw new Error(message);
      }
      const message =
        response.status === 422
          ? "Check the booking date, amounts and reason against the original transaction."
          : response.status === 403 || response.status === 401
            ? "Owner access is required to correct a transaction."
            : "The correction could not be verified. Reload the transaction to check its history.";
      if (write && response.status >= 500) setNeedsReload(message);
      throw new Error(message);
    }
    try {
      return (await response.json()) as unknown;
    } catch {
      if (write)
        setNeedsReload(
          "The save could not be verified. Reload the transaction to check its history.",
        );
      throw new Error("The response could not be verified.");
    }
  }
  async function preview(draft: ActivityDraft) {
    if (!reason.trim()) throw new Error("Add a reason for this correction.");
    const result = await request(
      correctionUrl + "/preview",
      { expected_version_sha256: transaction.version_sha256, draft },
      false,
    );
    if (!isActivityPreview(result) || !sameActivityDraft(draft, result.draft))
      throw new Error("The preview could not be verified.");
    return result;
  }
  async function save(draft: EditableDraft, reviewedDigest?: string) {
    if (!reason.trim()) throw new Error("Add a reason for this correction.");
    setBusy(true);
    try {
      const result = await request(
        correctionUrl,
        {
          expected_version_sha256: transaction.version_sha256,
          reason: reason.trim(),
          ...(reviewedDigest ? { expected_review_sha256: reviewedDigest } : {}),
          draft,
        },
        true,
      );
      if (
        !isTransactionDetail(result) ||
        result.id !== transaction.id ||
        result.portfolio_id !== transaction.portfolio_id ||
        result.revision !== transaction.revision + 1 ||
        !sameEditableDraft(draft, result.draft)
      ) {
        const message =
          "The saved revision could not be verified. Reload its history before trying again.";
        setNeedsReload(message);
        throw new Error(message);
      }
    } finally {
      setBusy(false);
    }
  }
  if (needsReload)
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-destructive">
          {needsReload}
        </p>
        <Button variant="outline" onClick={onReload}>
          Reload transaction
        </Button>
      </div>
    );
  return (
    <div className="space-y-4 rounded-lg border bg-card p-3 sm:p-4">
      <h3 className="font-semibold">Edit transaction</h3>
      <label className="block text-sm font-medium">
        Reason for correction
        <input
          type="text"
          required
          disabled={busy}
          maxLength={240}
          className={fieldClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {transaction.source === "CAPTURE" &&
        isActivityDraft(transaction.draft) && (
          <ActivityCaptureReview
            portfolioId={transaction.portfolio_id}
            edit={{
              receipt: {
                id: transaction.id,
                listing: transaction.listing,
                draft: transaction.draft,
              },
              preview,
              approve: async (reviewed) =>
                save(reviewed.draft, reviewed.review_sha256),
              onCancel,
              onSaved,
            }}
          />
        )}
      {transaction.source === "PARQET_EXPORT" &&
        isExportDraft(transaction.draft) && (
          <ExportEditor
            portfolioId={transaction.portfolio_id}
            original={transaction.draft}
            reason={reason}
            onSaved={onSaved}
            onCancel={onCancel}
            approve={save}
            preview={async (draft) => {
              const result = await request(
                correctionUrl + "/preview",
                { expected_version_sha256: transaction.version_sha256, draft },
                false,
              );
              if (
                !isExportCorrectionPreview(result) ||
                !sameEditableDraft(draft, result.draft)
              )
                throw new Error(
                  "The export correction preview could not be verified.",
                );
              return result;
            }}
          />
        )}
      {transaction.source === "IMPORTED" &&
        isImportedDraft(transaction.draft) && (
          <ImportedEditor
            original={transaction.draft}
            listing={transaction.listing}
            reason={reason}
            onCancel={onCancel}
            save={save}
            onSaved={onSaved}
          />
        )}
    </div>
  );
}
