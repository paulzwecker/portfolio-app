import { baselineV7Study } from "./baseline-v7";
import { initializePlanning } from "./commitment";
import { upgradeSite } from "./recipe-upgrade";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Database,
  FolderTree,
  History,
  Link2,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { emptySite } from "./example";
import { withExampleSources } from "./intake-provenance";
import { campusSite } from "./campus";
import { weekExample } from "./week-routes";
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import {
  compatible,
  differences,
  projectKinds,
  type Project,
  type ProjectDocument,
  type ProjectInfo,
  type ProjectKind,
  type Version,
} from "./project-model";
import {
  createProject,
  describe,
  listProjects,
  listVersions,
  publish,
  readCloud,
  revoke,
  update,
  type Cloud,
} from "./project-api";
import { DemoView } from "./project-demo-view";
import { makeDemo } from "./project-demo";
import "./project-library.css";

type Activate = (project?: Project) => void;
function stamp(s: string) {
  return new Date(s).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
function CopyValue({ value, caption }: { value: string; caption: string }) {
  const [done, set] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="lp-row">
      <input
        ref={ref}
        readOnly
        aria-label={caption}
        value={value}
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set(true);
          } catch {
            ref.current?.select();
          }
        }}
      >
        {done ? <Check size={16} /> : <Copy size={16} />}{" "}
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
function Publication({
  cloud,
  action,
  busy,
}: {
  cloud: Cloud;
  action: (fn: () => Promise<void>) => void;
  busy: boolean;
}) {
  const [layout, toggle] = useState(false),
    [metrics, measure] = useState(false);
  const [link, set] = useState("");
  const doc = cloud.document,
    project = cloud.info!;
  const ready = !!doc.study && compatible(doc.site, doc.study);
  const demo = useMemo(
    () => makeDemo(doc, layout, metrics && ready),
    [doc, layout, metrics, ready],
  );
  return (
    <>
      <h3>What your colleagues will see</h3>
      <p>
        Anyone with the link can see this snapshot and the numbers of people,
        products and materials. Names, free text, recipes, sources and floor
        plans stay private. Even an approximate layout or a few metrics can
        identify a plant.
      </p>
      <div className="lp-options">
        <label>
          <input
            type="checkbox"
            checked={layout}
            disabled={busy}
            onChange={(e) => {
              set("");
              toggle(e.target.checked);
            }}
          />{" "}
          Simplified plant map
        </label>
        <label>
          <input
            type="checkbox"
            disabled={!ready || busy}
            checked={metrics && ready}
            onChange={(e) => {
              set("");
              measure(e.target.checked);
            }}
          />{" "}
          Simulation results
        </label>
      </div>
      {!ready && (
        <p>
          Save a weekly trial for this plant under Simulation to share its
          results.
        </p>
      )}
      {project.shared && !link && (
        <p className="lp-warning">
          An earlier link is active. The preview shows what you will share next.
          The existing link works until you replace or revoke it.
        </p>
      )}
      <DemoView key={String(layout)} demo={demo} />
      <p>
        Review the preview. Later edits stay private. A new link replaces the
        existing one. Revoking the link stops future access, but people may
        still have copies.
      </p>
      <div className="lp-row">
        <button
          className="lp-primary"
          disabled={busy}
          onClick={() =>
            action(async () => {
              const url = await publish(project, layout, metrics);
              cloud.setInfo({ ...project, shared: true });
              set(url);
            })
          }
        >
          <Link2 size={16} />
          {project.shared ? "Replace link" : "Create demo link"}
        </button>
        {project.shared && (
          <button
            disabled={busy}
            onClick={() =>
              action(async () => {
                await revoke(project.id);
                cloud.setInfo({ ...project, shared: false });
                set("");
              })
            }
          >
            Revoke link
          </button>
        )}
      </div>
      {link && (
        <section className="lp-tint">
          <b>Active demo link</b>
          <p>
            Copy this link now. It appears only once and opens the snapshot as
            it was when you shared it.
          </p>
          <CopyValue value={link} caption="Demo link" />
          <a href={link} target="_blank" rel="noreferrer">
            Open in new tab <ArrowUpRight size={14} />
          </a>
        </section>
      )}
    </>
  );
}
const pages = [
  ["Overview", FolderTree],
  ["Add", Plus],
  ["Versions", History],
  ["Share", Link2],
] as const;
export function ProjectLibrary({
  cloud,
  activate,
  close,
  selected,
}: {
  cloud: Cloud;
  activate: Activate;
  close: () => void;
  selected?: ProjectDocument;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { info, dirty, error } = cloud;
  const [page, go] = useState(selected ? 1 : 0);
  const [name, rename] = useState(info?.name ?? "");
  const [title, titleAs] = useState("");
  const [label, setLabel] = useState("");
  const [projects, show] = useState<ProjectInfo[]>();
  const [versions, list] = useState<Version[]>();
  const [preview, inspect] = useState<Project>();
  const [notice, report] = useState("");
  const [requestedKind, pick] = useState<ProjectKind>(
    selected && info ? "variant" : "work",
  );
  const rescue = dirty && !!error;
  const kind = rescue ? "draft" : requestedKind;
  const [upgrade, setUpgrade] = useState(false);
  const [source, choose] = useState("current");
  const [busy, run] = useState(false);
  const [reload, tick] = useState(0);
  const blocked = busy || cloud.busy || (dirty && !error);
  const id = info?.id;
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    let alive = true;
    if (page === 0)
      void listProjects()
        .then((rows) => {
          if (alive) show(rows);
        })
        .catch((e) => {
          if (alive) report(describe(e));
        });
    if (page === 2 && id)
      void listVersions(id)
        .then((rows) => {
          if (alive) list(rows);
        })
        .catch((e) => {
          if (alive) report(describe(e));
        });
    return () => {
      alive = false;
    };
  }, [id, page, reload]);
  function action(fn: () => Promise<void>) {
    if (blocked) return;
    run(true);
    report("");
    void fn()
      .catch((e) => report(describe(e)))
      .finally(() => run(false));
  }
  function change(i: number) {
    report("");
    go(i);
    inspect(undefined);
    ref.current?.scrollTo(0, 0);
  }
  function create() {
    action(async () => {
      let doc = rescue ? cloud.document : (selected ?? cloud.document);
      if (kind === "work" && source === "werk") {
        const { site, plan, options } = baselineV7Study();
        doc = { site, study: { plan, options } };
      }
      if (kind === "work" && source === "empty")
        doc = { site: { ...emptySite(), name: title.trim() } };
      if (kind === "work" && (source === "example" || source === "reference")) {
        const site = withExampleSources(
          source === "example" ? campusSite() : weekExample(),
        );
        doc = {
          site,
          study: {
            plan: weekPlan(planningRoutes(site).routes),
            options: standardWeek(),
          },
        };
      }
      if (
        kind === "variant" &&
        upgrade &&
        !rescue &&
        doc.site.recipeVersion !== 6
      ) {
        const site = upgradeSite(doc.site);
        doc = {
          ...doc,
          site,
          study: doc.study && {
            ...doc.study,
            plan: initializePlanning(site, doc.study.plan),
          },
        };
      }
      activate(
        await createProject(
          kind,
          title.trim(),
          doc,
          kind === "work" ? undefined : id,
        ),
      );
    });
  }
  const changes = preview ? differences(cloud.document, preview.document) : [];
  const works = projects?.filter((p) => p.kind === "work");
  return (
    <dialog
      className="lp"
      aria-label="Plants and variants"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <span>
          <Database size={16} /> Factory Twin · Private
        </span>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X size={18} />
        </button>
        <h2>Plants &amp; variants</h2>
        <p>
          {info
            ? projectKinds[info.kind] + " · " + info.name + " · " + cloud.status
            : "Local draft · This browser only"}
        </p>
      </header>
      <nav aria-label="Manage projects">
        {pages.map(([s, Icon], i) => (
          <button
            key={i}
            aria-pressed={i === page}
            disabled={busy || (i > 1 && (!info || rescue))}
            onClick={() => change(i)}
          >
            <Icon size={16} />
            {s}
          </button>
        ))}
      </nav>
      <div className="lp-body">
        {notice && (
          <p role="alert" className="lp-warning">
            {notice}
          </p>
        )}
        {error && info && (
          <section className="lp-warning">
            <p>{describe(error)}</p>
            <div className="lp-row">
              <button disabled={busy} onClick={cloud.retry}>
                Try again
              </button>
              <button
                onClick={() => {
                  choose("current");
                  pick("draft");
                  change(1);
                }}
              >
                Save a copy
              </button>
              <button
                onClick={() =>
                  action(async () => activate(await readCloud(info.id)))
                }
              >
                Discard my changes and reload
              </button>
            </div>
          </section>
        )}
        {page === 0 && (
          <>
            {info ? (
              <section className="lp-tint">
                <label>Project name</label>
                <div className="lp-row">
                  <input
                    aria-label="Project name"
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                    maxLength={120}
                  />
                  <button
                    disabled={
                      blocked ||
                      dirty ||
                      !name.trim() ||
                      name.trim() === info.name
                    }
                    onClick={() =>
                      action(async () => {
                        cloud.setInfo(
                          await update(
                            info,
                            cloud.document,
                            undefined,
                            name.trim(),
                          ),
                        );
                        tick((r) => r + 1);
                      })
                    }
                  >
                    Rename
                  </button>
                </div>
                <details>
                  <summary>Project reference for collaboration</summary>
                  <p>
                    This ID does not grant access. Save a named revision under
                    Versions to compare it later.
                  </p>
                  <CopyValue
                    key={info.revision}
                    value={"Factory Twin · " + info.id + " · R" + info.revision}
                    caption="Project reference"
                  />
                </details>
              </section>
            ) : (
              <p>
                Save your draft to the private database or start a new plant.
                Your local copy stays intact.
              </p>
            )}
            <div className="lp-row">
              {(["work", "draft", "variant"] as const).map(
                (k) =>
                  (k === "work" || info) &&
                  !rescue && (
                    <button
                      key={k}
                      className={
                        k === (info ? "variant" : "work") ? "lp-primary" : ""
                      }
                      onClick={() => {
                        pick(k);
                        choose("current");
                        change(1);
                      }}
                    >
                      <Plus size={16} />
                      {projectKinds[k]} · Create
                    </button>
                  ),
              )}
            </div>
            <h3>My plants</h3>
            {works?.length === 0 ? (
              <p>No plants saved yet.</p>
            ) : !works && !notice ? (
              <p>Loading plants…</p>
            ) : null}
            {works?.map((work) => (
              <section className="lp-work" key={work.id}>
                {[
                  work,
                  ...projects!.filter(
                    (p) => p.work_id === work.id && p.kind !== "work",
                  ),
                ].map((p) => (
                  <button
                    key={p.id}
                    disabled={blocked || !!dirty || id === p.id}
                    aria-current={p.id === id}
                    onClick={() =>
                      action(async () => activate(await readCloud(p.id)))
                    }
                  >
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        {projectKinds[p.kind]} · R{p.revision} ·{" "}
                        {stamp(p.updated_at)} {p.shared ? " · Demo active" : ""}
                      </small>
                    </span>
                    {p.id === id ? (
                      <Check size={17} />
                    ) : (
                      <ArrowUpRight size={17} />
                    )}
                  </button>
                ))}
              </section>
            ))}
            <div className="lp-row">
              <button
                disabled={busy}
                onClick={() => {
                  report("");
                  tick((n) => n + 1);
                }}
              >
                Refresh list
              </button>
              {info && (
                <button disabled={busy || dirty} onClick={() => activate()}>
                  Open local draft
                </button>
              )}
            </div>
          </>
        )}
        {page === 1 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) create();
            }}
          >
            <h3>Create an independent copy</h3>
            <div className="lp-row">
              {(["work", "draft", "variant"] as const).map((k) => (
                <button
                  type="button"
                  aria-pressed={k === kind}
                  disabled={rescue || (!info && k !== "work")}
                  key={k}
                  onClick={() => pick(k)}
                >
                  {projectKinds[k]}
                </button>
              ))}
            </div>
            <label>
              Name for {projectKinds[kind]}
              <input
                value={title}
                placeholder={
                  kind === "work"
                    ? "e.g. North Plant"
                    : "e.g. More thawing slots"
                }
                maxLength={120}
                required
                onChange={(e) => titleAs(e.target.value)}
              />
            </label>
            {kind === "work" ? (
              <label>
                Starting point
                <select value={source} onChange={(e) => choose(e.target.value)}>
                  <option value="current">
                    {selected && !rescue
                      ? "Active weekly trial"
                      : "Current plant map"}
                  </option>
                  <option value="werk">The Plant · Function blocks</option>
                  <option value="empty">Empty plant</option>
                  <option value="example">
                    Prepreg campus with a sample week
                  </option>
                  <option value="reference">Plant 07 · Reference week</option>
                </select>
              </label>
            ) : (
              <p>
                {selected && !rescue
                  ? "The selected weekly trial"
                  : "The current plant map and saved weekly plan"}{" "}
                will be saved as an independent copy in the same plant. The
                original stays intact.
              </p>
            )}
            {kind === "variant" &&
              !rescue &&
              (selected ?? cloud.document).site.recipeVersion !== 6 && (
                <section className="lp-tint">
                  <label
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <input
                      style={{ width: 18 }}
                      type="checkbox"
                      checked={upgrade}
                      onChange={(e) => setUpgrade(e.target.checked)}
                    />
                    Shared recipes and inspection plans
                  </label>
                  <p>
                    Merge identical recipes and complete the unchanged sample
                    bills of materials. Your customizations stay intact. Only
                    the new variant changes.
                  </p>
                </section>
              )}
            <section className="lp-tint">
              <strong>
                <ShieldCheck size={17} /> Private database
              </strong>
              <p>
                Use approved, anonymized data only. Operators receive codes.
                Check names, sources, recipes and other free text yourself.
                Floor plan images stay local. Changes to the new project save
                automatically.
              </p>
            </section>
            <button className="lp-primary" disabled={blocked || !title.trim()}>
              {projectKinds[kind]} · Save
            </button>
          </form>
        )}
        {page === 2 && info && (
          <>
            <h3>Save milestone</h3>
            <p>
              Autosave keeps your draft current. Named versions stay unchanged.
            </p>
            <div className="lp-row">
              <input
                placeholder="e.g. Shift model checked"
                aria-label="Version name"
                maxLength={120}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <button
                className="lp-primary"
                disabled={blocked || dirty || !label.trim()}
                onClick={() =>
                  action(async () => {
                    cloud.setInfo(
                      await update(info, cloud.document, label.trim()),
                    );
                    setLabel("");
                    inspect(undefined);
                    tick((i) => i + 1);
                  })
                }
              >
                Save version
              </button>
            </div>
            {preview && (
              <section className="lp-tint">
                <h3>Return to R{preview.revision}</h3>
                <p>
                  Your current work will be saved as a separate version before
                  the restore. The project name and active demo stay unchanged.
                </p>
                <details open>
                  <summary>{changes.length} Model changes</summary>
                  <ul>
                    {changes.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </details>
                <button
                  className="lp-primary"
                  disabled={blocked || dirty || !changes.length}
                  onClick={() =>
                    action(async () => {
                      const backup = await update(
                        info,
                        cloud.document,
                        "Before restoring R" + preview.revision,
                      );
                      cloud.setInfo(backup);
                      tick((n) => n + 1);
                      const restored = await update(backup, preview.document);
                      activate({ ...restored, document: preview.document });
                    })
                  }
                >
                  Restore version
                </button>
              </section>
            )}
            {versions?.length === 0 && <p>No named versions yet.</p>}
            {versions?.map((v) => (
              <button
                className="lp-version"
                disabled={blocked}
                key={v.revision}
                onClick={() =>
                  action(async () =>
                    inspect(await readCloud(info.id, v.revision)),
                  )
                }
              >
                <strong>{v.label}</strong>
                <span>
                  R{v.revision} · {stamp(v.created_at)}
                </span>
                Compare
              </button>
            ))}
          </>
        )}
        {page === 3 && info && !dirty && (
          <Publication cloud={cloud} action={action} busy={blocked} />
        )}
        {(busy || cloud.busy || (dirty && !error)) && (
          <p role="status">Please wait…</p>
        )}
      </div>
    </dialog>
  );
}
