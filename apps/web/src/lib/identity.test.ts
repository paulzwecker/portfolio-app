import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { proxy } from "@/proxy";
import { GET as portfolios } from "@/app/api/research/[...path]/route";
import { POST as analyze } from "@/app/api/plants/analyze/route";
import { GET as health } from "@/app/api/health/route";
import { identity } from "./identity";
import { signInReturn } from "./sign-in-return";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs/server", () => ({
  auth,
  clerkMiddleware:
    (handler: (session: typeof auth, req: NextRequest) => Promise<Response>) =>
    (req: NextRequest) =>
      handler(auth, req),
}));

const origin = "https://apps.example.test";
const request = (path: string, method = "GET") =>
  new NextRequest(origin + path, {
    method,
    headers: {
      origin,
      authorization: "Basic " + btoa("user:old-password"),
      "x-user-id": "user_owner",
      "content-type": "application/json",
    },
    body: method === "POST" ? "{}" : undefined,
  });
const visit = (path: string, method = "GET") =>
  proxy(request(path, method), {} as NextFetchEvent);
const context = { params: Promise.resolve({ path: ["portfolios"] }) };
const owner = {
  userId: "user_owner",
  sessionId: "sess_test",
  sessionClaims: { azp: origin },
  getToken: async () => "verified-session",
};

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_example");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_example");
  vi.stubEnv("CLERK_ALLOWED_ORIGINS", origin);
  vi.stubEnv("CLERK_OWNER_USER_ID", "user_owner");
  vi.stubEnv("WEB_ACCESS_USERNAME", "user");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "old-password");
  vi.stubEnv("API_BASE_URL", "https://api.example.test/");
  vi.stubEnv("API_ACCESS_TOKEN", "service-token");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([])));
  auth
    .mockReset()
    .mockResolvedValue({ userId: null, sessionId: null, sessionClaims: null });
});

describe("Clerk activation", () => {
  it.each([
    ["CLERK_SECRET_KEY", ""],
    ["CLERK_SECRET_KEY", "sk_live_wrong"],
    ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", ""],
    ["CLERK_OWNER_USER_ID", "not-an-id"],
    ["CLERK_ALLOWED_ORIGINS", "https://*.example.test"],
    ["CLERK_ALLOWED_ORIGINS", "https://example.test/extra"],
    ["VERCEL_ENV", "production"],
  ])(
    "locks private pages and handlers when %s is invalid",
    async (key, value) => {
      vi.stubEnv(key, value);
      expect((await visit("/")).status).toBe(200);
      expect((await visit("/plants")).status).toBe(503);
      expect((await health(request("/api/health"))).status).toBe(503);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("uses only the two Vercel preview hosts as defaults", () => {
    vi.stubEnv("CLERK_ALLOWED_ORIGINS", undefined);
    vi.stubEnv("VERCEL_URL", "build.example.test");
    vi.stubEnv("VERCEL_BRANCH_URL", "branch.example.test");
    expect(identity()).toMatchObject({
      mode: "clerk",
      origins: ["https://build.example.test", "https://branch.example.test"],
    });
  });

  it("keeps app entries and Clerk authentication steps public", async () => {
    for (const path of [
      "/",
      "/sign-in",
      "/sign-in/factor-one",
      "/sign-up/verify-email-address",
      "/portfolio",
      "/lean-or-leave",
      "/lf-detail",
    ]) {
      expect((await visit(path)).status).toBe(200);
    }
    expect((await visit("/sign-in-other")).status).toBe(307);
  });

  it("keeps the original in-app destination when sign-in is needed", async () => {
    const target = "/portfolio/overview?portfolio=one&view=details";
    const location = new URL((await visit(target)).headers.get("location")!);
    expect(location.pathname).toBe("/sign-in");
    expect(signInReturn(location.searchParams.get("next")!)).toBe(target);
    expect((await visit("/api/research/portfolios")).status).toBe(401);
    expect((await visit("/api/plants/analyze", "POST")).status).toBe(401);
    expect((await visit("/plants", "POST")).status).toBe(401);
  });

  it("does not grant access on registration or when the owner is unassigned", async () => {
    auth.mockResolvedValue({ ...owner, userId: "user_member" });
    for (const path of [
      "/plants",
      "/portfolio/overview",
      "/lean-or-leave/spiel",
      "/?portfolio=one",
    ]) {
      expect((await visit(path)).headers.get("location")).toBe(
        origin + "/private",
      );
    }
    expect((await visit("/api/research/portfolios")).status).toBe(403);
    expect((await analyze(request("/api/plants/analyze", "POST"))).status).toBe(
      403,
    );
    vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
    auth.mockResolvedValue(owner);
    expect(
      (await portfolios(request("/api/research/portfolios"), context)).status,
    ).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("checks the owner again inside handlers before sending either credential", async () => {
    auth.mockResolvedValue(owner);
    for (const path of [
      "/portfolio/overview",
      "/lean-or-leave/spiel",
      "/plants",
    ])
      expect((await visit(path)).headers.get("x-middleware-next")).toBe("1");
    const result = await portfolios(
      request("/api/research/portfolios"),
      context,
    );
    expect(result.status).toBe(200);
    const headers = new Headers(vi.mocked(fetch).mock.calls[0][1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer verified-session");
    expect(headers.get("x-api-access-token")).toBe("service-token");
    expect(headers.has("x-user-id")).toBe(false);
    auth.mockResolvedValue({ ...owner, getToken: async () => null });
    expect((await health(request("/api/health"))).status).toBe(401);
    auth.mockRejectedValue(new Error("not for the browser"));
    expect((await health(request("/api/health"))).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { azp: "https://other.example.test" },
    {},
    { azp: origin, act: { sub: "other" } },
    { azp: origin, sts: "pending" },
  ])(
    "ignores an unusable session even with a valid old password",
    async (sessionClaims) => {
      auth.mockResolvedValue({ ...owner, sessionClaims });
      const result = await portfolios(
        request("/api/research/portfolios"),
        context,
      );
      expect(result.status).toBe(401);
      expect(result.headers.get("cache-control")).toBe("no-store");
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    "https://example.test",
    "//example.test",
    "/\\example.test",
    "/%2fother",
    "/api/health",
    "/sign-up",
    "/../api/health",
  ])("discards unsafe return value %s", (value) => {
    expect(signInReturn(value)).toBe("/");
  });
});
