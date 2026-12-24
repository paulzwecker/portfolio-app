// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { proxy as handle } from "./proxy";
const proxy = (request: NextRequest) => handle(request, {} as NextFetchEvent);

const origin = "https://research.example";
const authorization =
  "Basic " +
  Buffer.from("researcher:a-long-preview-password").toString("base64");

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("WEB_ACCESS_USERNAME", "researcher");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "a-long-preview-password");
});

afterEach(() => vi.unstubAllEnvs());

it.each(["GET", "POST"])(
  "routes Clerk %s through the configured Vercel host without sending the password",
  async (method) => {
    const app = "https://workspace-example.vercel.app";
    const endpoint = "/__clerk/v1/environment";
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_TARGET_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", new URL(app).hostname);
    vi.stubEnv(
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
      "pk_live_" + btoa("clerk.example.test$"),
    );
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_fixture");
    vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
    vi.stubEnv("CLERK_ENROLLMENT_ONLY", "true");
    vi.stubEnv("CLERK_ALLOWED_ORIGINS", app);
    const upstream = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ fixture: true }));
    vi.stubGlobal("fetch", upstream);
    const wrongHost = new NextRequest(
      "https://other-example.vercel.app" + endpoint,
    );
    expect((await proxy(wrongHost)).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
    const response = await proxy(
      new NextRequest(app + endpoint, {
        method,
        body: method === "POST" ? "example=test" : undefined,
        headers: {
          authorization,
          "x-forwarded-host": "unused.example.test",
          "x-forwarded-proto": "https",
        },
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ fixture: true });
    expect(upstream).toHaveBeenCalledOnce();
    const [target, init] = upstream.mock.calls[0];
    expect(new URL(String(target)).pathname).toBe("/v1/environment");
    const headers = new Headers(init?.headers);
    expect(headers.get("Clerk-Proxy-Url")).toBe(app + "/__clerk");
    expect(headers.has("authorization")).toBe(false);
    if (method === "POST")
      expect(await new Response(init?.body).text()).toBe("example=test");
    expect(response.headers.has("Clerk-Secret-Key")).toBe(false);
  },
);

