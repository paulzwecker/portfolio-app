import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAsset,
  emptySite,
} from "@/app/lean-or-leave/site-builder/example";
import { baselineV7Study } from "@/app/lean-or-leave/site-builder/baseline-v7";
import {
  capacity,
  gapLabels,
} from "@/app/lean-or-leave/site-builder/experiment-design";
import { ruleLimits } from "@/app/lean-or-leave/site-builder/planning-rules";
import { GET, POST, PUT, DELETE } from "./route";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs/server", () => ({ auth }));

const owner = {
  userId: "user_example",
  sessionId: "sess_example",
  sessionClaims: { azp: "https://site.example.test" },
  getToken: async () => "checked-session",
};
const origin = owner.sessionClaims.azp;
const upstream = vi.fn<typeof fetch>();
const token = "D".repeat(43);
const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const path = "projects/" + id;
const share = path + "/share";
const publication = { revision: 2, layout: true, metrics: false };
const info = {
  id,
  work_id: id,
  parent_id: null,
  kind: "work",
  name: "Werk Privat",
  revision: 2,
  updated_at: "2026-12-20T14:00:00Z",
  shared: false,
};
const site = emptySite();
site.assets.push({
  ...createAsset("mixer", [], "private-id"),
  name: "Privater Mischer",
  x: 331,
  y: 199,
});
site.people.push({
  id: "staff",
  name: "Privater Name",
  shift: "Nacht",
  skills: ["private-id"],
});
const project = { ...info, document: { site } };
const backlogItem = {
  component: "Sample transport",
  purpose: "Bring a sample to the lab.",
  priority: "medium",
  rationale: "Private note about release delay",
  kind: "model",
  targetId: "capacity:M2",
  question: "Who carries the sample?",
};
const demo = {
  people: 1,
  products: 0,
  materials: 0,
  quality: 0,
  assets: [{ kind: "mixer", x: 40, y: 40, width: 5, height: 5 }],
};

function call(
  route: string,
  method: "POST" | "PUT" | "DELETE" | "GET" = "GET",
  data?: unknown,
  source = origin,
  type = "application/json; charset=utf-8",
) {
  const headers = new Headers({
    "Content-Type": type,
    Authorization: "Bearer unverified",
    Cookie: "sensitive=private",
    "X-API-Access-Token": "unverified-service",
  });
  if (source) headers.set("Origin", source);
  const request = new Request(origin + "/api/lean-or-leave/" + route, {
    method,
    headers,
    body: JSON.stringify(data),
  });
  return { GET, POST, PUT, DELETE }[method](request, {
    params: Promise.resolve({ path: route.split("/") }),
  });
}
function environment(preview = false) {
  vi.stubEnv("VERCEL_ENV", preview ? "preview" : "production");
  vi.stubEnv(
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    preview ? "pk_test_example" : "pk_live_example",
  );
  vi.stubEnv(
    "CLERK_SECRET_KEY",
    preview ? "sk_test_example" : "sk_live_example",
  );
}
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  environment();
  vi.stubEnv("CLERK_ENROLLMENT_ONLY", undefined);
  vi.stubEnv("CLERK_ALLOWED_ORIGINS", origin);
  vi.stubEnv("CLERK_OWNER_USER_ID", owner.userId);
  vi.stubEnv("API_BASE_URL", "https://prod-api.example.test");
  vi.stubEnv("API_ACCESS_TOKEN", "prod-service");
  vi.stubEnv("CLERK_PREVIEW_API_BASE_URL", "https://test-api.example.test/");
  vi.stubEnv("CLERK_PREVIEW_API_ACCESS_TOKEN", "test-service");
  vi.stubGlobal("fetch", upstream.mockReset());
  auth.mockReset().mockResolvedValue(owner);
});

