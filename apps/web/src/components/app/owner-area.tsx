import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { identity, workspaceRole } from "@/lib/identity";
import { SessionBoundary } from "./session-boundary";

// Keep the existing browser-local stores unmounted for all other accounts.
export async function OwnerArea({ children }: { children: React.ReactNode }) {
  const config = identity();
  if (config.mode === "legacy") return children;
  if (config.mode === "unavailable") redirect("/");
  const session = await auth({ acceptsToken: "session_token" });
  if (!session.userId || workspaceRole(config, session) !== "owner")
    redirect("/private");
  return (
    <SessionBoundary expectedUser={session.userId}>{children}</SessionBoundary>
  );
}
