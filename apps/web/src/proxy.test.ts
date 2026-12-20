// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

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
  it("keeps the previous public game link working", () => {
    const response = proxy(new NextRequest(origin + "/lean-or-leaf?start=1"));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      origin + "/lean-or-leave?start=1",
    );
  });

  it.each(["GET", "HEAD"])(
    "serves only public app entries and listed tour assets for %s",
    (method) => {
      const landing = proxy(new NextRequest(origin + "/portfolio", { method }));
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
          proxy(new NextRequest(origin + path, { method })).headers.get(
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
  ])("challenges %s without credentials", (path) => {
    const response = proxy(new NextRequest(origin + path));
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
  ])("keeps writes to %s behind the gate", (path) => {
    expect(
      proxy(new NextRequest(origin + path, { method: "POST" })).status,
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
  ])("preserves the destination of %s after authentication", (path, target) => {
    const response = proxy(
      new NextRequest(origin + path, { headers: { authorization } }),
    );
    expect(response.headers.get("location")).toBe(origin + target);
  });

  it.each([
    "/portfolio/overview",
    "/lean-or-leave/spiel",
    "/stud-finder/feature",
  ])("allows authenticated requests to %s", (path) => {
    const response = proxy(
      new NextRequest(origin + path, { headers: { authorization } }),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("keeps plant photos behind the gate and opens the authenticated calendar", () => {
    const access = proxy(
      new NextRequest(origin + "/plants", { headers: { authorization } }),
    );
    expect(access.headers.get("x-middleware-next")).toBe("1");
    const upload = proxy(
      new NextRequest(origin + "/api/plants/analyze", { method: "POST" }),
    );
    expect(upload.status).toBe(401);
  });

  it("fails closed when deployment credentials are missing", () => {
    vi.stubEnv("WEB_ACCESS_PASSWORD", "");
    expect(proxy(new NextRequest(origin + "/portfolio/overview")).status).toBe(
      503,
    );
  });

  it("leaves local development unchallenged", () => {
    vi.stubEnv("NODE_ENV", "development");
    const response = proxy(
      new NextRequest("http://localhost:3000/portfolio/overview"),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