describe("deployment access boundary", () => {
  it.each(["/stud-finder", "/stud-finder/feature"])(
    "returns old bookmarks at %s to the hub without forwarding parameters",
    async (path) => {
      for (const method of ["GET", "HEAD"]) {
        const result = await proxy(
          new NextRequest(origin + path + "?portfolio=old", { method }),
        );
        expect(result.status).toBe(307);
        expect(result.headers.get("location")).toBe(origin + "/");
      }
    },
  );
  it("keeps the previous public game link working", async () => {
    const response = await proxy(
      new NextRequest(origin + "/lean-or-leaf?start=1"),
    );
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(origin + "/lean-lab?start=1");
  });

  it.each(["GET", "HEAD"])(
    "serves only public app entries and listed tour assets for %s",
    async (method) => {
      const landing = await proxy(
        new NextRequest(origin + "/portfolio", { method }),
      );
      expect(landing.headers.get("x-middleware-rewrite")).toBe(
        origin + "/landing/index.html",
      );
      for (const path of [
        "/",
        "/lean-lab",
        "/lean-lab/factory-twin",
        "/lean-lab/factory-twin/plant",
        "/lean-lab/game.svg",
        "/lean-lab/twin.svg",
        "/api/lean-or-leave/factory-twin/public",
        "/lean-or-leave/demo",
        "/lf-detail",
        "/lf-detail/911-v14.mp4",
        "/lf-detail/911-v14-back.mp4",
        "/lf-detail/911-v14-mobile.mp4",
        "/lf-detail/911-v14-mobile-back.mp4",
        "/landing/landing.css",
        "/favicon.ico",
        "/brand/hub/icon.svg",
        "/brand/lf-detail/icon.png",
        "/brand/lean-or-leave/apple-touch-icon.png",
        "/brand/portfolio/share.jpg",
        "/brand/plants/share.jpg",
      ]) {
        expect(
          (await proxy(new NextRequest(origin + path, { method }))).headers.get(
            "x-middleware-next",
          ),
        ).toBe("1");
      }
    },
  );

  it.each([
    "/portfolio/overview",
    "/portfolio/research",
    "/portfolio/feature",
    "/portfolio?portfolio=id",
    "/?portfolio=id",
    "/plants",
    "/api/plants/analyze",
    "/api/lean-or-leave/demo",
    "/api/lean-or-leave/projects",
    "/lean-lab/lean-or-leave",
    "/lean-lab/factory-twin/plant/private",
    "/api/lean-or-leave/factory-twin",
    "/api/lean-or-leave/factory-twin/publish",
    "/api/lean-or-leave/factory-twin/public/draft",
    "/lean-or-leave/site-builder",
    "/lean-or-leave/beispiel/private",
    "/api/lean-or-leave/beispiel",
    "/lean-or-leave/demo/private",
    "/research",
    "/stud-finder/unknown",
    "/lean-or-leave/spiel",
    "/lf-detail/unknown",
    "/lf-detail/unlisted.mp4",
    "/lf-detail/studio-v1.mp4",
    "/lf-detail/gt-vi.mp4",
    "/lf-detail/gt-vii.mp4",
    "/lf-detail/gt-vii-back.mp4",
    "/lf-detail/911-v3.mp4",
    "/lf-detail/911-v3-back.mp4",
    "/lf-detail/911-v14.blend",
    "/lf-detail/911-v14.glb",
    "/lf-detail/911-v14.mkv",
    "/lf-detail/911-v3.blend",
    "/lf-detail/911-v3.glb",
    "/lf-detail/911-studio.html",
    "/lean-or-leave/unknown",
    "/lean-or-leaf/spiel",
    "/lean-or-leaf/unknown",
    "/api/research/portfolios",
    "/landing/unlisted.json",
    "/brand/plants/private.jpg",
    "/weihnachten/game.bin",
    "/weihnachten/extra",
    "/brand/other/share.jpg",
    "/brand/hub/share.jpg/private",
  ])("challenges %s without credentials", async (path) => {
    const response = await proxy(new NextRequest(origin + path));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Basic");
  });

  it.each([
    "/",
    "/portfolio",
    "/lean-or-leave",
    "/lean-or-leave/beispiel",
    "/lean-lab",
    "/lean-lab/factory-twin/plant",
    "/api/lean-or-leave/factory-twin/public",
    "/stud-finder",
    "/stud-finder/feature",
    "/lf-detail",
    "/lf-detail/911-v14.mp4",
    "/lf-detail/911-v14-back.mp4",
    "/lf-detail/911-v14-mobile.mp4",
    "/lf-detail/911-v14-mobile-back.mp4",
    "/lf-detail/gt-vi.mp4",
    "/brand/hub/share.jpg",
    "/favicon.ico",
  ])("keeps writes to %s behind the gate", async (path) => {
    expect(
      (await proxy(new NextRequest(origin + path, { method: "POST" }))).status,
    ).toBe(401);
  });

  it.each([
    [
      "/?portfolio=a&portfolio=b",
      "/portfolio/overview?portfolio=a&portfolio=b",
    ],
    [
      "/portfolio?portfolio=a&executionRun=run",
      "/portfolio/overview?portfolio=a&executionRun=run",
    ],
    ["/portfolio/feature?view=tasks", "/portfolio/research?view=tasks"],
    ["/research?view=reviews", "/portfolio/research?view=reviews"],
    ["/company/id?view=history", "/portfolio/company/id?view=history"],
    ["/operations", "/portfolio/operations"],
    ["/lean-or-leaf/spiel?week=1", "/lean-lab/lean-or-leave?week=1"],
    ["/universe?view=calendar", "/portfolio/universe?view=calendar"],
  ])(
    "preserves the destination of %s after authentication",
    async (path, target) => {
      const response = await proxy(
        new NextRequest(origin + path, { headers: { authorization } }),
      );
      expect(response.headers.get("location")).toBe(origin + target);
    },
  );

  it.each(["/portfolio/overview", "/lean-lab/lean-or-leave"])(
    "allows authenticated requests to %s",
    async (path) => {
      const response = await proxy(
        new NextRequest(origin + path, { headers: { authorization } }),
      );
      expect(response.headers.get("x-middleware-next")).toBe("1");
    },
  );

  it("only exempts the exact public demo POST", async () => {
    const post = async (path: string) =>
      proxy(
        new NextRequest(origin + "/api/lean-or-leave/" + path, {
          method: "POST",
        }),
      );
    expect((await post("demo")).headers.get("x-middleware-next")).toBe("1");
    for (const path of ["demo/extra", "projects", "projects/123/share"])
      expect((await post(path)).status).toBe(401);
  });
  it.each(["GET", "HEAD", "POST"])(
    "passes only the exact private entry to its password handler for %s",
    async (method) => {
      const response = await proxy(
        new NextRequest(origin + "/weihnachten", { method }),
      );
      expect(response.headers.get("x-middleware-next")).toBe("1");
    },
  );

  it("keeps plant photos behind the gate and opens the authenticated calendar", async () => {
    const access = await proxy(
      new NextRequest(origin + "/plants", { headers: { authorization } }),
    );
    expect(access.headers.get("x-middleware-next")).toBe("1");
    const upload = await proxy(
      new NextRequest(origin + "/api/plants/analyze", { method: "POST" }),
    );
    expect(upload.status).toBe(401);
  });

  it("fails closed when deployment credentials are missing", async () => {
    vi.stubEnv("WEB_ACCESS_PASSWORD", "");
    expect(
      (await proxy(new NextRequest(origin + "/portfolio/overview"))).status,
    ).toBe(503);
  });

  it("leaves local development unchallenged", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const response = await proxy(
      new NextRequest("http://localhost:3000/portfolio/overview"),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
