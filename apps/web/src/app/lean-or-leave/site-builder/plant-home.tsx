import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  ChevronRight,
  DraftingCompass,
  Factory,
  FileUp,
  FolderOpen,
  LockKeyhole,
  Plus,
  Search,
  X,
  Map,
  PencilRuler,
} from "lucide-react";
import { baselineV7Study } from "./baseline-v7";
import { emptySite } from "./example";
import { parseProject } from "./storage";
import { createProject, describe, listProjects } from "./project-api";
import {
  projectKinds,
  type Project,
  type ProjectInfo,
  type ProjectDocument,
  isInfo,
} from "./project-model";
import "./plant-home.css";

export const plantsPath = "/lean-lab/factory-twin/plants";
export const previewPath = "/lean-lab/factory-twin/plant?view=plant-preview";

type Start = "new" | "import" | "example";
type StartMode =
  | { preview: (doc: ProjectDocument) => void; onCreated?: never }
  | { preview?: never; onCreated: (project: Project) => void };

function StartPlant({
  mode,
  start,
  close,
}: {
  mode: Start;
  start: StartMode;
  close: () => void;
}) {
  const { preview } = start;
  const ref = useRef<HTMLDialogElement>(null);
  const [name, rename] = useState(mode === "example" ? "Prepreg example" : "");
  const [imported, select] = useState<ProjectDocument>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const loading = useRef(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function file(input: HTMLInputElement) {
    const source = input.files?.[0];
    if (!source || loading.current) return;
    loading.current = true;
    select(undefined);
    fail("");
    setBusy(true);
    try {
      if (source.size > 8000000)
        throw Error("Choose a plant file smaller than 8 MB.");
      const site = parseProject(await source.text());
      select({ site });
      rename(site.name.slice(0, 120));
    } catch (e) {
      fail(describe(e));
    } finally {
      input.value = "";
      setBusy(false);
      loading.current = false;
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading.current || !name.trim()) return;
    const values = new FormData(event.currentTarget);
    loading.current = true;
    setBusy(true);
    fail("");
    try {
      let doc: ProjectDocument;
      if (mode === "example") {
        const { site, plan, options } = baselineV7Study();
        doc = { site, study: { plan, options } };
      } else if (mode === "import") {
        if (!imported) throw Error("Choose a Factory Twin plant file first.");
        doc = imported;
      } else {
        doc = {
          site: {
            ...emptySite(),
            width: Number(values.get("width")),
            height: Number(values.get("depth")),
          },
        };
      }
      doc = { ...doc, site: { ...doc.site, name: name.trim() } };
      if (preview) {
        preview(doc);
        return;
      }
      start.onCreated(await createProject("work", name.trim(), doc));
    } catch (e) {
      fail(describe(e));
      loading.current = false;
      setBusy(false);
    }
  }
  const title =
    mode === "new"
      ? "Create new plant"
      : mode === "import"
        ? "Import plant"
        : "Copy example plant";
  return (
    <dialog
      className="ph-start"
      aria-labelledby="ph-title"
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2 id="ph-title">{title}</h2>
          <button
            aria-label="Close"
            type="button"
            disabled={busy}
            onClick={close}
          >
            <X size={20} />
          </button>
        </header>
        {mode === "import" && (
          <>
            <label>
              Plant file (.json)
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(e) => void file(e.currentTarget)}
              />
            </label>
            <p>
              {imported
                ? [
                    imported.site.assets.length + " map objects",
                    imported.site.materials?.length ?? 0,
                  ].join(" · ") + " materials"
                : "Use a plant export from Project. Plans, experiments and background images stay separate."}
            </p>
          </>
        )}
        {mode === "example" && (
          <p>
            Start with The Plant, including sample products, operators and
            customer orders.
          </p>
        )}
        {(mode !== "import" || imported) && (
          <label>
            Plant name
            <input
              required
              maxLength={120}
              value={name}
              onChange={(e) => rename(e.currentTarget.value)}
              placeholder="e.g. Resin plant"
              disabled={busy}
            />
          </label>
        )}
        {mode === "new" && (
          <>
            <div className="ph-dimensions">
              <label>
                Width (m)
                <input
                  type="number"
                  name="width"
                  min="1"
                  max="10000"
                  step="any"
                  defaultValue="160"
                  required
                  disabled={busy}
                />
              </label>
              <label>
                Depth (m)
                <input
                  type="number"
                  name="depth"
                  min="1"
                  max="10000"
                  step="any"
                  defaultValue="100"
                  required
                  disabled={busy}
                />
              </label>
            </div>
            <p>Start with an empty map. You can adjust the dimensions later.</p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="ph-notice">
          {preview ? (
            <>
              <DraftingCompass size={17} />
              Local preview. Export before leaving to keep your map.
            </>
          ) : (
            <>
              <LockKeyhole size={17} />
              Private copy with autosave. Operators are stored as codes.
            </>
          )}
        </div>
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            className="ph-primary"
            disabled={busy || !name.trim() || (mode === "import" && !imported)}
          >
            {busy
              ? "Working…"
              : mode === "import"
                ? "Import as new plant"
                : mode === "new"
                  ? "Create plant"
                  : "Create copy"}{" "}
            <ArrowRight size={17} />
          </button>
        </footer>
      </form>
    </dialog>
  );
}

function SavedPlants({ publishing }: { publishing: boolean }) {
  const [rows, set] = useState<ProjectInfo[]>();
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  const [query, filter] = useState("");
  useEffect(() => {
    let active = true;
    void listProjects()
      .then((items) => {
        if (!Array.isArray(items) || !items.every(isInfo))
          throw Error("Unable to read the project list.");
        if (active) set(items);
      })
      .catch((e) => {
        if (active) fail(describe(e));
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const visible = rows?.filter((p) =>
    p.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="ph-list" aria-labelledby="ph-saved">
      <div>
        <h2 id="ph-saved">Open plant</h2>
        {!!rows?.length && (
          <label>
            <Search size={16} />
            <input
              aria-label="Search plants"
              type="search"
              value={query}
              onChange={(e) => filter(e.target.value)}
              placeholder="Search plants"
            />
          </label>
        )}
      </div>
      {error ? (
        <div role="alert">
          {error}
          <button
            onClick={() => {
              fail("");
              retry((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      ) : !visible ? (
        <p role="status">Loading plants…</p>
      ) : visible.length ? (
        visible.map((p) => (
          <a key={p.id} href={plantsPath + "?project=" + p.id}>
            <Map size={19} />
            <strong>{p.name}</strong>
            <span>
              {projectKinds[p.kind]} · R{p.revision}
            </span>
            <time dateTime={p.updated_at}>
              {new Date(p.updated_at).toLocaleDateString("en-GB", {
                dateStyle: "medium",
              })}
            </time>
            <ChevronRight size={17} />
          </a>
        ))
      ) : (
        <p>
          {rows?.length
            ? "No plants match your search."
            : "New plants will appear here as you create them."}
        </p>
      )}
      {publishing && (
        <a className="ph-draft" href="/lean-lab/factory-twin/plant">
          <Factory size={19} />
          <strong>The Plant</strong>
          <span>Publication draft</span>
          <ChevronRight size={17} />
        </a>
      )}
    </section>
  );
}

export function PlantHome(props: StartMode & { publishing?: boolean }) {
  const { preview, publishing = true } = props;
  const [mode, show] = useState<Start>();
  return (
    <div className="sb ph-shell" lang="en">
      <header className="sb-header">
        <div className="sb-identity">
          <a aria-label="Back to Factory Twin" href="/lean-lab/factory-twin">
            <ArrowLeft size={18} />
          </a>
          <div className="sb-logo">
            <Factory size={22} />
          </div>
          <b>Factory Twin</b>
        </div>
        <span>
          {preview ? (
            <>
              <DraftingCompass size={15} />
              Local preview
            </>
          ) : (
            <>
              <LockKeyhole size={15} />
              Private workspace
            </>
          )}
        </span>
      </header>
      <main>
        <h1>My plants</h1>
        <p>
          {preview
            ? "Explore the editor with sample data. Changes stay in this tab."
            : "Create a digital twin or pick up where you left off."}
        </p>
        <div className="ph-options">
          <button onClick={() => show("new")}>
            <PencilRuler />
            <strong>Create new plant</strong>
            <span>Start with an empty map.</span>
            <Plus size={19} />
          </button>
          <button onClick={() => show("import")}>
            <FileUp />
            <strong>Import plant</strong>
            <span>Open a plant file as a new copy.</span>
            <ArrowRight size={19} />
          </button>
          <button onClick={() => show("example")}>
            <Boxes />
            <strong>Explore example</strong>
            <span>Copy a working prepreg factory.</span>
            <ArrowRight size={19} />
          </button>
        </div>
        {!preview && <SavedPlants publishing={publishing} />}
        {!preview && (
          <a className="ph-archive" href="/lean-or-leave/site-builder">
            <FolderOpen size={16} />
            Project archive and local draft
          </a>
        )}
      </main>
      {mode && (
        <StartPlant mode={mode} start={props} close={() => show(undefined)} />
      )}
    </div>
  );
}
