import { plantDefaults } from "./resource-sources";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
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
  X,
  Map,
  PencilRuler,
} from "lucide-react";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { baselineV7Study } from "./baseline-v7";
import { exampleResources } from "./resource-example";
import { emptySite } from "./example";
import { validateProject } from "./storage";
import { readStudy, STUDY_ENGINE } from "./week-study";
import { createProject, describe, listProjects } from "./project-api";
import {
  projectKinds,
  type Project,
  type ProjectInfo,
  type ProjectDocument,
  isInfo,
} from "./project-model";
import "./plant-table.css";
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
      const text = await source.text();
      // The disconnected preview can replay an input-only test week in a
      // fresh tab. Keep archive imports and saved comparisons on their own path.
      let doc: ProjectDocument;
      let value;
      try {
        value = JSON.parse(text);
      } catch {
        throw Error("The file does not contain valid JSON.");
      }
      if (preview && value?.kind === "lean-or-leave-week") {
        const { engine, study, recorded, comparison } = readStudy(text);
        if (engine !== STUDY_ENGINE || recorded || comparison)
          throw Error(
            "Use a current input-only week here. Open saved results and comparisons via Import experiment file in your private plant.",
          );
        const { site, plan, options, period } = study;
        doc = { site, study: { plan, options, period } };
      } else {
        validateProject(value);
        doc = { site: value };
      }
      select(doc);
      rename(doc.site.name.slice(0, 120));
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
        const copy = { ...site, ...exampleResources() };
        doc = {
          site: copy,
          study: { plan, options: plantDefaults(copy, options) },
        };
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
                  ].join(" · ") +
                  " materials" +
                  (imported.study ? " · Test week included" : "")
                : preview
                  ? "Choose a plant export or a test week with plant, orders and settings. Changes stay in this tab."
                  : "Use a plant export from Project. Plans, experiments and background images stay separate."}
            </p>
          </>
        )}
        {mode === "example" && (
          <p>
            Explore products, teams, transport vehicles, lab equipment and
            customer orders in a copy of The Plant.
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

type PlantRow = {
  id: string;
  name: string;
  type: string;
  href?: string;
  revision?: number;
  updated?: Date;
};

const columns: TableColumn<PlantRow>[] = [
  { id: "name", label: "Name", kind: "text", read: (row) => row.name },
  {
    id: "type",
    label: "Type",
    kind: "category",
    align: "left",
    read: (row) => row.type,
  },
  {
    id: "revision",
    label: "Revision",
    kind: "number",
    read: (row) => row.revision?.toString() ?? null,
  },
  {
    id: "updated",
    label: "Last updated",
    kind: "date",
    // The filter uses the same local calendar day as the displayed date.
    read: (row) => row.updated?.toLocaleDateString("sv-SE") ?? null,
    sortValue: (row) => row.updated?.toISOString() ?? null,
  },
];

function PlantName({
  row,
  summary,
  copy,
}: {
  row: PlantRow;
  summary?: string;
  copy: () => void;
}) {
  const Icon = row.href ? Map : Boxes;
  const content = (
    <>
      <Icon size={18} />
      <span>
        <strong>{row.name}</strong>
        {summary && <small>{summary}</small>}
      </span>
      {row.href ? <ChevronRight size={17} /> : <b>Copy</b>}
    </>
  );
  return row.href ? (
    <a
      className="ph-open"
      href={row.href}
      aria-label={row.name + " " + row.type}
    >
      {content}
    </a>
  ) : (
    <button className="ph-open" onClick={copy} aria-label="Copy example plant">
      {content}
    </button>
  );
}

function SavedPlants({
  preview,
  publishing,
  copy,
}: {
  preview: boolean;
  publishing: boolean;
  copy: () => void;
}) {
  const controls = usePortfolioTable(
    preview ? "factory-twin:preview-plants" : "factory-twin:plants",
    columns.map((c) => c.id),
    "updated",
  );
  const [rows, set] = useState<ProjectInfo[]>();
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (preview) return;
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
  }, [attempt, preview]);
  const plants: PlantRow[] = (rows ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    type: projectKinds[p.kind],
    href: plantsPath + "?project=" + p.id,
    revision: p.revision,
    updated: Number.isFinite(Date.parse(p.updated_at))
      ? new Date(p.updated_at)
      : undefined,
  }));
  plants.push({ id: "example", name: "Prepreg example", type: "Example" });
  if (!preview && publishing)
    plants.push({
      id: "published",
      name: "The Plant",
      type: "Publication draft",
      href: "/lean-lab/factory-twin/plant",
    });
  return (
    <section className="ph-list" aria-labelledby="ph-saved">
      <h2 id="ph-saved">Open plant</h2>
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
      ) : !preview && !rows ? (
        <p role="status">Loading plants…</p>
      ) : null}
      <div className="sbt-table">
        <PortfolioTable
          controls={controls}
          columns={columns}
          rows={plants}
          pinned="name"
          groups={[["Plant details", undefined]]}
          searchLabel="Search plants"
          searchValues={(row) => columns.map((c) => c.read(row))}
          tableLabel="Plants"
          paginationLabel="plants"
          empty="No plants yet."
          noMatches="No plants match your filters."
          mobileSummary
          renderRow={(row, displayed, compact) => {
            const date = row.updated?.toLocaleDateString("en-GB", {
              dateStyle: "medium",
            });
            const revision = row.revision ? "R" + row.revision : undefined;
            return (
              <tr key={row.id}>
                {displayed.map(({ id, kind }) => (
                  <td
                    key={id}
                    className={id === "name" && !compact ? "ph-pin" : undefined}
                    data-align={
                      kind === "date" || kind === "number" ? "right" : undefined
                    }
                  >
                    {id === "name" ? (
                      <PlantName
                        row={row}
                        copy={copy}
                        summary={
                          compact
                            ? [row.type, revision, date]
                                .filter(Boolean)
                                .join(" · ")
                            : undefined
                        }
                      />
                    ) : id === "type" ? (
                      row.type
                    ) : id === "revision" ? (
                      (revision ?? "—")
                    ) : row.updated ? (
                      <time dateTime={row.updated.toISOString()}>{date}</time>
                    ) : (
                      "—"
                    )}
                  </td>
                ))}
              </tr>
            );
          }}
        />
      </div>
    </section>
  );
}

export function PlantHome(
  props: StartMode & { publishing?: boolean; themeToggle: ReactNode },
) {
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
        {props.themeToggle}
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
        <SavedPlants
          preview={!!preview}
          publishing={publishing}
          copy={() => show("example")}
        />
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
