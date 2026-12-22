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
  return new Date(s).toLocaleString("de-DE", {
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
        {done ? "Kopiert" : "Kopieren"}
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
      <h3>Das sehen deine Kollegen</h3>
      <p>
        Jeder mit dem Link sieht diese Momentaufnahme mit der Anzahl an
        Personen, Produkten und Materialien. Namen, Freitext, Rezepte, Quellen
        und Grundrisse bleiben privat. Auch eine grobe Anordnung oder Kennzahlen
        können ein Werk erkennbar machen.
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
          Grobe Werkskarte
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
          Simulationsergebnisse
        </label>
      </div>
      {!ready && (
        <p>
          Speichere unter „Simulation“ einen Wochenversuch für dieses Werk, um
          die Ergebnisse freigeben zu können.
        </p>
      )}
      {project.shared && !link && (
        <p className="lp-warning">
          Ein älterer Link ist aktiv. Die Vorschau gilt für die nächste
          Freigabe. Der bisherige Link bleibt bis zum Ersetzen oder Widerrufen
          gültig.
        </p>
      )}
      <DemoView key={String(layout)} demo={demo} />
      <p>
        Prüfe die Vorschau. Spätere Änderungen bleiben privat. Ein neuer Link
        ersetzt den bisherigen. Ein Widerruf verhindert weitere Abrufe. Bereits
        gelesene Inhalte können erhalten bleiben.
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
          {project.shared ? "Link ersetzen" : "Demo-Link erstellen"}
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
            Link widerrufen
          </button>
        )}
      </div>
      {link && (
        <section className="lp-tint">
          <b>Aktiver Demo-Link</b>
          <p>
            Kopiere diesen Link jetzt. Er ist nur hier einmal sichtbar und zeigt
            den Stand zum Zeitpunkt der Freigabe.
          </p>
          <CopyValue value={link} caption="Demo-Link" />
          <a href={link} target="_blank" rel="noreferrer">
            In neuem Tab öffnen <ArrowUpRight size={14} />
          </a>
        </section>
      )}
    </>
  );
}
const pages = [
  ["Übersicht", FolderTree],
  ["Anlegen", Plus],
  ["Versionen", History],
  ["Teilen", Link2],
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
      aria-label="Werke und Varianten"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <span>
          <Database size={16} /> Lean or Leave · Privat
        </span>
        <button aria-label="Schließen" disabled={busy} onClick={close}>
          <X size={18} />
        </button>
        <h2>Werke &amp; Varianten</h2>
        <p>
          {info
            ? projectKinds[info.kind] + " · " + info.name + " · " + cloud.status
            : "Lokaler Entwurf · nur in diesem Browser"}
        </p>
      </header>
      <nav aria-label="Projektverwaltung">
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
                Erneut versuchen
              </button>
              <button
                onClick={() => {
                  choose("current");
                  pick("draft");
                  change(1);
                }}
              >
                Kopie sichern
              </button>
              <button
                onClick={() =>
                  action(async () => activate(await readCloud(info.id)))
                }
              >
                Eigene Änderungen verwerfen und neu laden
              </button>
            </div>
          </section>
        )}
        {page === 0 && (
          <>
            {info ? (
              <section className="lp-tint">
                <label>Projektname</label>
                <div className="lp-row">
                  <input
                    aria-label="Projektname"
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
                    Umbenennen
                  </button>
                </div>
                <details>
                  <summary>Projektverweis für den Austausch</summary>
                  <p>
                    Diese Kennung gibt keinen Zugriff. Benenne für spätere
                    Vergleiche unter „Versionen“ einen festen Stand.
                  </p>
                  <CopyValue
                    key={info.revision}
                    value={
                      "Lean or Leave · " + info.id + " · R" + info.revision
                    }
                    caption="Projektverweis"
                  />
                </details>
              </section>
            ) : (
              <p>
                Übernimm deinen Entwurf in die private Datenbank oder beginne
                mit einem neuen Werk. Der lokale Stand bleibt erhalten.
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
                      {projectKinds[k]} anlegen
                    </button>
                  ),
              )}
            </div>
            <h3>Meine Werke</h3>
            {works?.length === 0 ? (
              <p>Noch kein Werk in der Datenbank.</p>
            ) : !works && !notice ? (
              <p>Werke werden geladen …</p>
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
                        {stamp(p.updated_at)} {p.shared ? " · Demo aktiv" : ""}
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
                Liste aktualisieren
              </button>
              {info && (
                <button disabled={busy || dirty} onClick={() => activate()}>
                  Lokalen Entwurf öffnen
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
            <h3>Eigenständigen Stand anlegen</h3>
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
              Name für {projectKinds[kind]}
              <input
                value={title}
                placeholder={
                  kind === "work"
                    ? "z. B. Werk Nord"
                    : "z. B. Mehr Auftauplätze"
                }
                maxLength={120}
                required
                onChange={(e) => titleAs(e.target.value)}
              />
            </label>
            {kind === "work" ? (
              <label>
                Ausgangspunkt
                <select value={source} onChange={(e) => choose(e.target.value)}>
                  <option value="current">
                    {selected && !rescue
                      ? "Aktiver Wochenversuch"
                      : "Geöffnete Werkskarte"}
                  </option>
                  <option value="werk">
                    Das Werk · V7 mit Funktionsblöcken
                  </option>
                  <option value="empty">Leeres Werk</option>
                  <option value="example">
                    Prepreg-Campus mit Beispielwoche
                  </option>
                  <option value="reference">Werk 07 · Referenzwoche V4</option>
                </select>
              </label>
            ) : (
              <p>
                {selected && !rescue
                  ? "Der gewählte Wochenversuch"
                  : "Die aktuelle Werkskarte und der gespeicherte Wochenplan"}{" "}
                wird als unabhängige Kopie im selben Werk angelegt. Der
                Ausgangsstand bleibt erhalten.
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
                    V6 · Gemeinsame Rezepte und Prüfpläne
                  </label>
                  <p>
                    Identische Rezepte zusammenführen und die unveränderten
                    Beispielstücklisten ergänzen. Eigene Abweichungen bleiben
                    erhalten. Nur die neue Variante wird umgestellt.
                  </p>
                </section>
              )}
            <section className="lp-tint">
              <strong>
                <ShieldCheck size={17} /> Private Datenbank
              </strong>
              <p>
                Bitte nur freigegebene, verfremdete Daten verwenden. Das Team
                erhält Kürzel. Namen, Quellen, Rezepte und andere Freitexte
                musst du selbst prüfen. Grundrissbilder bleiben lokal.
                Änderungen am neuen Projekt werden automatisch gespeichert.
              </p>
            </section>
            <button className="lp-primary" disabled={blocked || !title.trim()}>
              {projectKinds[kind]} speichern
            </button>
          </form>
        )}
        {page === 2 && info && (
          <>
            <h3>Meilenstein sichern</h3>
            <p>
              Die automatische Speicherung hält den Arbeitsstand aktuell.
              Benannte Versionen bleiben unverändert.
            </p>
            <div className="lp-row">
              <input
                placeholder="z. B. Schichtmodell geprüft"
                aria-label="Versionsname"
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
                Version sichern
              </button>
            </div>
            {preview && (
              <section className="lp-tint">
                <h3>Zurück zu R{preview.revision}</h3>
                <p>
                  Der aktuelle Stand wird vor dem Wiederherstellen als eigene
                  Version gesichert. Projektname und aktive Demo bleiben
                  bestehen.
                </p>
                <details open>
                  <summary>{changes.length} Änderungen im Modell</summary>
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
                        "Vor Rückkehr zu R" + preview.revision,
                      );
                      cloud.setInfo(backup);
                      tick((n) => n + 1);
                      const restored = await update(backup, preview.document);
                      activate({ ...restored, document: preview.document });
                    })
                  }
                >
                  Version wiederherstellen
                </button>
              </section>
            )}
            {versions?.length === 0 && <p>Noch keine benannten Versionen.</p>}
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
                Vergleichen
              </button>
            ))}
          </>
        )}
        {page === 3 && info && !dirty && (
          <Publication cloud={cloud} action={action} busy={blocked} />
        )}
        {(busy || cloud.busy || (dirty && !error)) && (
          <p role="status">Bitte warten …</p>
        )}
      </div>
    </dialog>
  );
}
