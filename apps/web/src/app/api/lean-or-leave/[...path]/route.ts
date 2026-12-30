import { lookupPayload, lookupResult } from "../lookup-contract";
import { visitorBackend, workspaceAccess } from "@/lib/server-access";
import {
  asProject,
  isId,
  isInfo,
  isRecord,
  isToken,
  isVersion,
  normalizeDocument,
  projectKinds,
} from "@/app/lean-or-leave/site-builder/project-model";
import {
  makeDemo,
  parseDemo,
} from "@/app/lean-or-leave/site-builder/project-demo";
import {
  assistantRequest,
  assistantReply,
  validInlineImage,
} from "../assistant-contract";

export const maxDuration = 180;

type Context = { params: Promise<{ path: string[] }> };
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
const fail = (status: number, cause?: string | null) =>
  Response.json(
    { error: "Request failed." },
    {
      status,
      headers:
        cause &&
        ["provider", "provider-access", "timeout", "invalid-reply"].includes(
          cause,
        )
          ? { ...headers, "X-Twin-Error": cause }
          : headers,
    },
  );
const limit = 3_500_000;
async function json(
  message: Request | Response,
  max: number,
): Promise<unknown> {
  const reader = message.body?.getReader();
  if (!reader) throw Error();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let s = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(s + decoder.decode());
    max -= value.byteLength;
    if (max < 0) {
      await reader.cancel();
      throw RangeError();
    }
    s += decoder.decode(value, { stream: true });
  }
}
function allowed(method: string, p: string[]) {
  const [root, id, verb, revision] = p;
  if (root === "assistant")
    return (
      method === "POST" && p.length === 2 && (id === "chat" || id === "lookup")
    );
  if (root === "vsm")
    return method === "POST" && p.length === 2 && id === "draft";
  if (root === "factory-twin")
    return p.length === 1
      ? method === "GET" || method === "PUT"
      : p.length === 2 &&
          ((id === "public" && method === "GET") ||
            (id === "publish" && method === "POST"));
  if (p.length === 1)
    return root === "demo"
      ? method === "POST"
      : root === "projects" && ["GET", "POST"].includes(method);
  if (root !== "projects" || !isId(id)) return false;
  if (p.length === 2) return ["GET", "PUT"].includes(method);
  if (verb === "share")
    return p.length === 3 && ["POST", "DELETE"].includes(method);
  return (
    method === "GET" &&
    verb === "versions" &&
    (p.length === 3 || (p.length === 4 && /^[1-9]\d{0,9}$/.test(revision)))
  );
}
function payload(method: string, p: string[], input: unknown) {
  if (!isRecord(input)) throw Error();
  if (p[0] === "assistant")
    return p[1] === "lookup" ? lookupPayload(input) : assistantRequest(input);
  if (p[0] === "vsm") {
    const { notes, image, context, previous } = input;
    const catalogs = [
      "locations",
      "labs",
      "materials",
      "equipment",
      "processes",
    ];
    const label = (n: unknown) =>
      typeof n === "string" && n.trim() && n.length <= 120;
    if (
      Object.keys(input).some(
        (k) => !["notes", "context", "image", "previous"].includes(k),
      ) ||
      typeof notes !== "string" ||
      notes.length > 8000 ||
      (!notes.trim() && !image) ||
      !isRecord(context) ||
      Object.keys(context).some(
        (k) => k !== "product" && !catalogs.includes(k),
      ) ||
      (context.product !== undefined && !label(context.product)) ||
      !catalogs.every(
        (k) =>
          Array.isArray(context[k]) &&
          context[k].length <= 60 &&
          context[k].every(label),
      ) ||
      (image !== undefined && !validInlineImage(image)) ||
      (previous !== undefined &&
        (typeof previous !== "string" || previous.length > 100000))
    )
      throw Error();
    return { notes, image, context, previous };
  }
  if (p[0] === "demo") {
    if (!isToken(input.token)) throw Error();
    return { token: input.token };
  }
  if (p[0] === "factory-twin") {
    if (p[1] === "publish") {
      if (!isVersion(input.revision)) throw Error();
      // Never publish client-supplied contents. The API locks and projects the saved revision.
      return { revision: input.revision };
    }
    if (input.revision !== 0 && !isVersion(input.revision)) throw Error();
    return {
      name: "The Plant",
      revision: input.revision,
      document: normalizeDocument(input.document),
    };
  }
  if (p[2] === "share") {
    if (
      !isVersion(input.revision) ||
      typeof input.layout !== "boolean" ||
      typeof input.metrics !== "boolean"
    )
      throw Error();
    return {
      revision: input.revision,
      layout: input.layout,
      metrics: input.metrics,
    };
  }
  if (typeof input.name !== "string" || !input.name.trim()) throw Error();
  const contents = {
    name: input.name.trim(),
    document: normalizeDocument(input.document),
  };
  if (method === "POST") {
    if (
      typeof input.kind !== "string" ||
      !Object.hasOwn(projectKinds, input.kind) ||
      (input.kind === "work" ? input.parent_id != null : !isId(input.parent_id))
    )
      throw Error();
    return { ...contents, kind: input.kind, parent_id: input.parent_id };
  }
  if (!isVersion(input.revision)) throw Error();
  return { ...contents, revision: input.revision, label: input.label };
}
function checked(p: string[], method: string, v: unknown) {
  if (p[0] === "vsm") {
    if (
      !isRecord(v) ||
      !isRecord(v.draft) ||
      v.draft.format !== "factory-twin-vsm/1" ||
      !Array.isArray(v.draft.steps) ||
      !Array.isArray(v.draft.links) ||
      !Array.isArray(v.draft.questions) ||
      JSON.stringify(v.draft).length > 100000
    )
      throw Error();
    return { draft: v.draft };
  }
  if (p[0] === "demo") return parseDemo(v);
  if (p[0] === "factory-twin") {
    if (!isRecord(v)) throw Error();
    if (p[1] === "public") {
      // Only the active plan and settings belong in the visitor study.
      const { site, study } = normalizeDocument(v);
      return {
        site,
        study: study && { plan: study.plan, options: study.options },
      };
    }
    if (p[1] === "publish") {
      if (!isVersion(v.revision)) throw Error();
      return { revision: v.revision };
    }
    const published = v.published_revision;
    if (
      !isInfo(v) ||
      (published !== null && (!isVersion(published) || published > v.revision))
    )
      throw Error();
    return {
      ...(method === "GET" ? asProject(v) : v),
      published_revision: published,
    };
  }
  if (p[2] === "share") {
    if (method === "POST" && isRecord(v) && isToken(v.token))
      return { token: v.token };
    throw Error();
  }
  if (p[2] === "versions" && p.length === 3) {
    if (
      Array.isArray(v) &&
      v.every(
        (item) =>
          isRecord(item) &&
          isVersion(item.revision) &&
          typeof item.label === "string" &&
          typeof item.created_at === "string",
      )
    )
      return v;
  } else if (p.length === 1 && method === "GET") {
    if (Array.isArray(v) && v.every(isInfo)) return v;
  } else if (method === "PUT") {
    if (isInfo(v) && v.id === p[1]) return v;
  } else {
    const data = asProject(v);
    if (
      (!p[1] || data.id === p[1]) &&
      (!p[3] || data.revision === Number(p[3]))
    )
      return data;
  }
  throw Error();
}
async function handle(request: Request, { params }: Context) {
  const { path: p } = await params;
  const { method } = request;
  if (!allowed(method, p)) return fail(404);
  const demo = p[0] === "demo";
  const isPublic = demo || (p[0] === "factory-twin" && p[1] === "public");
  const access = isPublic ? undefined : await workspaceAccess(request);
  if (access instanceof Response) return access;
  const drafting = p[0] === "vsm" || p[0] === "assistant";
  const lookup = p[0] === "assistant" && p[1] === "lookup";
  // A shared preview password never authorizes a paid inference request.
  if (drafting && !access?.authorization) return fail(403);
  if (method !== "GET") {
    const source = new URL(request.url);
    if (
      request.headers.get("origin") !==
      source.protocol + "//" + (request.headers.get("host") ?? source.host)
    )
      return fail(403);
    if (
      method !== "DELETE" &&
      request.headers
        .get("content-type")
        ?.split(";", 1)[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      return fail(415);
  }
  if (
    !isPublic &&
    process.env.VERCEL_ENV &&
    process.env.VERCEL_ENV !== "production" &&
    (!access?.authorization || process.env.VERCEL_ENV !== "preview")
  )
    return fail(503);
  let body: ReturnType<typeof payload> | undefined;
  if (method === "POST" || method === "PUT") {
    try {
      body = payload(
        method,
        p,
        await json(
          request,
          demo || p[2] === "share" || p[1] === "publish"
            ? 512
            : lookup
              ? 8192
              : limit,
        ),
      );
    } catch (e) {
      return fail(e instanceof RangeError ? 413 : 422);
    }
  }
  try {
    const visitor = isPublic ? visitorBackend() : undefined;
    const root = visitor
      ? new URL("../lean-or-leave/", visitor.url)
      : access?.baseUrl
        ? new URL("v1/lean-or-leave/", access.baseUrl.replace(/\/$/, "") + "/")
        : undefined;
    const token = visitor?.apiToken ?? access?.apiToken;
    if (
      !root ||
      !["https:", "http:"].includes(root.protocol) ||
      (process.env.NODE_ENV === "production" &&
        (!token || root.protocol !== "https:"))
    )
      return fail(503);
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(drafting && !lookup ? 155000 : 20000),
    ]);
    const call = (parts: string[], verb: string, data?: unknown) =>
      fetch(new URL(parts.join("/"), root), {
        method: verb,
        signal,
        redirect: "error",
        cache: "no-store",
        headers: {
          ...(data ? { "Content-Type": "application/json" } : {}),
          ...(token ? { "X-API-Access-Token": token } : {}),
          ...(access?.authorization
            ? { Authorization: access.authorization }
            : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
      });
    const reject = (r: Response) =>
      fail(
        [401, 403, 404, 409, 413, 422, 429, 503].includes(r.status)
          ? r.status
          : 502,
        p[1] === "chat" ? r.headers.get("X-Twin-Error") : undefined,
      );
    let outgoing: unknown = body;
    if (body && "layout" in body) {
      const read = await call(p.slice(0, 2), "GET");
      if (!read.ok) return reject(read);
      const project = asProject(await json(read, limit + 2048));
      if (project.id !== p[1] || project.revision !== body.revision)
        return fail(409);
      outgoing = {
        revision: project.revision,
        demo: parseDemo(
          makeDemo(
            project.document,
            body.layout === true,
            body.metrics === true,
          ),
        ),
      };
    }
    const res = await call(p, method, outgoing);
    if (!res.ok) return reject(res);
    if (method === "DELETE" && res.status === 204)
      return new Response(null, { status: 204, headers });
    const raw = await json(
      res,
      lookup ? 64000 : drafting ? 420000 : limit + 2048,
    );
    const value =
      body && "project_id" in body
        ? lookupResult(raw, body)
        : body && "targets" in body
          ? assistantReply(
              raw,
              body.targets,
              body.focus,
              !!body.simulation,
              body.allowLookup,
            )
          : checked(p, method, raw);
    if (
      method === "PUT" &&
      (!body ||
        !("revision" in body) ||
        !isInfo(value) ||
        value.revision !== Number(body.revision) + 1)
    )
      return fail(502);
    if (
      p[1] === "publish" &&
      (!body ||
        !("revision" in body) ||
        !isRecord(value) ||
        !("revision" in value) ||
        value.revision !== body.revision)
    )
      return fail(502);
    return Response.json(value, { headers });
  } catch {
    return fail(502);
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
