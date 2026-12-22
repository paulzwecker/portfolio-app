import { useEffect, useMemo, useState } from "react";
import type { Site } from "./model";
import {
  asProject,
  isId,
  isInfo,
  isToken,
  normalizeDocument,
  type Project,
  type ProjectDocument,
  type ProjectInfo,
  type ProjectKind,
  type Scenario,
  type Version,
} from "./project-model";

export class ProjectError extends Error {
  constructor(readonly status: number) {
    super(
      (
        {
          401: "Bitte neu anmelden. Der geöffnete Stand bleibt bis zum Verlassen der Seite erhalten.",
          403: "Nur der Eigentümer hat Zugriff auf die Werksdaten.",
          404: "Der angeforderte Stand ist nicht verfügbar.",
          409: "Ein anderer Tab hat diesen Stand geändert. Lade die Datenbankversion oder sichere deine Änderungen als Kopie.",
          413: "Dieser Stand ist zu groß. Die Datenbank nimmt bis zu 3,5 MB an.",
          422: "Bitte Eingaben und Verknüpfungen prüfen.",
          503: "Die Projektdatenbank ist in dieser Umgebung nicht verfügbar.",
        } as Record<number, string>
      )[status] ??
        "Datenbank nicht erreichbar. Bitte Verbindung prüfen und erneut versuchen.",
    );
  }
}
export const describe = (e: unknown) =>
  e instanceof Error && e.message
    ? e.message
    : "Projekt konnte nicht geladen werden.";
async function query(
  path = "",
  method = "GET",
  input?: unknown,
): Promise<unknown> {
  let res;
  try {
    res = await fetch("/api/lean-or-leave/projects" + path, {
      method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      ...(input
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(input),
          }
        : {}),
    });
  } catch {
    throw new ProjectError(0);
  }
  if (!res.ok) throw new ProjectError(res.status);
  if (res.status !== 204) return res.json();
}
export const listProjects = async () => (await query()) as ProjectInfo[];
export const listVersions = async (id: string) =>
  (await query("/" + id + "/versions")) as Version[];
export async function readCloud(id: string, revision?: number) {
  if (!isId(id)) throw new ProjectError(404);
  return asProject(
    await query("/" + id + (revision ? "/versions/" + revision : "")),
  );
}
export async function createProject(
  kind: ProjectKind,
  name: string,
  document: ProjectDocument,
  parent_id?: string,
) {
  return asProject(
    await query("", "POST", {
      kind,
      name,
      document: normalizeDocument(document),
      parent_id,
    }),
  );
}
export async function publish(
  project: ProjectInfo,
  layout: boolean,
  metrics: boolean,
) {
  const data = (await query("/" + project.id + "/share", "POST", {
    revision: project.revision,
    layout,
    metrics,
  })) as { token: string };
  if (!isToken(data.token)) throw new ProjectError(502);
  return location.origin + "/lean-or-leave/demo#" + data.token;
}
export async function revoke(id: string) {
  await query("/" + id + "/share", "DELETE");
}
export async function update(
  project: ProjectInfo,
  doc: ProjectDocument,
  label?: string,
  name = project.name,
) {
  const info = await query("/" + project.id, "PUT", {
    revision: project.revision,
    document: normalizeDocument(doc),
    label,
    name,
  });
  if (!isInfo(info) || info.revision !== project.revision + 1)
    throw new ProjectError(502);
  return info;
}

export type Cloud = ReturnType<typeof useCloud>;
export function useCloud(
  initial: Project | undefined,
  site: Site,
  study?: Scenario,
) {
  const document = useMemo(() => ({ site, study }), [site, study]);
  const [synced, setSynced] = useState(document);
  const [info, setInfo] = useState<ProjectInfo | undefined>(initial);
  const [busy, writing] = useState(false);
  const [error, warn] = useState<Error>();
  const dirty = !!info && document !== synced;
  // One conditional write at a time. Edits during a write remain queued.
  useEffect(() => {
    if (!info || !dirty || busy || error) return;
    const timer = setTimeout(() => {
      writing(true);
      void update(info, document)
        .then((next) => {
          setInfo(next);
          setSynced(document);
        })
        .catch(warn)
        .finally(() => writing(false));
    }, 700);
    return () => clearTimeout(timer);
  }, [info, document, dirty, busy, error]);
  useEffect(() => {
    if (!dirty && !busy) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, busy]);
  return {
    info,
    setInfo,
    dirty,
    document,
    error,
    busy,
    retry: () => warn(undefined),
    status: error
      ? "Ungesichert"
      : busy || dirty
        ? "Speichert …"
        : info
          ? "Gesichert · R" + info.revision
          : "Lokal",
  };
}
