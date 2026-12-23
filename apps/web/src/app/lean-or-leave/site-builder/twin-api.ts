import { baselineV7Study } from "./baseline-v7";
import { ProjectError } from "./project-api";
import {
  asProject,
  isInfo,
  isRecord,
  isVersion,
  normalizeDocument,
  type ProjectDocument,
  type ProjectInfo,
} from "./project-model";

export type TwinRecord = ProjectInfo & { published_revision: number | null };
export type Twin = {
  document: ProjectDocument;
  record?: TwinRecord;
  offline?: boolean;
};

function seed(): ProjectDocument {
  const { site, plan, options } = baselineV7Study();
  return { site, study: { plan, options } };
}

const endpoint = "/api/lean-or-leave/factory-twin";

async function request(
  path: string,
  method: "GET" | "PUT" | "POST",
  data?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(25000);
  const response = await fetch(endpoint + path, {
    method,
    cache: "no-store",
    redirect: "error",
    credentials: path === "/public" ? "omit" : "same-origin",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    ...(data
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  if (!response.ok) throw new ProjectError(response.status);
  return response.json();
}

function record(value: unknown): TwinRecord {
  if (!isInfo(value) || !("published_revision" in value))
    throw new ProjectError(502);
  const published_revision = value.published_revision;
  if (
    published_revision !== null &&
    (!isVersion(published_revision) || published_revision > value.revision)
  )
    throw new ProjectError(502);
  return { ...value, published_revision };
}

// An empty public slot means the original reference plant is live. A failed
// private read must never initialize an editable replacement for an existing draft.
export async function loadTwin(
  owner: boolean,
  connected: boolean,
  signal: AbortSignal,
): Promise<Twin> {
  if (!owner && !connected) return { document: seed() };
  try {
    const data = await request(
      owner ? "" : "/public",
      "GET",
      undefined,
      signal,
    );
    if (!owner) return { document: normalizeDocument(data) };
    return { document: asProject(data).document, record: record(data) };
  } catch (e) {
    if (signal.aborted) throw e;
    if (e instanceof ProjectError && e.status === 404)
      return { document: seed() };
    if (owner) throw e;
    return { document: seed(), offline: true };
  }
}

export async function saveTwin(revision: number, document: ProjectDocument) {
  const saved = record(
    await request("", "PUT", {
      revision,
      document: normalizeDocument(document),
    }),
  );
  if (saved.revision !== revision + 1) throw new ProjectError(502);
  return saved;
}
export async function publishTwin(revision: number) {
  const result = await request("/publish", "POST", { revision });
  if (!isRecord(result) || result.revision !== revision)
    throw new ProjectError(502);
}
