"use client";

import { useState } from "react";
import { useResearch } from "@/hooks/use-research";
import { Button } from "@/components/ui/button";
import { type EarningsInbox, isReleaseDrafts } from "@/lib/earnings-inbox";
import { EarningsPublicationForm } from "./earnings-publication-form";

export function ReleaseCheckPanel({
  portfolio,
  snapshot,
  rows,
  refresh,
  focusDraftId,
}: {
  portfolio: string;
  snapshot: string;
  rows: EarningsInbox["rows"];
  refresh: () => void;
  focusDraftId?: string;
}) {
  const endpoint = `portfolios/${portfolio}/earnings-inbox`;
  const drafts = useResearch(endpoint + "/drafts", isReleaseDrafts);
  const [issuer, setIssuer] = useState<string>();
  const busy = issuer !== undefined;
  const [status, setStatus] = useState<string[]>([]);
  const scope = new Map(
    rows
      .filter((row) => row.release_check_available)
      .map((row) => [row.listing_id, row.listing]),
  );
  const listingNames = new Set(rows.map(({ listing }) => listing));
  const visibleDrafts = Array.isArray(drafts.data)
    ? drafts.data.filter(
        (draft) =>
          listingNames.has(draft.listing) &&
          (!focusDraftId || draft.id === focusDraftId),
      )
    : undefined;
  async function check() {
    setStatus([]);
    try {
      for (const [id, name] of scope) {
        setIssuer(name);
        try {
          const res = await fetch(`/api/research/${endpoint}/check/${id}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
          if (!res.ok) throw new Error();
          const result = await res.json();
          setStatus((old) => [...old, `${name}: ${result.message}`]);
        } catch {
          setStatus((old) => [
            ...old,
            `${name}: check failed. Verify the SEC or agent configuration and retry.`,
          ]);
        }
      }
    } finally {
      setIssuer(undefined);
      drafts.retry();
    }
  }
  return (
    <section className="space-y-2" aria-label="Issuer release drafts">
      <Button disabled={busy || !scope.size} onClick={() => void check()}>
        {busy ? "Checking issuers…" : "Check for new releases"}
      </Button>
      {busy && (
        <p role="status" className="text-sm text-muted-foreground">
          Checking {issuer} · {status.length} of {scope.size} finished.
          Reviewing a new filing can take several minutes.
        </p>
      )}
      <div aria-live="polite">
        {status.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {drafts.error && (
        <p role="alert">
          Release drafts could not be loaded.{" "}
          <button onClick={drafts.retry}>Retry</button>
        </p>
      )}
      {focusDraftId && visibleDrafts?.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          The selected earnings draft is no longer pending.
        </p>
      )}
      {visibleDrafts?.map((draft) =>
        draft.superseded_by ? (
          <p
            key={draft.id}
            className="break-words text-sm text-muted-foreground"
          >
            {draft.listing} · {draft.accession} superseded by{" "}
            {draft.superseded_by}
          </p>
        ) : (
          <EarningsPublicationForm
            key={draft.id}
            portfolio={portfolio}
            snapshot={snapshot}
            draft={draft}
            initiallyOpen={draft.id === focusDraftId}
            refresh={() => {
              drafts.retry();
              refresh();
            }}
          />
        ),
      )}
    </section>
  );
}
