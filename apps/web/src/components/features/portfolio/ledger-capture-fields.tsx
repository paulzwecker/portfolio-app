"use client";

import { useEffect, useRef, useState } from "react";
import {
  activityKinds,
  type ActivityDraft,
} from "@/lib/activity-capture-contracts";
import { hashOpeningStatement } from "./ledger-opening-draft";
import type { SettledActivityDraft } from "./ledger-settled-activity";

const field =
  "mt-1 block w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm";

export function LedgerCaptureFields({
  entry,
  source,
  ticker,
  update,
}: {
  entry: SettledActivityDraft;
  source: ActivityDraft;
  ticker?: string;
  update: (patch: Partial<SettledActivityDraft>) => void;
}) {
  const [error, setError] = useState("");
  const hashVersion = useRef(0);
  useEffect(
    () => () => {
      hashVersion.current += 1;
    },
    [],
  );
  const attachStatement = async (file?: File) => {
    const version = ++hashVersion.current;
    update({ sourceSha256: "" });
    setError("");
    if (!file) return;
    try {
      const digest = await hashOpeningStatement(file);
      if (version !== hashVersion.current) return;
      if (digest === source.source_sha256) {
        setError("Choose an independent statement that confirms this booking.");
        return;
      }
      update({ sourceSha256: digest });
    } catch (failure) {
      if (version === hashVersion.current)
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not read the statement.",
        );
    }
  };
  return (
    <>
      <dl className="text-sm md:col-span-2">
        <dt className="font-medium">
          {activityKinds[source.kind]}
          {ticker && ` · ${ticker}`}
        </dt>
        <dd className="text-muted-foreground">
          {source.net_cash != null
            ? `Net dividend ${source.net_cash} ${source.currency}`
            : source.gross_cash
              ? `Gross ${source.gross_cash} ${source.currency} · Fees ${source.fees} · Tax ${source.taxes}`
              : `${source.amount} ${source.currency}`}
          {source.quantity && ` · ${source.quantity} shares`}
        </dd>
      </dl>
      {(source.kind === "BUY" || source.kind === "SELL") &&
        (
          [
            ["Trade date", "tradeDate", source.trade_date],
            ["Settlement date", "settlementDate", source.settlement_date],
          ] as const
        ).map(([label, key, confirmed]) =>
          confirmed ? null : (
            <label key={key} className="text-sm">
              {label}
              <input
                type="date"
                className={field}
                value={entry[key] ?? ""}
                onChange={(event) => update({ [key]: event.target.value })}
              />
            </label>
          ),
        )}
      {entry.needsStatement && (
        <>
          <label className="text-sm md:col-span-2">
            {source.net_cash != null
              ? "Itemized dividend statement"
              : "Broker statement"}{" "}
            (up to 10 MiB)
            <input
              className={field}
              type="file"
              onChange={(event) =>
                void attachStatement(event.target.files?.[0])
              }
            />
            <span className="text-xs text-muted-foreground">
              The file stays on this device.
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-warning md:col-span-2">
              {error}
            </p>
          )}
        </>
      )}
      {source.net_cash != null &&
        (
          [
            ["Gross dividend cash", "grossCash"],
            ["Fees", "fees"],
            ["Taxes withheld", "taxes"],
          ] as const
        ).map(([label, key]) => (
          <label key={key} className="text-sm">
            {label}
            <input
              className={field}
              inputMode="decimal"
              value={entry[key] ?? ""}
              onChange={(event) => update({ [key]: event.target.value })}
            />
          </label>
        ))}
    </>
  );
}
