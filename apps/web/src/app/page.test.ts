import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import AppHub from "./page";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("@/components/app/account", () => ({ Account: () => null }));
vi.mock("next/font/local", () => ({ default: () => ({ className: "" }) }));
vi.mock("next/image", () => ({ default: () => null }));

it("links only the verified owner to the private portfolio and keeps IDs off the hub", async () => {
  const origin = "https://hub.example.test";
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_example");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_example");
  vi.stubEnv("CLERK_ALLOWED_ORIGINS", origin);
  vi.stubEnv("CLERK_OWNER_USER_ID", "user_owner");
  const owner = {
    userId: "user_owner",
    sessionId: "sess_test",
    sessionClaims: { azp: origin },
  };
  for (const session of [
    { userId: null },
    { ...owner, userId: "user_member" },
    { ...owner, sessionId: null },
    { ...owner, sessionClaims: { azp: "https://other.example.test" } },
    owner,
  ]) {
    auth.mockResolvedValue(session);
    const html = renderToStaticMarkup(
      await AppHub({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain(
      session === owner
        ? 'href="/portfolio/overview"'
        : 'href="/portfolio/visitor"',
    );
    expect(html).not.toContain(
      session === owner
        ? 'href="/portfolio/visitor"'
        : 'href="/portfolio/overview"',
    );
    expect(html).not.toMatch(/user_(owner|member)|sess_test/);
    expect(html).not.toContain("<dialog");
  }
});
