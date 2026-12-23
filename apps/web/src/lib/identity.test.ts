import {
  publicationKey,
  visitorCompanyPath,
} from "@/components/features/portfolio/visitor/links";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { proxy } from "@/proxy";
import { GET as portfolios } from "@/app/api/research/[...path]/route";
import { POST as analyze } from "@/app/api/plants/analyze/route";
import { GET as health } from "@/app/api/health/route";
import { checkProductionAccess, identity } from "./identity";
import { workspaceAccess } from "./server-access";
import { signInReturn } from "./sign-in-return";
import {
  visitorPortfolio,
  visitorCompany,
  visitorComparison,
  visitorDirectory,
  visitorSummary,
  visitorTransactions,
  visitorReview,
  visitorCalendar,
  visitorPerformance,
  visitorRisk,
} from "./visitor-portfolio";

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
  vi.stubEnv("API_BASE_URL", "https://live.example.test/");
  vi.stubEnv("API_ACCESS_TOKEN", "live-token");
  vi.stubEnv("CLERK_PREVIEW_API_BASE_URL", "https://api.example.test/");
  vi.stubEnv("CLERK_PREVIEW_API_ACCESS_TOKEN", "service-token");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([])));
  auth
    .mockReset()
    .mockResolvedValue({ userId: null, sessionId: null, sessionClaims: null });
});

