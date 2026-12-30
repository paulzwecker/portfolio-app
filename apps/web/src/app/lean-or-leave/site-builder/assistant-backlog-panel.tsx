import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  PanelTopOpen,
  PanelTopClose,
  Download,
  ListChecks,
  LocateFixed,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import type {
  BacklogBoard as Board,
  BacklogEntry,
  BacklogFields,
  BacklogRow,
} from "./assistant-backlog";
import "./assistant-backlog-panel.css";

type BacklogBoard = Board & { discuss: (id: string) => void };
const kinds = {
  component: "Missing component",
  model: "Model gap",
  evidence: "Evidence",
};
const priorities = { high: "High", medium: "Medium", low: "Low" };
const statuses = { open: "Open", resolved: "Resolved", dismissed: "Dismissed" };
const sources = {
  check: "Process check",
  assistant: "Assistant",
  manual: "Manual entry",
};
const state = {
  current: "Still detected in the confirmed process",
  cleared: "No longer detected. Reopens if the gap returns.",
  unavailable:
    "The linked item is unavailable. Check the scope before deciding.",
  unverified: "Requires review",
};
const fields = [
  ["component", "Missing item", 100, "What is needed?"],
  ["purpose", "Purpose", 300, "What would this make possible?"],
  ["rationale", "Priority reason", 240, "What depends on it?"],
  ["question", "Question", 240, "What should we clarify next?"],
] as const;

function EntryForm({
  board,
  item,
  close,
}: {
  board: BacklogBoard;
  item?: BacklogEntry;
  close: (saved?: BacklogFields) => void;
}) {
  const [error, warn] = useState("");
  const scope = item
    ? item.scope
    : board.processes.find((p) => p.id === board.selected)?.name;
  return (
    <form
      className="ftb-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (board.busy) return;
        const data = new FormData(event.currentTarget);
        const values = Object.fromEntries(data) as BacklogFields;
        const message = board.save(values, item?.id);
        if (message) warn(message);
        else close(values);
      }}
    >
      <div className="ftb-tools">
        <strong>{item ? "Edit item" : "Add item"}</strong>
        <span title={scope}>{scope || "Plant"}</span>
        <button type="button" onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className="fta-primary" disabled={board.busy}>
          <Check size={14} />
          {item ? "Save changes" : "Save item"}
        </button>
      </div>
      {error && (
        <p className="fta-alert" role="alert">
          {error}
        </p>
      )}
      <fieldset disabled={board.busy}>
        <label>
          Type
          <select
            aria-label="Type"
            name="kind"
            defaultValue={item?.kind ?? "component"}
          >
            {Object.entries(kinds).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            aria-label="Priority"
            name="priority"
            defaultValue={item?.priority ?? "medium"}
          >
            {Object.entries(priorities).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {fields.map(([name, label, maxLength, placeholder]) => (
          <label key={name}>
            {label}
            <input
              type="text"
              name={name}
              defaultValue={item?.[name]}
              required
              maxLength={maxLength}
              placeholder={placeholder}
            />
          </label>
        ))}
      </fieldset>
    </form>
  );
}

function Details({
  row,
  board,
  edit,
  change,
}: {
  row: BacklogRow;
  board: BacklogBoard;
  edit: () => void;
  change: (status: BacklogEntry["status"]) => void;
}) {
  const disabled = board.busy;
  return (
    <div className="ftb-details">
      <div>
        <strong>Priority reason</strong>
        {row.rationale}
      </div>
      <div>
        <strong>Question</strong>
        {row.question}
      </div>
      {row.currentReason && (
        <div className="ftb-current">
          <strong>Latest check</strong>
          {row.currentReason}
        </div>
      )}
      <small>
        {sources[row.source]} · {state[row.live]}
      </small>
      <div className="ftb-actions">
        <button type="button" disabled={disabled} onClick={edit}>
          <Pencil size={14} />
          Edit
        </button>
        {row.canLocate && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => board.locate(row.id)}
          >
            <LocateFixed size={14} />
            Show in model
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={() => board.discuss(row.id)}
        >
          <MessageSquare size={14} />
          Discuss
        </button>
        {row.status === "open" ? (
          <>
            {!row.rule && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => change("resolved")}
              >
                <Check size={14} />
                Mark resolved
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => change("dismissed")}
            >
              <X size={14} />
              Dismiss
            </button>
          </>
        ) : (
          row.live !== "cleared" && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => change("open")}
            >
              <RotateCcw size={14} />
              Reopen
            </button>
          )
        )}
        {row.status === "dismissed" && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (
                window.confirm(
                  "Remove “" +
                    row.component +
                    "” from the backlog? A later process check may flag it again.",
                )
              )
                board.remove(row.id);
            }}
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