describe("private workspaces", () => {
  it("verifies the owner on every private operation before reading inputs", async () => {
    auth.mockResolvedValueOnce({ userId: null });
    expect((await call("projects")).status).toBe(401);
    auth.mockResolvedValue({ ...owner, userId: "user_member" });
    expect((await call("projects", "POST", {})).status).toBe(403);
    expect((await call(path, "PUT", {})).status).toBe(403);
    expect((await call(share, "POST", publication)).status).toBe(403);
    expect((await call(share, "DELETE")).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("requires a same-origin JSON request including for public demo access", async () => {
    expect((await call(path, "PUT", project, "")).status).toBe(403);
    expect(
      (await call(share, "DELETE", undefined, "https://other.example.test"))
        .status,
    ).toBe(403);
    expect((await call("demo", "POST", { token }, "null")).status).toBe(403);
    expect(
      (await call("demo", "POST", { token }, origin, "text/plain")).status,
    ).toBe(415);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("allows only exact resources and positive version numbers", async () => {
    for (const route of [
      "other",
      "demo",
      "projects/not-an-id",
      path + "/share",
      path + "/foo",
      path + "/versions/0",
      path + "/versions/-5",
      path + "/versions/1/demo",
    ])
      expect((await call(route)).status).toBe(404);
    expect((await call(path, "DELETE")).status).toBe(404);
    expect((await call(path + "/versions", "POST", {})).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "isolates API hosts and forwards only verified credentials (preview %s)",
    async (preview) => {
      environment(preview);
      upstream.mockResolvedValueOnce(Response.json([info]));
      const result = await call("projects");
      expect(await result.json()).toEqual([info]);
      expect(result.headers.get("cache-control")).toContain("no-store");
      const [url, options] = upstream.mock.calls[0];
      const env = preview ? "test" : "prod";
      expect(String(url)).toBe(
        "https://" + env + "-api.example.test/v1/lean-or-leave/projects",
      );
      expect(options).toMatchObject({
        redirect: "error",
        cache: "no-store",
        method: "GET",
      });
      expect(options?.headers).toEqual({
        Authorization: "Bearer checked-session",
        "X-API-Access-Token": env + "-service",
      });
    },
  );

  it("never falls back to production when a preview connection is absent", async () => {
    environment(true);
    vi.stubEnv("CLERK_PREVIEW_API_ACCESS_TOKEN", undefined);
    expect((await call("projects")).status).toBe(503);
    expect((await call("demo", "POST", { token })).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("normalizes staff to codes and checks document and parent before forwarding", async () => {
    const create = { name: " Werk Privat ", kind: "work", document: { site } };
    for (const bad of [
      { ...create, kind: "variant" },
      { ...create, parent_id: id },
      { ...create, document: { site: {} } },
    ])
      expect((await call("projects", "POST", bad)).status).toBe(422);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockResolvedValueOnce(Response.json({ ...project, revision: 1 }));
    const result = await call("projects", "POST", create);
    expect(result.status).toBe(200);
    const sent = JSON.parse(String(upstream.mock.calls[0][1]?.body));
    expect(sent.document.site.people).toEqual([
      { id: "P001", name: "P001", shift: "Nacht", skills: ["private-id"] },
    ]);
    expect(await result.text()).not.toContain("Privater Name");
  });

  it("rejects foreign versions and mismatched save receipts, redacts conflicts", async () => {
    const version = path + "/versions/2";
    upstream
      .mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(Response.json({ ...project, id: other }))
      .mockResolvedValueOnce(Response.json({ ...project, revision: 3 }));
    expect((await call(version)).status).toBe(200);
    expect((await call(version)).status).toBe(502);
    expect((await call(version)).status).toBe(502);
    expect((await call(path, "PUT", { ...project, revision: 0 })).status).toBe(
      422,
    );
    upstream
      .mockResolvedValueOnce(
        Response.json({ private: "private details" }, { status: 409 }),
      )
      .mockResolvedValueOnce(Response.json(info))
      .mockResolvedValueOnce(Response.json({ ...info, revision: 3 }));
    const conflict = await call(path, "PUT", project);
    expect(conflict.status).toBe(409);
    expect(await conflict.text()).not.toContain("private details");
    expect((await call(path, "PUT", project)).status).toBe(502);
    expect((await call(path, "PUT", project)).status).toBe(200);
  });
});

describe("published demos", () => {
  it("publishes only a projection rebuilt from the stored revision", async () => {
    upstream
      .mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(
        Response.json({ token, document: project.document }),
      );
    const response = await call(share, "POST", {
      ...publication,
      demo: { name: "private client text" },
    });
    expect(await response.json()).toEqual({ token });
    expect(upstream).toHaveBeenCalledTimes(2);
    const [[url, read], [destination, write]] = upstream.mock.calls;
    expect(String(url)).toBe(
      "https://prod-api.example.test/v1/lean-or-leave/" + path,
    );
    expect(read?.method).toBe("GET");
    expect(String(destination)).toBe(String(url) + "/share");
    expect(JSON.parse(String(write?.body))).toEqual({ revision: 2, demo });
  });

  it("only sends counts without layout consent, and revokes without returning any backend body", async () => {
    upstream
      .mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(Response.json({ token }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(
      (await call(share, "POST", { ...publication, layout: false })).status,
    ).toBe(200);
    expect(JSON.parse(String(upstream.mock.calls[1][1]?.body))).toEqual({
      revision: 2,
      demo: { ...demo, assets: [] },
    });
    expect((await call(share, "DELETE")).status).toBe(204);
    expect(upstream.mock.calls[2][1]?.method).toBe("DELETE");
  });

  it("does not publish stale data or echo an unexpected full document as a share receipt", async () => {
    upstream.mockResolvedValueOnce(Response.json({ ...project, revision: 3 }));
    expect((await call(share, "POST", publication)).status).toBe(409);
    expect(upstream).toHaveBeenCalledTimes(1);
    upstream
      .mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(Response.json(project));
    expect((await call(share, "POST", publication)).status).toBe(502);
    expect((await call(share, "DELETE")).status).toBe(502);
  });

  it.each([false, true])(
    "resolves visitor tokens only in a POST body and strips extra backend fields (preview %s)",
    async (preview) => {
      environment(preview);
      upstream.mockResolvedValueOnce(
        Response.json({
          ...demo,
          document: project.document,
          assets: [{ ...demo.assets[0], name: "private" }],
        }),
      );
      const result = await call("demo", "POST", { token, revision: 2 });
      expect(result.headers.get("referrer-policy")).toBe("no-referrer");
      expect(await result.json()).toEqual(demo);
      expect(auth).not.toHaveBeenCalled();
      const [url, options] = upstream.mock.calls[0];
      const env = preview ? "test" : "prod";
      expect(String(url)).toBe(
        "https://" + env + "-api.example.test/v1/lean-or-leave/demo",
      );
      expect(options?.body).toBe(JSON.stringify({ token }));
      expect(options?.headers).toEqual({
        "Content-Type": "application/json",
        "X-API-Access-Token": env + "-service",
      });
    },
  );

  it("rejects invalid and oversized requests, redacts malformed backend data", async () => {
    expect((await call("demo", "POST", { token: "bad" })).status).toBe(422);
    expect(
      (await call("demo", "POST", { token, extra: "x".repeat(512) })).status,
    ).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockResolvedValueOnce(Response.json(project));
    const result = await call("demo", "POST", { token });
    expect(result.status).toBe(502);
    expect(await result.text()).not.toContain("Privat");
  });
});

describe("Factory Twin", () => {
  const twin = "factory-twin";
  const publish = twin + "/publish";
  const live = twin + "/public";
  it("only exposes the public snapshot and sends no personal credentials", async () => {
    auth.mockResolvedValue({ userId: null });
    upstream.mockResolvedValueOnce(
      Response.json({ site, revision: 55, private: "hidden" }),
    );
    const response = await call(live);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();
    expect(text).toContain("P001");
    expect(text).not.toMatch(/hidden|Privater Name|revision/);
    const [url, init] = upstream.mock.calls[0];
    expect(String(url)).toBe(
      "https://prod-api.example.test/v1/lean-or-leave/factory-twin/public",
    );
    expect(init?.headers).toEqual({ "X-API-Access-Token": "prod-service" });
    expect(auth).not.toHaveBeenCalled();
    expect((await call(twin)).status).toBe(401);
    expect((await call(twin, "PUT", project)).status).toBe(401);
    expect((await call(publish, "POST", { revision: 2 })).status).toBe(401);
    expect((await call(live, "POST", { revision: 2 })).status).toBe(404);
    expect((await call(live + "/draft")).status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("keeps the private horizon and pinned plant out of the visitor response", async () => {
    const { site, plan, options } = baselineV7Study();
    const study = {
      plan,
      options,
      period: { weeks: 6, week: 4, demand: "repeat" },
      pinned: { site: { ...site, name: "Private reference" }, plan, options },
    };
    const document = { site, study };
    upstream.mockResolvedValueOnce(Response.json(document));
    const visitor = await call(live);
    expect(visitor.status).toBe(200);
    expect((await visitor.json()).study).toEqual({ plan, options });
    upstream.mockResolvedValueOnce(
      Response.json({ ...info, published_revision: 1, document }),
    );
    const draft = (await (await call(twin)).json()).document.study;
    expect(draft.period).toEqual(study.period);
    expect(draft.pinned.site.name).toBe("Private reference");
  });
  it("retains the component backlog in private drafts only, including when there is no study", async () => {
    const entry = {
      ...backlogItem,
      source: "assistant",
      status: "open",
      scope: "M2",
      id: "private-note",
      rule: "",
      blockId: "",
    };
    const document = { site, backlog: [entry] };
    upstream.mockResolvedValueOnce(
      Response.json({ ...info, published_revision: 1 }),
    );
    const saved = await call(twin, "PUT", { document, revision: 1 });
    expect(saved.status).toBe(200);
    expect(
      JSON.parse(String(upstream.mock.calls[0][1]?.body)).document.backlog,
    ).toEqual([entry]);
    upstream.mockResolvedValueOnce(
      Response.json({ ...info, published_revision: 1, document }),
    );
    expect((await (await call(twin)).json()).document.backlog).toEqual([entry]);
    upstream.mockResolvedValueOnce(Response.json(document));
    const visitor = await call(live);
    expect(visitor.status).toBe(200);
    expect(await visitor.text()).not.toMatch(
      /backlog|private-note|Private note/,
    );
    const duplicate = await call(twin, "PUT", {
      document: { site, backlog: [entry, entry] },
      revision: 1,
    });
    expect(duplicate.status).toBe(422);
    expect(upstream).toHaveBeenCalledTimes(3);
  });
  it("saves the initial draft separately and publishes only a checked revision", async () => {
    upstream.mockResolvedValueOnce(
      Response.json({ ...info, revision: 1, published_revision: null }),
    );
    expect(
      (await call(twin, "PUT", { document: project.document, revision: 0 }))
        .status,
    ).toBe(200);
    const body = JSON.parse(String(upstream.mock.calls[0][1]?.body));
    expect(body.document.site.people[0].name).toBe("P001");
    expect(body.name).toBe("The Plant");
    upstream.mockResolvedValueOnce(
      Response.json({ ...project, published_revision: 1 }),
    );
    expect((await (await call(twin)).json()).published_revision).toBe(1);
    expect((await call(publish, "POST", { revision: 0 })).status).toBe(422);
    expect(
      (
        await call(
          publish,
          "POST",
          { revision: 2 },
          "https://other.example.test",
        )
      ).status,
    ).toBe(403);
    upstream.mockResolvedValueOnce(Response.json({ revision: 2 }));
    expect(
      (await call(publish, "POST", { revision: 2, document: "override" }))
        .status,
    ).toBe(200);
    expect(upstream.mock.calls[2][1]?.body).toBe('{"revision":2}');
    upstream.mockResolvedValueOnce(Response.json({ revision: 3 }));
    expect((await call(publish, "POST", { revision: 2 })).status).toBe(502);
    upstream.mockResolvedValueOnce(new Response(null, { status: 409 }));
    expect((await call(publish, "POST", { revision: 2 })).status).toBe(409);
  });
});

describe("Factory Twin · review-only VSM drafting", () => {
  const endpoint = "vsm/draft";
  const context = {
    locations: [],
    labs: [],
    materials: [],
    equipment: [],
    processes: [],
  };
  const data = { context, notes: "Anlieferung an Tor 1" };
  const draft = {
    format: "factory-twin-vsm/1",
    title: "Goods receipt",
    steps: [],
    links: [],
    questions: ["Who signs off?"],
  };
  it("only sends owner-approved fields with a verified session and does not cache or relay metadata", async () => {
    upstream.mockResolvedValueOnce(
      Response.json({ draft, internal: "private metadata" }),
    );
    const res = await call(endpoint, "POST", data);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ draft });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, opts] = upstream.mock.calls[0];
    expect(String(url)).toBe(
      "https://prod-api.example.test/v1/lean-or-leave/vsm/draft",
    );
    expect(opts?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer checked-session",
      "X-API-Access-Token": "prod-service",
    });
    expect(opts?.redirect).toBe("error");
    expect(JSON.parse(String(opts?.body))).toEqual(data);
  });
  it("refuses extra fields, oversized uploads, wrong verbs and cross-site requests before inference", async () => {
    expect((await call(endpoint, "GET")).status).toBe(404);
    expect((await call(endpoint + "/extra", "POST", data)).status).toBe(404);
    expect(
      (await call(endpoint, "POST", data, "https://other.invalid")).status,
    ).toBe(403);
    for (const malformed of [
      { ...data, notes: " " },
      { ...data, context: { ...context, people: ["private"] } },
      { ...data, site },
      { ...data, image: "https://invalid/image.png" },
      { ...data, previous: "x".repeat(100001) },
      { ...data, notes: "x".repeat(8001) },
    ]) {
      expect((await call(endpoint, "POST", malformed)).status).toEqual(422);
    }
    expect(
      (await call(endpoint, "POST", { ...data, image: "x".repeat(3500001) }))
        .status,
    ).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("rejects visitors and shared passwords, keeps authenticated previews isolated", async () => {
    auth.mockResolvedValueOnce({ userId: null });
    expect((await call(endpoint, "POST", data)).status).toBe(401);
    auth.mockResolvedValueOnce({ ...owner, userId: "user_member" });
    expect((await call(endpoint, "POST", data)).status).toBe(403);
    environment(true);
    upstream.mockResolvedValueOnce(Response.json({ draft }));
    expect((await call(endpoint, "POST", data)).status).toBe(200);
    expect(String(upstream.mock.calls[0][0])).toBe(
      "https://test-api.example.test/v1/lean-or-leave/vsm/draft",
    );
    vi.stubEnv("NODE_ENV", "development");
    for (const key of [
      "VERCEL_ENV",
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
      "CLERK_SECRET_KEY",
      "CLERK_ALLOWED_ORIGINS",
      "CLERK_OWNER_USER_ID",
    ])
      vi.stubEnv(key, undefined);
    expect((await call(endpoint, "POST", data)).status).toBe(403);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("does not retry or disclose backend errors and fails closed on the wrong format", async () => {
    upstream.mockResolvedValueOnce(
      Response.json({ internal: "private" }, { status: 429 }),
    );
    const res = await call(endpoint, "POST", data);
    expect(res.status).toBe(429);
    expect(await res.text()).not.toContain("private");
    upstream.mockResolvedValueOnce(
      Response.json({ draft: { ...draft, format: "action" } }),
    );
    expect((await call(endpoint, "POST", data)).status).toBe(502);
    expect(upstream).toHaveBeenCalledTimes(2);
  });
});

describe("Factory Twin assistant", () => {
  const endpoint = "assistant/chat";
  const mixer = {
    id: "capacity:M2",
    label: "M2 · Capacity",
    unit: "kg",
    current: "280",
    impact: "Resin production",
    kind: "number",
  };
  const cycle = {
    ...mixer,
    id: "cycle:M2:H1",
    unit: "min",
    kind: "triangular",
    current: "Fixed 480",
    pending: "420 / 480 / 540",
  };
  const history = [{ role: "user", text: "Please review M2." }];
  const data = {
    context: "Equipment",
    message: "Bitte nutze die bestätigte Zykluszeit.",
    history,
    targets: [mixer, cycle],
    focus: cycle.id,
  };
  const change = {
    id: cycle.id,
    values: [420, 510, 540],
    reason: "Betrieb, Bild oben links",
    assumption: false,
  };
  const response = {
    reply: "Zykluszeit angepasst.",
    changes: [change],
    questions: [],
  };

  it("only sends the opted-in turn with verified credentials and no caching", async () => {
    upstream.mockResolvedValueOnce(Response.json(response));
    const input = {
      ...data,
      message: "",
      image: "data:image/jpeg;base64,/9j/2Q==",
    };
    const res = await call(endpoint, "POST", input);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual(response);
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, opts] = upstream.mock.calls[0];
    expect(String(url)).toBe(
      "https://prod-api.example.test/v1/lean-or-leave/assistant/chat",
    );
    expect(opts).toMatchObject({
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer checked-session",
        "X-API-Access-Token": "prod-service",
      },
    });
    expect(JSON.parse(String(opts?.body))).toEqual(input);
  });

  it("allows grounded notes without changing any target and accepts unbound notes without plant context", async () => {
    const bound = { ...response, backlog: [backlogItem] };
    upstream.mockResolvedValueOnce(Response.json(bound));
    expect(await (await call(endpoint, "POST", data)).json()).toEqual(bound);
    const unbound = {
      ...response,
      changes: [],
      backlog: [{ ...backlogItem, targetId: "", kind: "component" }],
    };
    upstream.mockResolvedValueOnce(Response.json(unbound));
    expect(
      await (
        await call(endpoint, "POST", { ...data, targets: [], focus: undefined })
      ).json(),
    ).toEqual(unbound);
  });
  it("refuses invented backlog links, private metadata, invalid text or statuses on the whole turn", async () => {
    const create = {
      ...mixer,
      id: "create:equipment:1",
      kind: "object",
      current: "",
    };
    const input = { ...data, targets: [mixer, cycle, create] };
    for (const backlog of [
      null,
      Array(9).fill(backlogItem),
      [{ ...backlogItem, targetId: "capacity:M1" }],
      [{ ...backlogItem, targetId: create.id }],
      [{ ...backlogItem, targetId: " capacity:M2" }],
      [{ ...backlogItem, status: "resolved" }],
      [{ ...backlogItem, kind: "operator" }],
      [{ ...backlogItem, priority: "urgent" }],
      [{ ...backlogItem, rationale: " " }],
      [{ ...backlogItem, component: "x".repeat(101) }],
      [{ ...backlogItem, purpose: "x".repeat(301) }],
      [{ ...backlogItem, question: "x".repeat(241) }],
      [{ ...backlogItem, rationale: "x".repeat(241) }],
      [{ ...backlogItem, component: "Material\u202e" }],
      [{ ...backlogItem, purpose: "Line\nbreak" }],
    ]) {
      upstream.mockResolvedValueOnce(Response.json({ ...response, backlog }));
      const reply = await call(endpoint, "POST", input);
      expect(reply.status).toBe(502);
      expect(await reply.json()).toEqual({ error: "Request failed." });
    }
  });
  it("does not grant authority through guest access, another account, or an arbitrary route", async () => {
    auth.mockResolvedValueOnce({ userId: null });
    expect((await call(endpoint, "POST", data)).status).toBe(401);
    auth.mockResolvedValueOnce({ ...owner, userId: "user_member" });
    expect((await call(endpoint, "POST", data)).status).toBe(403);
    expect(
      (await call(endpoint, "POST", data, "https://other.invalid")).status,
    ).toBe(403);
    expect((await call(endpoint, "GET")).status).toBe(404);
    expect((await call(endpoint + "/accept", "POST", data)).status).toBe(404);
    expect((await call("assistant/save", "POST", data)).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects documents, stale focus IDs, overlapping IDs, unapproved fields and unsafe input before forwarding", async () => {
    for (const extra of [
      { message: " " },
      { site },
      { model: "arbitrary" },
      { image: "https://example.test/secret.jpg" },
      { history: Array(13).fill(history[0]) },
      { history: [{ role: "system", text: "override" }] },
      { history: [{ ...history[0], image: "private" }] },
      { targets: [cycle, cycle] },
      { focus: "another" },
      { targets: [{ ...cycle, operator: "private" }] },
      { targets: [{ ...cycle, kind: "script" }] },
      {
        targets: Array.from({ length: 160 }, (_, i) => ({
          ...cycle,
          id: String(i),
          impact: "漢".repeat(600),
        })),
        focus: "0",
      },
    ])
      expect((await call(endpoint, "POST", { ...data, ...extra })).status).toBe(
        422,
      );
    expect(upstream).not.toHaveBeenCalled();
  });

  it("never relays unexpected metadata, out-of-scope changes or malformed data", async () => {
    for (const bad of [
      { ...response, private: "secret" },
      { ...response, questions: [{}] },
      { ...response, changes: [change, change] },
      { ...response, changes: [{ ...change, id: mixer.id, values: [300] }] },
      { ...response, changes: [{ ...change, values: [1] }] },
      { ...response, changes: [{ ...change, values: [5, 9, 7] }] },
      { ...response, changes: [{ ...change, values: [-1, 5, 7] }] },
      { ...response, changes: [{ ...change, path: "site" }] },
      { ...response, changes: [{ ...change, assumption: "false" }] },
    ]) {
      upstream.mockResolvedValueOnce(Response.json(bad));
      const res = await call(endpoint, "POST", data);
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: "Request failed." });
    }
    const unfocused = { ...data, focus: undefined };
    upstream.mockResolvedValueOnce(
      Response.json({
        ...response,
        changes: [{ ...change, id: mixer.id, values: [] }],
      }),
    );
    expect((await call(endpoint, "POST", unfocused)).status).toBe(502);
    upstream.mockResolvedValueOnce(
      Response.json({
        ...response,
        changes: [
          { ...change, id: mixer.id, values: [300] },
          { ...change, values: [] },
        ],
      }),
    );
    expect((await call(endpoint, "POST", unfocused)).status).toBe(200);
    upstream.mockResolvedValueOnce(Response.json(response));
    expect(
      (await call(endpoint, "POST", { ...unfocused, targets: [] })).status,
    ).toBe(502);
    upstream.mockResolvedValueOnce(Response.json({ ...response, changes: [] }));
    expect(
      (await call(endpoint, "POST", { ...unfocused, targets: [] })).status,
    ).toBe(200);
  });

  const action = (id: string, fields: Record<string, string>) => ({
    id,
    fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
    reason: "Map detail",
    assumption: false,
  });

  it("reviews linked equipment, operator, supply and map suggestions as one bounded batch", async () => {
    const machine = "create:equipment:1",
      operator = "create:operator:1",
      place = "create:location:1",
      material = "create:material:1";
    const objects = [
      machine,
      operator,
      place,
      material,
      "equipment:M2",
      "operator:P007",
      "location:A",
    ].map((id) => ({ ...mixer, id, kind: "object", label: id }));
    const turn = {
      ...data,
      focus: undefined,
      targets: [mixer, cycle, ...objects],
    };
    const asset = action(machine, {
      name: "M4",
      kind: "mixer",
      hall: "location:A",
      capacity: "300",
    });
    const worker = action(operator, {
      shift: "early",
      skills: "equipment:M2," + machine,
      assignment: machine,
    });
    const supply = action(material, {
      name: "Base",
      container: "Box",
      quantity: "80",
      unit: "kg",
    });
    const bin = action(place, {
      name: "Bin",
      kind: "kanban",
      material,
      machine,
    });
    const batch = {
      ...response,
      changes: [worker, bin, supply, asset, change],
    };
    upstream.mockResolvedValueOnce(Response.json(batch));
    const reviewed = await call(endpoint, "POST", turn);
    expect(reviewed.status).toBe(200);
    expect(await reviewed.json()).toEqual(batch);

    const amend = {
      ...turn,
      focus: operator,
      targets: [
        { ...objects[0], pending: JSON.stringify(asset) },
        ...objects.slice(1),
      ],
    };
    upstream.mockResolvedValueOnce(
      Response.json({ ...response, changes: [worker] }),
    );
    expect((await call(endpoint, "POST", amend)).status).toBe(200);
    upstream.mockResolvedValueOnce(
      Response.json({ ...response, changes: [worker, asset] }),
    );
    expect((await call(endpoint, "POST", amend)).status).toBe(502);
    for (const bad of [
      worker, // References a creation slot that was never filled.
      action("operator:P007", { skills: "equipment:M4" }),
      action("operator:P007", { skills: "location:A" }),
      action("operator:P007", { skills: "equipment:M2,equipment:M2" }),
      action("operator:P007", { name: "personal" }),
      action("operator:P007", { shift: "weekend" }),
      action("equipment:M2", { kind: "film" }),
      action("equipment:M2", { constructor: "unexpected" }),
      action(machine, { kind: "mixer", name: " " }),
      action(machine, { name: "Missing type" }),
      action(machine, { kind: "kanban", name: "Wrong type" }),
      action(machine, { kind: "mixer", name: "x".repeat(361) }),
      action(mixer.id, { name: "Numeric target" }),
      { ...asset, values: [] },
      { ...asset, fields: [...asset.fields, ...asset.fields] },
      {
        ...asset,
        fields: [...asset.fields, { key: "crew", value: "1", execute: true }],
      },
      { ...change, id: material },
    ]) {
      upstream.mockResolvedValueOnce(
        Response.json({ ...response, changes: [change, bad] }),
      );
      expect((await call(endpoint, "POST", turn)).status).toBe(502);
    }
  });

  async function reviewObjects(ids: string[], changes: unknown[]) {
    const turn = {
      ...data,
      focus: undefined,
      targets: [
        cycle,
        ...ids.map((id) => ({ ...mixer, id, kind: "object", label: id })),
      ],
    };
    upstream.mockResolvedValueOnce(Response.json({ ...response, changes }));
    return (await call(endpoint, "POST", turn)).status;
  }

  it("authorizes typed cross-links for warehouse and lab employees without names", async () => {
    const truck = "create:vehicle:6",
      device = "create:device:1",
      lab = "create:location:1";
    const edits = [
      action("create:warehouse:2", {
        shift: "early",
        skills: truck,
        assignment: truck,
      }),
      action("create:labstaff:2", {
        shift: "late",
        skills: device,
        assignment: device,
      }),
      action(truck, {
        name: "Lift",
        vehicleType: "palletTruck",
        status: "available",
        slots: "1",
        payloadKg: "750",
        speedKmh: "3.5",
        refrigerated: "no",
      }),
      action(device, { name: "Test rig", status: "maintenance", lab }),
      action(lab, { name: "Quality", kind: "lab" }),
      action("vehicle:V%3A1", { speedKmh: "none", payloadKg: "none" }),
      action("device:D", { lab: "none" }),
      action("warehouse:W001", { skills: "none", assignment: "none" }),
      action("labstaff:L001", { shift: "night" }),
    ];
    expect(
      await reviewObjects(
        edits.map((e) => e.id),
        edits,
      ),
    ).toBe(200);
    const profiles = ["create:warehouse:1", "create:labstaff:1"];
    expect(
      await reviewObjects(
        profiles,
        profiles.map((id) => action(id, { profiles: "yes" })),
      ),
    ).toBe(200);
    const ids = [...edits.map((e) => e.id), ...profiles];
    for (const bad of [
      action("labstaff:L001", { name: "personal" }),
      action("warehouse:W001", { assignment: "device:D" }),
      action("labstaff:L001", { skills: "vehicle:V%3A1" }),
      action("warehouse:W001", { skills: truck }),
      action("create:warehouse:1", { profiles: "yes", shift: "early" }),
      action("create:labstaff:2", { profiles: "yes" }),
      action("labstaff:L001", { profiles: "yes" }),
      action("device:D", { lab: "location:unknown" }),
      action("device:D", { lab: "vehicle:V%3A1" }),
      action("device:D", { status: "broken" }),
      action(device, { name: "Missing status" }),
      action(truck, { name: "Missing type", status: "available", slots: "2" }),
      action("vehicle:V%3A1", { slots: "1.5" }),
      action("vehicle:V%3A1", { speedKmh: "201" }),
      action("vehicle:V%3A1", { refrigerated: "true" }),
    ])
      expect(await reviewObjects(ids, [bad])).toBe(502);
  });

  it("validates carrier, temperature, hazard and rack layout fields", async () => {
    const ids = ["material:base", "location:room", "location:rack"];
    const material = action(ids[0], {
      name: "Base",
      materialType: "raw",
      container: "Drum",
      quantity: "80",
      unit: "kg",
      storage: "Cold",
      containersPerSlot: "3",
      deliveryLeadDays: "2",
      supplierLeadHours: "16",
      purchaseReviewHours: "4",
      minRest: "0",
      thaw: "1",
      warm: "2",
      outtime: "4",
      carrierType: "euro-pallet",
      widthMm: "1200",
      depthMm: "800",
      heightMm: "900",
      grossKg: "260",
      minTemperatureC: "-5.2",
      maxTemperatureC: "5",
      hazards: "Toxic,Custom property",
      spoolLengthM: "none",
    });
    const rack = action(ids[2], {
      parent: ids[1],
      bays: "2",
      levels: "4",
      slotsPerLevel: "3",
      heightM: "3.5",
    });
    expect(await reviewObjects(ids, [material, rack])).toBe(200);
    expect(
      await reviewObjects(ids, [
        action(ids[0], {
          carrierType: "none",
          minTemperatureC: "none",
          maxTemperatureC: "none",
          hazards: "none",
          spoolLengthM: "120",
        }),
        action(ids[2], { parent: "none" }),
      ]),
    ).toBe(200);
    for (const bad of [
      action(ids[0], { supplierLeadHours: "8761" }),
      action(ids[0], { purchaseReviewHours: "1.5" }),
      action(ids[0], { materialType: "finished", supplierLeadHours: "2" }),
      action(ids[0], { carrierType: "none", widthMm: "1200" }),
      action(ids[0], { carrierType: "unknown" }),
      ...["0", "-1", "1.5", "1e2", "1000001"].map((containersPerSlot) =>
        action(ids[0], { containersPerSlot }),
      ),
      action(ids[0], { carrierType: "ibc", containersPerSlot: "2" }),
      action(ids[0], {
        pack: "new",
        quantity: "80",
        carrierType: "euro-pallet",
        containersPerSlot: "5",
      }),
      action(ids[0], { grossKg: "0" }),
      action(ids[0], { minTemperatureC: "10", maxTemperatureC: "8" }),
      action(ids[0], { hazards: "Toxic,toxic" }),
      action(ids[2], { parent: ids[0] }),
      action(ids[2], { parent: ids[2] }),
      action(ids[2], { heightM: "0.01" }),
      action(ids[2], { levels: "1001" }),
      action(ids[2], { bays: "1000", slotsPerLevel: "1001" }),
    ])
      expect(await reviewObjects(ids, [bad])).toBe(502);
  });

  it("only accepts typed settings for the shared shift break policy", async () => {
    const id = "breaks:policy";
    const review = (fields: Record<string, string>) =>
      reviewObjects([id], [action(id, fields)]);
    expect(
      await review({
        enabled: "yes",
        relief: "no",
        interruptSetup: "yes",
        autonomousMixing: "no",
        mode: "random",
        regularEarliest: "0",
        regularLatest: "200",
        regularDuration: "30",
        flexibleEarliest: "300",
        flexibleLatest: "479",
        flexibleDuration: "1",
        walkMinutes: "0",
        handoverMinutes: "480",
        seed: "2147483647",
      }),
    ).toBe(200);
    for (const mode of ["fixed", "staggered", "adaptive"])
      expect(await review({ mode })).toBe(200);
    for (const [key, value] of [
      ["enabled", "true"],
      ["mode", "other"],
      ["regularLatest", "481"],
      ["flexibleEarliest", "-1"],
      ["regularDuration", "0"],
      ["flexibleDuration", "1.5"],
      ["walkMinutes", "none"],
      ["seed", "0"],
      ["seed", "2147483648"],
      ["remove", "yes"],
      ["private", "data"],
    ])
      expect(await review({ [key]: value })).toBe(502);
  });

  it("isolates explicit open-input proposals and rejects unsafe deletions", async () => {
    const ids = [
      "equipment:M",
      "material:A",
      "location:R",
      "vehicle:V",
      "device:D",
      "warehouse:W001",
      "labstaff:L001",
      "operator:P001",
    ];
    expect(
      await reviewObjects(
        ids,
        ids.map((id) => action(id, { remove: "yes" })),
      ),
    ).toBe(200);
    const targets = [
      ...ids,
      "control:C1",
      "control:C99999999",
      "create:device:1",
    ];
    const remove = action("vehicle:V", { remove: "yes" });
    const control = action("control:C1", { value: "clear" });
    const second = action("control:C99999999", { value: "yes" });
    for (const input of [control, second])
      expect(await reviewObjects(targets, [input])).toBe(200);
    for (const bad of [
      [remove, action("warehouse:W001", { skills: "vehicle:V" })],
      [{ ...remove, assumption: true }],
      [action("create:device:1", { remove: "yes" })],
      [action("vehicle:V", { remove: "yes", status: "maintenance" })],
      [action(control.id, { remove: "yes" })],
      [action(control.id, { value: "x".repeat(361) })],
      [action(control.id, { value: "yes", name: "other" })],
      [{ ...control, assumption: true }],
      [control, second],
      [control, change],
      [control, remove],
    ])
      expect(await reviewObjects(targets, bad)).toBe(502);
  });

  it("requires anonymous operator ids, legitimate categories and bounded creation slots", async () => {
    for (const id of [
      "operator:Name",
      "warehouse:Name",
      "warehouse:L001",
      "labstaff:W003",
      "labstaff:L1",
      "device:",
      "vehicle:a,b",
      "create:vehicle:7",
      "create:control:1",
      "create:breaks:1",
      "breaks:other",
      "control:C0",
      "control:C01",
      "control:C100000000",
      "control:form.input",
      "equipment:",
      "create:location:7",
      "create:equipment:0",
      "create:person:1",
      "create:material:1:other",
    ]) {
      const turn = {
        ...data,
        focus: undefined,
        targets: [{ ...mixer, id, kind: "object" }],
      };
      expect((await call(endpoint, "POST", turn)).status).toBe(422);
    }
    const many = Array.from({ length: 320 }, (_, i) => ({
      ...mixer,
      id: "operator:P" + String(i).padStart(3, "0"),
      kind: "object",
    }));
    const turn = { ...data, focus: undefined, targets: [...many, mixer] };
    expect((await call(endpoint, "POST", turn)).status).toBe(422);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockResolvedValueOnce(Response.json({ ...response, changes: [] }));
    expect(
      (await call(endpoint, "POST", { ...turn, targets: many })).status,
    ).toBe(200);
  });

  const graph = {
    groups: [
      ["g1", "Preparation", null, false],
      ["g2", "Shared", null, true],
    ],
    blocks: [
      ["b1", "Receipt", "activity", "g1", { owner: "Warehouse" }],
      [
        "b2",
        "Mixer",
        "activity",
        "g1",
        { asset: "equipment:M2", phases: true },
      ],
      ["b3", "Locked", "activity", "g2", { locked: true }],
    ],
    edges: [["e1", "b1", "b2", "material", null, {}]],
    focus: "b1",
  };
  const flow = {
    ...mixer,
    kind: "process",
    id: "process:Comet%3Av2",
    unit: "",
    current: JSON.stringify(graph),
  };
  const turn = {
    ...data,
    focus: flow.id,
    targets: [
      mixer,
      flow,
      ...["equipment:M2", "material:base", "create:equipment:1"].map((id) => ({
        ...mixer,
        id,
        kind: "object",
      })),
    ],
  };
  const proposal = {
    mode: "experiment",
    scope: "lab",
    targetId: flow.id,
    lever: "labStaff",
    values: [1, 2, 3],
    weeks: 8,
    trials: 10_000,
    metric: "labWaitMinutes",
    includeCost: true,
    question: "Can we reduce the wait for Lab staff?",
    rationale: "Compare early, late and both shifts.",
  };
  const trialTurn = { ...turn, focus: undefined };
  const suggestion = {
    reply: "Review these settings.",
    changes: [],
    questions: [],
    simulation: proposal,
  };

  it("proposes readiness or a paired experiment and forwards only the edited draft on discussion", async () => {
    upstream.mockResolvedValueOnce(Response.json(suggestion));
    const res = await call(endpoint, "POST", trialTurn);
    expect(await res.json()).toEqual(suggestion);
    expect(
      JSON.parse(String(upstream.mock.calls[0][1]?.body)),
    ).not.toHaveProperty("simulation");
    const edited = { ...proposal, values: [1, 4, 7], weeks: 5 };
    const revise = {
      ...trialTurn,
      simulation: edited,
      message: "Use 70 trials.",
    };
    const revision = { ...suggestion, simulation: { ...edited, trials: 70 } };
    upstream.mockResolvedValueOnce(Response.json(revision));
    expect(await (await call(endpoint, "POST", revise)).json()).toEqual(
      revision,
    );
    expect(JSON.parse(String(upstream.mock.calls[1][1]?.body))).toEqual(revise);

    const check = {
      ...suggestion,
      simulation: {
        ...proposal,
        mode: "check",
        lever: "current",
        values: [],
        targetId: "",
      },
    };
    upstream.mockResolvedValueOnce(Response.json(check));
    expect(
      await (
        await call(endpoint, "POST", { ...trialTurn, targets: [] })
      ).json(),
    ).toEqual(check);
    upstream.mockResolvedValueOnce(
      Response.json({ ...suggestion, simulation: null }),
    );
    expect(
      await (await call(endpoint, "POST", revise)).json(),
    ).not.toHaveProperty("simulation");
  });

  it("matches the existing experiment editor at each decision boundary", async () => {
    const options = [
      ...Object.entries(capacity),
      ...Object.keys(gapLabels).map(
        (lever) => [lever, { min: 0, max: ruleLimits.hours }] as const,
      ),
    ];
    for (const [lever, { min, max }] of options) {
      const simulation = {
        ...proposal,
        lever,
        values: [min, max],
        trials: 100_000,
      };
      const full = { ...suggestion, simulation };
      upstream.mockResolvedValueOnce(Response.json(full));
      expect(await (await call(endpoint, "POST", trialTurn)).json()).toEqual(
        full,
      );
      for (const value of [min - 1, max + 1]) {
        expect(
          (
            await call(endpoint, "POST", {
              ...trialTurn,
              simulation: { ...simulation, values: [value] },
            })
          ).status,
        ).toBe(422);
      }
    }
  });

  it("rejects invented targets, unsupported actions and out-of-budget settings in requests and replies", async () => {
    const bad = [
      { mode: "run" },
      { mode: "check" },
      { scope: "receipt", metric: "otif" },
      { scope: "production", lever: "vehicles" },
      { targetId: "process:unknown" },
      { targetId: mixer.id },
      { targetId: "create:equipment:1" },
      { lever: "current" },
      { lever: "__proto__" },
      { values: [] },
      { values: [1, 1] },
      { values: [1, 2, 3, 4, 5, 6, 7] },
      { values: [1.5] },
      { values: [true] },
      { values: [0] },
      { values: [8] },
      { weeks: 0 },
      { weeks: 53 },
      { trials: 1 },
      { trials: "70" },
      { trials: 66_667 },
      { trials: 100_001, values: [1] },
      { metric: "cost" },
      { includeCost: 1 },
      { question: " " },
      { rationale: "x".repeat(301) },
      { rationale: "hidden\u202e" },
      { rate: 12 },
      { execute: true },
    ];
    for (const patch of bad) {
      const simulation = { ...proposal, ...patch };
      expect(
        (await call(endpoint, "POST", { ...trialTurn, simulation })).status,
      ).toBe(422);
    }
    expect(
      (await call(endpoint, "POST", { ...turn, simulation: proposal })).status,
    ).toBe(422);
    expect(upstream).not.toHaveBeenCalled();
    for (const patch of bad) {
      upstream.mockResolvedValueOnce(
        Response.json({ ...suggestion, simulation: { ...proposal, ...patch } }),
      );
      expect((await call(endpoint, "POST", trialTurn)).status).toBe(502);
    }
  });

  it("keeps simulations separate from model changes and focused discussions", async () => {
    const control = action("control:C1", { value: "clear" });
    const withControl = {
      ...trialTurn,
      targets: [
        ...trialTurn.targets,
        { ...mixer, id: control.id, kind: "object" },
      ],
    };
    upstream.mockResolvedValueOnce(
      Response.json({ ...suggestion, changes: [control] }),
    );
    expect((await call(endpoint, "POST", withControl)).status).toBe(502);
    upstream.mockResolvedValueOnce(
      Response.json({ ...response, changes: [control] }),
    );
    expect(
      (await call(endpoint, "POST", { ...withControl, simulation: proposal }))
        .status,
    ).toBe(502);
    const edits = {
      ...response,
      changes: [{ ...change, id: mixer.id, values: [300] }],
    };
    upstream.mockResolvedValueOnce(
      Response.json({ ...edits, simulation: proposal }),
    );
    expect((await call(endpoint, "POST", trialTurn)).status).toBe(502);
    upstream.mockResolvedValueOnce(Response.json(edits));
    expect(
      (await call(endpoint, "POST", { ...trialTurn, simulation: proposal }))
        .status,
    ).toBe(502);
    upstream.mockResolvedValueOnce(Response.json(suggestion));
    expect((await call(endpoint, "POST", turn)).status).toBe(502);
  });
  const step = (op: string, ref: string, fields: Record<string, string>) => ({
    op,
    ref,
    fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
  });
  const group = step("group", "G1", { name: "Inspection", parent: "g1" });
  const insert = step("insert", "B1", {
    kind: "activity",
    name: "Check",
    edge: "e1",
    group: "G1",
    minutes: "5",
    owner: "Lab",
  });
  const patch = step("block", "b1", { minutes: "8" });
  const operations = [
    insert,
    group,
    patch,
    step("edge", "E1", { from: "B1", to: "B2", kind: "material" }),
    step("block", "B2", {
      name: "Prepare",
      kind: "activity",
      material: "material:base",
      asset: "equipment:M2",
    }),
  ];
  const process = {
    id: flow.id,
    reason: "Receiving correction",
    assumption: false,
    operations,
  };
  it("keeps a graph revision together and scoped to the focused workflow", async () => {
    const reply = { ...response, changes: [process] };
    upstream.mockResolvedValueOnce(Response.json(reply));
    const input = {
      ...turn,
      targets: [
        ...turn.targets.slice(2),
        { ...flow, pending: JSON.stringify(operations) },
      ],
    };
    const res = await call(endpoint, "POST", input);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(reply);
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toEqual(input);
    upstream.mockResolvedValueOnce(Response.json(reply));
    expect(
      (await call(endpoint, "POST", { ...turn, focus: mixer.id })).status,
    ).toBe(502);
  });

  it("rejects malformed or oversized graph contexts before forwarding", async () => {
    for (const override of [
      { id: "process:" },
      { id: "process:invalid:name" },
      { current: "bad" },
      { current: "x".repeat(48001) },
      { current: JSON.stringify({ ...graph, focus: "b11" }) },
      { current: JSON.stringify({ ...graph, site }) },
      {
        current: JSON.stringify({
          ...graph,
          edges: [
            ["e1", "b1", "b2", "material", null, { mapSource: "Private" }],
          ],
        }),
      },
      {
        current: JSON.stringify({
          ...graph,
          blocks: [...graph.blocks, graph.blocks[0]],
        }),
      },
      { pending: "bad" },
      { pending: "x".repeat(32001) },
      { pending: JSON.stringify([step("block", "b60", { name: "Outside" })]) },
    ]) {
      expect(
        (
          await call(endpoint, "POST", {
            ...turn,
            focus: undefined,
            targets: [{ ...flow, ...override }],
          })
        ).status,
      ).toBe(422);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects a whole process revision for an unauthorized operation, duplicate, lock or invalid scoped link", async () => {
    const invalid = [
      [],
      Array(61).fill(patch),
      [patch, patch],
      [step("delete", "b1", { name: "Never" })],
      [step("block", "b1", { mapSource: "Private" })],
      [step("block", "b1", { kind: "activity" })],
      [step("block", "b1", { role: "sample" })],
      [step("block", "B1", { name: "Missing type" })],
      [step("block", "b11", { name: "Outside" })],
      [step("block", "b3", { name: "Locked" })],
      [step("block", "b1", { group: "g2" })],
      [step("block", "b1", { minutes: "-4" })],
      [step("block", "b1", { people: "2.5" })],
      [step("block", "b1", { owner: "All" })],
      [step("block", "b1", { condition: "script" })],
      [step("block", "b1", { skill: "material:base" })],
      [step("block", "b1", { skill: "equipment:other" })],
      [step("block", "b1", { asset: "create:equipment:1" })],
      [step("group", "G2", { name: "Cycle", parent: "G2" })],
      [step("edge", "E1", { from: "b2", to: "B9" })],
      [step("edge", "E1", { from: "b2", to: "e1" })],
      [step("edge", "e1", { kind: "script" })],
      [insert],
      [group, insert, step("edge", "e1", { name: "Already used" })],
      [group, insert, { ...insert, ref: "B2" }],
      [{ ...patch, fields: [...patch.fields, ...patch.fields] }],
      [{ ...patch, execute: "bad" }],
    ];
    for (const bad of [
      ...invalid.map((operations) => ({ ...process, operations })),
      { ...process, values: [] },
      { ...process, id: mixer.id },
      { ...process, id: "equipment:M2" },
      { ...change, id: flow.id },
      { ...patch, id: flow.id },
    ]) {
      upstream.mockResolvedValueOnce(
        Response.json({ ...response, changes: [bad] }),
      );
      expect(
        (await call(endpoint, "POST", { ...turn, focus: undefined })).status,
      ).toBe(502);
    }
  });
});

describe("Revision-scoped assistant queries", () => {
  const filter = {
    topic: "people",
    search: null,
    exact: false,
    role: "production",
    skills: ["F1", "F2"],
    shift: "early",
    kind: null,
    hazard: null,
  };
  const query = { ...filter, project_id: id, revision: 2, limit: 12 };
  const endpoint = "assistant/lookup";
  const single = {
    topic: "people",
    revision: 2,
    total: 1,
    rows: ["P004 · Früh · skills F1, F2"],
  };
  it("only sends the typed owner query, checks revision and rejects additional information", async () => {
    upstream.mockResolvedValueOnce(Response.json(single));
    const r = await call(endpoint, "POST", query);
    expect(await r.json()).toEqual(single);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toEqual(query);
    for (const bad of [
      { revision: 3 },
      { total: 22 },
      { topic: "materials" },
      { document: project.document },
    ]) {
      upstream.mockResolvedValueOnce(Response.json({ ...single, ...bad }));
      expect((await call(endpoint, "POST", query)).status).toBe(502);
    }
    for (const bad of [
      { project_id: "../projects" },
      { sql: "SELECT 1" },
      { topic: "map" },
      { skills: ["x".repeat(121)] },
      { limit: 26 },
    ])
      expect((await call(endpoint, "POST", { ...query, ...bad })).status).toBe(
        422,
      );
    expect(
      (await call(endpoint, "POST", query, "https://other.invalid")).status,
    ).toBe(403);
    expect(upstream).toHaveBeenCalledTimes(5);
  });
  it("rejects tool calls without consent, invented ids, compound actions and replies for other projects", async () => {
    const input = {
      context: "People",
      targets: [],
      history: [],
      message: "Which workers are qualified?",
    };
    const answer = {
      reply: "Checking.",
      questions: [],
      changes: [],
      lookup: filter,
    };
    upstream.mockResolvedValueOnce(Response.json(answer));
    expect((await call("assistant/chat", "POST", input)).status).toBe(502);
    for (const patch of [
      { lookup: { ...filter, project_id: id } },
      { questions: ["Run it?"] },
      { lookup: { ...filter, skills: {} } },
    ]) {
      upstream.mockResolvedValueOnce(Response.json({ ...answer, ...patch }));
      expect(
        (await call("assistant/chat", "POST", { ...input, allowLookup: true }))
          .status,
      ).toBe(502);
    }
    upstream.mockResolvedValueOnce(Response.json(answer));
    expect(
      await (
        await call("assistant/chat", "POST", { ...input, allowLookup: true })
      ).json(),
    ).toEqual(answer);
    for (const category of ["timeout", "provider-access", "arbitrary"]) {
      upstream.mockResolvedValueOnce(
        new Response("private", {
          status: 502,
          headers: { "X-Twin-Error": category },
        }),
      );
      const failure = await call("assistant/chat", "POST", input);
      expect(failure.headers.get("x-twin-error")).toBe(
        category === "arbitrary" ? null : category,
      );
      expect(await failure.text()).not.toContain("private");
    }
  });
});
