// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { proxy } from "./proxy";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("WEB_ACCESS_USERNAME", "researcher");
  vi.stubEnv("WEB_ACCESS_PASSWORD", "a-long-preview-password");
});

afterEach(() => vi.unstubAllEnvs());

describe("deployment access boundary", () => {
  it("serves the public landing page and its assets without credentials", () => {
    const home = proxy(new NextRequest("https://research.example/"));
    expect(home.headers.get("x-middleware-rewrite")).toBe(
      "https://research.example/landing/index.html",
    );

    const asset = proxy(
      new NextRequest("https://research.example/landing/landing.css", {
        method: "HEAD",
      }),
    );
    expect(asset.headers.get("x-middleware-next")).toBe("1");
  });

  it("challenges requests without valid credentials", () => {
    const response = proxy(
      new NextRequest("https://research.example/portfolio"),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Basic");
  });

  it("allows correctly authenticated requests", () => {
    const token = Buffer.from(
      "researcher:a-long-preview-password",
      "utf8",
    ).toString("base64");
    const request = new NextRequest("https://research.example/portfolio", {
      headers: { authorization: `Basic ${token}` },
    });
    const response = proxy(request);

    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("fails closed when deployment credentials are missing", () => {
    vi.stubEnv("WEB_ACCESS_PASSWORD", "");
    const response = proxy(
      new NextRequest("https://research.example/portfolio"),
    );

    expect(response.status).toBe(503);
  });

  it("leaves local development unchallenged", () => {
    vi.stubEnv("NODE_ENV", "development");
    const response = proxy(new NextRequest("http://localhost:3000/portfolio"));

    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
