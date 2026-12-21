import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import PrivateWorkspace from "./page";

const { auth, currentUser } = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth, currentUser }));
vi.mock("@/components/app/account", () => ({ Account: () => null }));

const member = {
  userId: "user_self",
  sessionId: "sess_test",
  sessionClaims: { azp: "https://preview.example.test" },
};
const profile = {
  id: member.userId,
  primaryEmailAddress: { verification: { status: "verified" } },
};
const render = async () => renderToStaticMarkup(await PrivateWorkspace());

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_example");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_example");
  vi.stubEnv("CLERK_ALLOWED_ORIGINS", member.sessionClaims.azp);
  vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
  auth.mockResolvedValue(member);
  currentUser.mockResolvedValue(profile);
});

it("displays only the signed-in, verified user's own ID during setup", async () => {
  expect(await render()).toContain("user_self");
  currentUser.mockResolvedValue({ ...profile, id: "user_other" });
  expect(await render()).not.toContain("user_");
  currentUser.mockResolvedValue({
    id: member.userId,
    primaryEmailAddress: { verification: { status: "unverified" } },
  });
  expect(await render()).not.toContain("user_");
  currentUser.mockRejectedValue(new Error("not available"));
  expect(await render()).not.toContain("user_");
});

it("never loads a profile for guests, after assignment or in production", async () => {
  auth.mockResolvedValueOnce({ userId: null });
  expect(await render()).not.toContain("user_");
  vi.stubEnv("CLERK_OWNER_USER_ID", "user_other");
  expect(await render()).not.toContain("user_");
  vi.stubEnv("CLERK_OWNER_USER_ID", undefined);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_example");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_live_example");
  expect(await render()).not.toContain("user_");
  expect(currentUser).not.toHaveBeenCalled();
});
