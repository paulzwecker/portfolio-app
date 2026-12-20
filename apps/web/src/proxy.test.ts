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

describe("deployment access boundary", () => {
  it("keeps the previous public game link working", async () => {
    const response = await proxy(
      new NextRequest(origin + "/lean-or-leaf?start=1"),
    );
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      origin + "/lean-or-leave?start=1",
    );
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
        "/lean-or-leave",
        "/stud-finder",
        "/lf-detail",
        "/lf-detail/gt-vii.mp4",
        "/lf-detail/gt-vii-back.mp4",
        "/landing/landing.css",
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
    "/research",
    "/stud-finder/feature",
    "/stud-finder/unknown",
    "/lean-or-leave/spiel",
    "/lf-detail/unknown",
    "/lf-detail/unlisted.mp4",
    "/lf-detail/studio-v1.mp4",
    "/lf-detail/gt-vi.mp4",
    "/lf-detail/gt-vii.blend",
    "/lean-or-leave/unknown",
    "/lean-or-leaf/spiel",
    "/lean-or-leaf/unknown",
    "/api/research/portfolios",
    "/landing/unlisted.json",
  ])("challenges %s without credentials", async (path) => {
    const response = await proxy(new NextRequest(origin + path));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Basic");
  });

  it.each([
    "/",
    "/portfolio",
    "/lean-or-leave",
    "/stud-finder",
    "/lf-detail",
    "/lf-detail/gt-vii.mp4",
    "/lf-detail/gt-vii-back.mp4",
    "/lf-detail/gt-vi.mp4",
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
    ["/lean-or-leaf/spiel?week=1", "/lean-or-leave/spiel?week=1"],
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

  it.each([
    "/portfolio/overview",
    "/lean-or-leave/spiel",
    "/stud-finder/feature",
  ])("allows authenticated requests to %s", async (path) => {
    const response = await proxy(
      new NextRequest(origin + path, { headers: { authorization } }),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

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