export function BacklogPanel({ board }: { board: BacklogBoard }) {
  const [status, filterStatus] = useState("open");
  const [kind, filterKind] = useState("all");
  const [selected, expand] = useState<string>();
  const [draft, edit] = useState<{ item?: BacklogEntry }>();
  const detailsId = useId();
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (draft) panel.current?.scrollTo(0, 0);
  }, [draft]);
  const rows = board.rows.filter(
    (row) =>
      (status === "all" || status === row.status) &&
      (kind === "all" || kind === row.kind),
  );
  const open = board.rows.filter((r) => r.status === "open");
  function reset() {
    filterStatus("all");
    filterKind("all");
  }
  function toggle(id: string) {
    expand(id === selected ? undefined : id);
    // Keep focus in the drawer even when an expanded row reaches its bottom.
    requestAnimationFrame(() => {
      const view = panel.current;
      const details = document.getElementById(detailsId);
      const row = details?.previousElementSibling;
      if (!view || !details || !row) return;
      const frame = view.getBoundingClientRect();
      const bottom = details.getBoundingClientRect().bottom - frame.bottom;
      const header = view.querySelector("thead")?.offsetHeight ?? 0;
      const top = row.getBoundingClientRect().top - frame.top - header;
      view.scrollTop += Math.min(top, Math.max(bottom, 0));
    });
  }
  return (
    <section
      className="fta-scroll ftb"
      aria-label="Component backlog"
      ref={panel}
    >
      {draft ? (
        <EntryForm
          board={board}
          item={draft.item}
          close={(saved) => {
            if (saved) {
              if (!draft.item) filterStatus("open");
              if (kind !== "all" && kind !== saved.kind) filterKind("all");
            }
            edit(undefined);
          }}
        />
      ) : (
        <>
          <div className="ftb-tools ftb-controls">
            <div className="ftb-process">
              <select
                aria-label="Process to check"
                value={board.selected}
                onChange={(e) => board.select(e.target.value)}
                disabled={board.busy || !board.processes.length}
              >
                {!board.processes.length && (
                  <option value="">No process available</option>
                )}
                {board.processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={board.busy || !board.selected}
                onClick={() => {
                  filterStatus("open");
                  filterKind("all");
                  board.check();
                  panel.current?.scrollTo(0, 0);
                }}
                className="fta-primary"
              >
                <ListChecks size={16} />
                Check process
              </button>
            </div>
            <div className="ftb-filters">
              <select
                aria-label="Backlog status"
                value={status}
                onChange={(e) => filterStatus(e.target.value)}
              >
                <option value="all">All · {board.rows.length}</option>
                {Object.entries(statuses).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label} ·{" "}
                    {board.rows.filter((row) => row.status === v).length}
                  </option>
                ))}
              </select>
              <select
                aria-label="Backlog type"
                value={kind}
                onChange={(e) => filterKind(e.target.value)}
              >
                <option value="all">All types</option>
                {Object.entries(kinds).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Add item"
                title="Add item"
                onClick={() => edit({})}
                disabled={board.busy}
              >
                <Plus size={16} />
                <span>Add item</span>
              </button>
              <button
                type="button"
                aria-label="Export backlog CSV"
                title="Export all items as CSV"
                onClick={board.download}
                disabled={!board.rows.length}
              >
                <Download size={15} />
                <span>CSV</span>
              </button>
            </div>
          </div>
          <p role="status" className="ftb-summary">
            <span>
              {board.notice
                ? board.notice + " · "
                : "Checks use the current plant. Pending changes are excluded. "}
              {board.preview
                ? "Preview only · Changes stay in this tab."
                : "Private · Saved with the draft."}
            </span>
            {!!open.length && (
              <b>
                {open.filter((r) => r.priority === "high").length} high priority
                · {open.length} open
              </b>
            )}
          </p>
          {!rows.length ? (
            <div className="ftb-empty">
              {board.rows.length ? (
                <>
                  <strong>No items match these filters</strong>
                  <button type="button" onClick={reset}>
                    Show all items
                  </button>
                </>
              ) : (
                <>
                  <strong>What’s missing from the model?</strong>
                  <p>
                    Check a process to find gaps or record a missing component
                    yourself.
                  </p>
                </>
              )}
            </div>
          ) : (
            <table aria-label="Backlog items">
              <thead>
                <tr>
                  {[
                    "Missing item",
                    "Purpose",
                    "Scope",
                    "Priority",
                    "Status",
                  ].map((title) => (
                    <th key={title} scope="col">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              {rows.map((row) => {
                const active = selected === row.id;
                return (
                  <tbody key={row.id}>
                    <tr className="ftb-row" data-active={active}>
                      <th scope="row">
                        <button
                          type="button"
                          aria-expanded={active}
                          aria-controls={active ? detailsId : undefined}
                          onClick={() => toggle(row.id)}
                        >
                          {active ? (
                            <PanelTopClose size={14} />
                          ) : (
                            <PanelTopOpen size={14} />
                          )}
                          {row.component}
                        </button>
                        <small data-type={row.kind}>{kinds[row.kind]}</small>
                      </th>
                      <td>{row.purpose}</td>
                      <td>{row.scope || "Plant"}</td>
                      <td>
                        <span data-rank={row.priority}>
                          {priorities[row.priority]}
                        </span>
                      </td>
                      <td>{statuses[row.status]}</td>
                    </tr>
                    {active && (
                      <tr id={detailsId}>
                        <td colSpan={5}>
                          <Details
                            board={board}
                            row={row}
                            edit={() => edit({ item: row })}
                            change={(value) => {
                              board.status(row.id, value);
                              expand(undefined);
                            }}
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>
          )}
        </>
      )}
    </section>
  );
}
