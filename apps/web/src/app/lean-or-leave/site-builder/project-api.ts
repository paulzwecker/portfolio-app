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
          401: "Sign in again. Your current work stays open until you leave the page.",
          403: "Only the owner can access the private plant data.",
          404: "This revision is unavailable.",
          409: "Another tab saved a newer revision. Reload it or save your changes as a copy.",
          413: "This revision exceeds the 3.5 MB storage limit.",
          422: "Check the inputs and connections.",
          503: "Project storage is unavailable in this environment.",
        } as Record<number, string>
      )[status] ??
        "Cannot reach the database. Check your connection and try again.",
    );
  }
}
export const describe = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "Could not load the project.";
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
  backlog?: ProjectDocument["backlog"],
) {
  const document = useMemo(
    () => ({ site, study, backlog }),
    [site, study, backlog],
  );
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
      ? "Unsaved"
      : busy || dirty
        ? "Saving…"
        : info
          ? "Saved · R" + info.revision
          : "Local",
  };
}