describe("Clerk activation", () => {
  it("allows explicit production enrollment without granting a Clerk account data access", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_example");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_example");
    vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
    vi.stubEnv("CLERK_ENROLLMENT_ONLY", "true");
    auth.mockResolvedValue(owner);
    expect(checkProductionAccess).not.toThrow();
    const visitWithoutPassword = (path: string) =>
      proxy(new NextRequest(origin + path), {} as NextFetchEvent);
    expect((await visitWithoutPassword("/sign-up")).status).toBe(200);
    expect((await visitWithoutPassword("/sign-in")).status).toBe(200);
    for (const path of [
      "/plants",
      "/lean-lab/lean-or-leave",
      "/portfolio/overview",
      "/api/research/portfolios",
    ]) {
      expect((await visitWithoutPassword(path)).status).toBe(401);
      expect((await visit(path)).status).toBe(200);
    }
    const noPassword = new NextRequest(origin + "/api/research/portfolios");
    expect((await portfolios(noPassword, context)).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
    expect(await workspaceAccess(request("/api/health"))).toMatchObject({
      baseUrl: "https://live.example.test/",
      apiToken: "live-token",
    });
    expect(await workspaceAccess(request("/api/health"))).not.toHaveProperty(
      "authorization",
    );
    vi.stubEnv("WEB_ACCESS_PASSWORD", undefined);
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("WEB_ACCESS_PASSWORD", "old-password");
    vi.stubEnv("CLERK_OWNER_USER_ID", "user_owner");
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("CLERK_ENROLLMENT_ONLY", undefined);
    auth.mockResolvedValue({ ...owner, userId: "user_member" });
    expect((await visit("/api/research/portfolios")).status).toBe(403);
  });

  it("rejects enrollment flags on previews and malformed flags on production", () => {
    vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
    vi.stubEnv("CLERK_ENROLLMENT_ONLY", "true");
    expect(identity().mode).toBe("unavailable");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_example");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_example");
    vi.stubEnv("CLERK_ENROLLMENT_ONLY", "yes");
    expect(checkProductionAccess).toThrow();
  });

  it("blocks an incomplete production build before replacing the live gate", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(checkProductionAccess).toThrow("Production access is incomplete");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_example");
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_example");
    vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("CLERK_OWNER_USER_ID", "user_owner");
    vi.stubEnv("CLERK_ALLOWED_ORIGINS", undefined);
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("CLERK_ALLOWED_ORIGINS", "http://localhost:3000");
    expect(checkProductionAccess).toThrow();
    vi.stubEnv("CLERK_ALLOWED_ORIGINS", origin);
    expect(checkProductionAccess).not.toThrow();
  });

  it("keeps a fully configured password-only deployment available", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    for (const key of [
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
      "CLERK_SECRET_KEY",
      "CLERK_OWNER_USER_ID",
      "CLERK_OWNER_PORTFOLIO_ID",
      "CLERK_ALLOWED_ORIGINS",
      "CLERK_ISSUER",
      "CLERK_JWT_KEY",
    ])
      vi.stubEnv(key, undefined);
    expect(checkProductionAccess).not.toThrow();
    vi.stubEnv("WEB_ACCESS_PASSWORD", "");
    expect(checkProductionAccess).toThrow();
  });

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
      "/lean-lab",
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

  it("links from the private explorer with the same public key as the API", async () => {
    const id = "00000000-0000-0000-0000-000000000001";
    const key = await publicationKey(id);
    expect(key).toBe("7c3ccd10bb7ec37b46d3");
    expect(await publicationKey("a private selector")).toBeNull();
    expect(visitorCompanyPath(key!, "none", "thesis")).toBe(
      "/portfolio/visitor?section=company&issuer=7c3ccd10bb7ec37b46d3&listing=none&view=thesis",
    );
  });
  it("only opens the exact read-only visitor page, including for members", async () => {
    for (const userId of [null, "user_member", "user_owner"]) {
      auth.mockResolvedValue({ ...owner, userId });
      expect((await visit("/portfolio/visitor")).status).toBe(200);
      if (userId !== "user_owner") {
        expect((await visit("/portfolio/visitor/overview")).status).toBe(307);
        expect((await visit("/portfolio/visitor", "POST")).status).toBe(
          userId ? 403 : 401,
        );
        expect((await visit("/api/research/portfolios")).status).toBe(
          userId ? 403 : 401,
        );
      }
    }
  });

  it("only opens the example builder to visitors and other signed-in users", async () => {
    const example = "/lean-lab/factory-twin/plant";
    for (const userId of [null, "user_member", "user_owner"]) {
      auth.mockResolvedValue({ ...owner, userId });
      expect((await visit(example)).status).toBe(200);
      expect(
        (await visit("/api/lean-or-leave/factory-twin/public")).status,
      ).toBe(200);
      if (userId === "user_owner") continue;
      for (const route of [
        "/api/lean-or-leave/factory-twin",
        "/api/lean-or-leave/factory-twin/publish",
      ])
        expect((await visit(route, "POST")).status).toBe(userId ? 403 : 401);
      expect((await visit(example + "/private")).status).toBe(307);
      expect((await visit("/lean-or-leave/site-builder")).status).toBe(307);
      expect((await visit(example, "POST")).status).toBe(userId ? 403 : 401);
      expect((await visit("/api/lean-or-leave/projects")).status).toBe(
        userId ? 403 : 401,
      );
    }
  });

  it("keeps visitor companies listing-specific and rejects foreign fields, links and selectors", async () => {
    auth.mockResolvedValue(owner);
    const issuer = "a".repeat(20),
      listing = "b".repeat(20);
    const company = {
      issuer,
      listing,
      as_of: "2026-12-01",
      scores: [],
      models: [],
      papers: [],
      series: [],
      filings: [],
    };
    expect(await visitorCompany("../portfolios", listing)).toBe("unavailable");
    expect(await visitorCompany(issuer, "../../private")).toBe("unavailable");
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(company));
    expect(await visitorCompany(issuer, listing)).toEqual(company);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toBe(
      "https://api.example.test/v1/visitor/portfolio/companies/" +
        issuer +
        "/" +
        listing,
    );
    expect([...new Headers(options?.headers).keys()]).toEqual([
      "x-api-access-token",
    ]);
    const paper = {
      kind: "Company paper",
      published: company.as_of,
      method: null,
      markdown: "# Thesis",
    };
    const filing = { kind: "10-Q", period: null, published: company.as_of };
    for (const invalid of [
      { listing: issuer },
      { issuer: listing },
      { portfolio_id: "private" },
      { papers: [{ ...paper, author_id: "private" }] },
      {
        papers: [{ ...paper, markdown: "![Pixel](https://tracker.example/)" }],
      },
      {
        filings: [
          {
            ...filing,
            url: "https://www.sec.gov.example.test/Archives/edgar/abc",
          },
        ],
      },
      {
        filings: [
          {
            ...filing,
            url: "https://www.sec.gov/Archives/edgar/abc?access=private",
          },
        ],
      },
      {
        series: [
          {
            key: "annual:" + issuer,
            label: "Profit",
            unit: "USD",
            points: [
              {
                day: company.as_of,
                value: "25",
                source: "Reported",
                quantity: 15,
              },
            ],
          },
        ],
      },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(
        Response.json({ ...company, ...invalid }),
      );
      expect(await visitorCompany(issuer, listing)).toBe("unavailable");
    }
    const row = {
      key: issuer,
      name: "Issuer",
      currency: null,
      lifecycle: null,
      listings: [],
      paper_date: null,
      filing_date: null,
    };
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ issuers: [row] }));
    expect(await visitorDirectory()).toEqual({ issuers: [row] });
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ issuers: [{ ...row, owner: "other" }] }),
    );
    expect(await visitorDirectory()).toBe("unavailable");
  });

  it("accepts only published quote and assessment fields, including when signed in", async () => {
    auth.mockResolvedValue(owner);
    const quote = {
      listing: "a".repeat(20),
      currency: "EUR",
      day: "2026-12-17",
      close: "124.50",
      return_3m: null,
    };
    const score = {
      name: "DURABILITY_10Y",
      score: "7.5",
      maximum: "10",
      direction: "HIGHER_IS_BETTER",
      effective: "2026-12-12",
    };
    const rating = { issuer: "b".repeat(20), scores: [score] };
    const comparison = { quotes: [quote], ratings: [rating] };
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(comparison));
    expect(await visitorComparison()).toEqual(comparison);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/v1\/visitor\/portfolio\/comparison$/);
    expect(Object.keys(options?.headers ?? {})).toEqual(["X-API-Access-Token"]);
    for (const invalid of [
      { portfolio_id: "private" },
      { quotes: [{ ...quote, quantity: "123" }] },
      { quotes: [{ ...quote, listing: "private" }] },
      { ratings: [{ ...rating, notes: "private" }] },
      {
        ratings: [
          { ...rating, scores: [{ ...score, agent_message: "private" }] },
        ],
      },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(
        Response.json({ ...comparison, ...invalid }),
      );
      expect(await visitorComparison()).toBe("unavailable");
    }
  });
  it("loads the same limited projection for the owner and guests without forwarding a session", async () => {
    auth.mockResolvedValue(owner);
    const data = {
      market_date: "2026-12-18",
      holdings: [{ name: "Example", ticker: "EX", weight_percent: "5.21" }],
    };
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(data));
    expect(await visitorPortfolio()).toEqual(data);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toBe("https://api.example.test/v1/visitor/portfolio");
    expect(options).toMatchObject({
      method: "GET",
      headers: { "X-API-Access-Token": "service-token" },
      redirect: "error",
      cache: "no-store",
    });
    expect([...new Headers(options?.headers).keys()]).toEqual([
      "x-api-access-token",
    ]);
    for (const invalid of [
      { ...data, id: "private" },
      { ...data, holdings: [{ ...data.holdings[0], quantity: "1" }] },
      {
        ...data,
        holdings: [{ ...data.holdings[0], weight_percent: "1.234567" }],
      },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json(invalid));
      expect(await visitorPortfolio()).toBe("unavailable");
    }
  });

  it("uses only the fixed tab endpoints and rejects unexpected nested data", async () => {
    auth.mockResolvedValue(owner);
    const allocation = {
      name: "Example",
      weight: "6.50",
      target: "8.00",
      gap: "1.50",
    };
    const strategy = {
      required_return: "15.00",
      max_position: "10.00",
      effective: "2026-10-01",
    };
    const data = {
      market_date: null,
      holdings: [],
      cash: allocation,
      allocations: [allocation],
      top_five: null,
      country: [],
      technology: [],
      strategy,
    };
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(data));
    expect(await visitorSummary()).toEqual(data);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      "https://api.example.test/v1/visitor/portfolio/summary",
    );
    for (const invalid of [
      { ...data, strategy: { ...strategy, markdown: "private" } },
      { ...data, allocations: [{ ...allocation, quantity: "45" }] },
      { ...data, cash: { ...allocation, amount: 59 } },
      {
        ...data,
        country: [
          {
            label: "unknown",
            weight: "15.00",
            tickers: ["EX"],
            valuation: "99",
          },
        ],
      },
      { ...data, top_five: "120.00" },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json(invalid));
      expect(await visitorSummary()).toBe("unavailable");
    }
    const metric = {
      name: "Example",
      ticker: "EX",
      annual_return: "7.45",
      volatility: "22.01",
    };
    const risk = {
      window: "1Y",
      through: "2026-04-04",
      holdings: [metric],
      portfolio: metric,
      benchmark: metric,
    };
    for (const payload of [
      { ...risk, window: "3Y" },
      { ...risk, holdings: [{ ...metric, listing_id: "internal" }] },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json(payload));
      expect(await visitorRisk("1Y")).toBe("unavailable");
    }
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        items: [
          { month: "2026-01", kind: "BUY", share: "25.00", amount: "1234.56" },
        ],
      }),
    );
    expect(await visitorTransactions()).toBe("unavailable");
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        items: [
          { name: "Example", published: null, status: "Private assessment" },
        ],
      }),
    );
    expect(await visitorReview()).toBe("unavailable");
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ month: "2026-11", events: [] }),
    );
    expect(await visitorCalendar("2026-10")).toBe("unavailable");
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        periods: [
          {
            period: "Week",
            start: "2026-04-01",
            end: "2026-04-01",
            total_return: "3.00",
            annualized_irr: null,
            drawdown: null,
            benchmark: null,
            points: [["2026-04-01", "3.00", null, "124.51"]],
          },
        ],
      }),
    );
    expect(await visitorPerformance()).toBe("unavailable");
    for (const [, options] of vi.mocked(fetch).mock.calls) {
      expect(options?.headers).toEqual({
        "X-API-Access-Token": "service-token",
      });
      expect(options).toMatchObject({
        method: "GET",
        redirect: "error",
        cache: "no-store",
      });
    }
  });

  it("never relays arbitrary paths and preserves the limited view during upgrades", async () => {
    expect(await visitorRisk("../portfolios")).toBe("unavailable");
    expect(await visitorCalendar("2026-01/../portfolios")).toBe("unavailable");
    expect(fetch).not.toHaveBeenCalled();
    for (const status of [401, 404]) {
      vi.mocked(fetch).mockResolvedValueOnce(
        Response.json({ detail: "private" }, { status }),
      );
      expect(await visitorSummary()).toBe("private");
    }
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ detail: "private" }, { status: 503 }),
    );
    expect(await visitorSummary()).toBe("unavailable");
  });

  it("never fetches a production projection on a preview with no isolated backend", async () => {
    vi.stubEnv("CLERK_PREVIEW_API_BASE_URL", undefined);
    expect(await visitorPortfolio()).toBe("private");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await visitorPortfolio()).toBe("private");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not grant access on registration or when the owner is unassigned", async () => {
    auth.mockResolvedValue({ ...owner, userId: "user_member" });
    for (const path of [
      "/plants",
      "/portfolio/overview",
      "/lean-lab/lean-or-leave",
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

  it.each(["CLERK_PREVIEW_API_BASE_URL", "CLERK_PREVIEW_API_ACCESS_TOKEN"])(
    "keeps the owner's session away from the shared API when %s is missing",
    async (key) => {
      vi.stubEnv(key, undefined);
      auth.mockResolvedValue(owner);
      expect((await visit("/portfolio/overview")).status).toBe(200);
      expect(
        (await portfolios(request("/api/research/portfolios"), context)).status,
      ).toBe(503);
      expect((await health(request("/api/health"))).status).toBe(503);
      expect(
        (await analyze(request("/api/plants/analyze", "POST"))).status,
      ).toBe(503);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("keeps live credentials exclusive to the live service", async () => {
    vi.stubEnv("MODEL_PROPOSAL_REVIEWER_TOKEN", "live-review");
    auth.mockResolvedValue(owner);
    expect(await workspaceAccess(request("/api/health"))).toMatchObject({
      baseUrl: "https://api.example.test/",
      apiToken: "service-token",
      modelReviewer: undefined,
    });
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_example");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_example");
    expect(await workspaceAccess(request("/api/health"))).toMatchObject({
      baseUrl: "https://live.example.test/",
      apiToken: "live-token",
      modelReviewer: "live-review",
    });
  });

  it.each([401, 403])(
    "preserves access status %i without upstream details",
    async (status) => {
      auth.mockResolvedValue(owner);
      vi.mocked(fetch).mockResolvedValueOnce(
        Response.json({ detail: "internal reason" }, { status }),
      );
      const result = await portfolios(
        request("/api/research/portfolios"),
        context,
      );
      expect(result.status).toBe(status);
      expect(result.headers.get("cache-control")).toContain("no-store");
      expect(await result.text()).not.toContain("internal reason");
    },
  );

  it("checks the owner again inside handlers before sending either credential", async () => {
    auth.mockResolvedValue(owner);
    for (const path of [
      "/portfolio/overview",
      "/lean-lab/lean-or-leave",
      "/plants",
    ])
      expect((await visit(path)).headers.get("x-middleware-next")).toBe("1");
    const result = await portfolios(
      request("/api/research/portfolios"),
      context,
    );
    expect(result.status).toBe(200);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      "https://api.example.test/v1/portfolios",
    );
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
    "/stud-finder/feature",
    "/../api/health",
  ])("discards unsafe return value %s", (value) => {
    expect(signInReturn(value)).toBe("/");
  });
});
