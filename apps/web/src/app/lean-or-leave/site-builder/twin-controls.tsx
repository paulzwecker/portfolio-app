import { useState, useRef, useEffect } from "react";
import { ExternalLink, History, X, FolderOpen } from "lucide-react";
import { describe, listVersions, ProjectError, readCloud } from "./project-api";
import {
  type ProjectDocument,
  type Version,
  compatible,
} from "./project-model";
import { publishTwin, saveTwin, type Twin } from "./twin-api";
import "./twin.css";

export function TwinControls({
  initial,
  current,
  temporary,
  recipeOpen,
  onRestore,
}: {
  initial: Twin;
  current: ProjectDocument;
  temporary: boolean;
  recipeOpen: boolean;
  onRestore: (initial: Twin, draft: ProjectDocument) => void;
}) {
  const [record, update] = useState(initial.record);
  const [saved, sync] = useState(initial.document);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const [versions, list] = useState<Version[]>([]);
  const [panel, show] = useState<"publish" | "history">();
  const dialog = useRef<HTMLDialogElement>(null);
  const dirty =
    saved.site !== current.site ||
    saved.study !== current.study ||
    saved.backlog !== current.backlog;
  const revision = record?.revision ?? 0;
  const live = record?.published_revision;
  const localOnly = temporary || recipeOpen;
  const blocked = busy || dirty || !record || revision === live || localOnly;
  const validPlan = !saved.study || compatible(saved.site, saved.study);
  useEffect(() => {
    if (!dirty && !busy) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, busy]);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  function close() {
    show(undefined);
    warn("");
  }
  async function run(task: () => Promise<void>) {
    working(true);
    warn("");
    try {
      await task();
    } catch (e) {
      warn(
        e instanceof ProjectError && e.status === 409
          ? "This draft has changed in another tab. Reload the latest draft before saving or publishing. Reloading discards unsaved edits."
          : describe(e),
      );
    } finally {
      working(false);
    }
  }
  async function save() {
    const next = await saveTwin(revision, current);
    update(next);
    sync(current);
  }
  async function publish() {
    if (blocked || !validPlan) return;
    await publishTwin(revision);
    update({ ...record, published_revision: revision, shared: true });
    close();
  }
  async function restore(n: number) {
    if (!record || dirty || localOnly) return;
    const previous = await readCloud(record.id, n);
    onRestore({ document: saved, record }, previous.document);
  }
  const alert = error && (
    <p role="alert" className="ft-error">
      {error}
    </p>
  );
  return (
    <>
      <div className="ft-toolbar">
        <a
          className="ft-plants"
          href="/lean-lab/factory-twin/plants"
          aria-label="My plants"
          title="My plants"
        >
          <FolderOpen size={16} />
          <span>My plants</span>
        </a>
        <strong role="status">
          {busy
            ? "Working…"
            : dirty
              ? "Unsaved changes"
              : live === revision
                ? "Published"
                : record
                  ? "Draft saved"
                  : "Private draft"}
          {temporary && <small>Experiment · this tab only</small>}
          {recipeOpen && <small>Recipe in progress · this tab only</small>}
        </strong>
        <a
          href="?view=published"
          target="_blank"
          rel="noopener noreferrer"
          title="View published plant"
          aria-label="View published plant"
        >
          <ExternalLink size={16} />
          <span>View public plant</span>
        </a>
        <button
          title="Version history"
          aria-label="Version history"
          disabled={busy}
          onClick={() => {
            show("history");
            list([]);
            warn("");
            if (record)
              void run(async () => list(await listVersions(record.id)));
          }}
        >
          <History size={17} />
        </button>
        <button
          disabled={busy || (!dirty && !!record)}
          title="Save the plant, plan, horizon and pinned baseline. Experiments and unfinished recipes stay in this tab."
          onClick={() => void run(save)}
        >
          Save draft
        </button>
        <button
          className="ft-primary"
          disabled={blocked}
          title={
            localOnly
              ? "Leave the experiment and finish any recipes first"
              : dirty || !record
                ? "Save the draft first"
                : "Review before publishing"
          }
          onClick={() => {
            warn("");
            show("publish");
          }}
        >
          Publish
        </button>
      </div>
      {!panel && alert}
      <dialog
        className="ft-dialog"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
        aria-labelledby="ft-title"
      >
        <button
          disabled={busy}
          className="sb-icon"
          aria-label="Close"
          onClick={close}
        >
          <X size={18} />
        </button>
        {panel === "publish" ? (
          <>
            <h2 id="ft-title">Publish this draft?</h2>
            <p>
              Anyone with the plant link will see revision {revision} of{" "}
              <strong>{saved.site.name}</strong>. Future edits stay private
              until you publish again. Temporary experiments are excluded.
            </p>
            <p>
              This includes the layout, object names and IDs, recipes,
              processes, cargo quantities and exceptions, staffing, orders and
              simulation settings. Cargo unit, lot and carrier identifiers are
              replaced with anonymous codes. Only publish data you are allowed
              to share.
            </p>
            <p>
              Operator codes and anonymous role labels replace names. Notes,
              sources, draft history, the selected horizon and pinned baselines
              stay private.
            </p>
            {!validPlan && (
              <p role="alert">
                Repair missing routes or equipment in Simulation before
                publishing.
              </p>
            )}
            {alert}
            <footer>
              <button disabled={busy} onClick={close}>
                Cancel
              </button>
              <button
                className="ft-primary"
                disabled={blocked || !validPlan}
                onClick={() => void run(publish)}
              >
                Publish now
              </button>
            </footer>
          </>
        ) : (
          <>
            <h2 id="ft-title">Version history</h2>
            <p>
              {live
                ? "Revision " + live + " is public."
                : "The original plant is public."}{" "}
              History keeps the first save and published versions. Each private
              save replaces the draft. Restore opens an unsaved draft.
            </p>
            {dirty && <p>Save your changes before restoring a version.</p>}
            {localOnly && (
              <p>
                Leave the experiment and finish any recipes before restoring.
              </p>
            )}
            {busy && <p role="status">Loading…</p>}
            {!record && <p>Save a draft to start its history.</p>}
            {alert}
            <ul>
              {versions.map((v) => (
                <li key={v.revision}>
                  <div>
                    Revision {v.revision}
                    {v.revision === live && " · Public"}
                    {v.revision === revision && " · Latest"}
                    <small>
                      {new Date(v.created_at).toLocaleString("en-GB")}
                    </small>
                  </div>
                  <button
                    disabled={
                      busy || dirty || localOnly || v.revision === revision
                    }
                    onClick={() => void run(() => restore(v.revision))}
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
            <a
              href="/lean-or-leave/site-builder"
              rel="noopener noreferrer"
              target="_blank"
            >
              Previous projects <ExternalLink size={14} />
            </a>
          </>
        )}
      </dialog>
    </>
  );
}
