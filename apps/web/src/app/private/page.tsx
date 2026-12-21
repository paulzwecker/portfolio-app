import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, currentUser } from "@clerk/nextjs/server";
import { LockKeyhole } from "lucide-react";
import { Account } from "@/components/app/account";
import { Button } from "@/components/ui/button";
import { identity, workspaceRole } from "@/lib/identity";

export const metadata = {
  title: "Private workspace · Personal Universe",
  robots: { index: false, follow: false },
};

// A signed-in user can identify their own verified test account during setup.
// Ownership is assigned separately by the operator, never from this page.
async function setupId() {
  const config = identity();
  if (config.mode !== "clerk") return;
  const session = await auth({ acceptsToken: "session_token" });
  const role = workspaceRole(config, session);
  if (role === "owner") redirect("/portfolio/overview");
  if (role !== "member" || config.owner || process.env.VERCEL_ENV !== "preview")
    return;
  const user = await currentUser().catch(() => null);
  if (
    user &&
    user.id === session.userId &&
    user.primaryEmailAddress?.verification?.status === "verified"
  )
    return user.id;
}

export default async function PrivateWorkspace() {
  const id = await setupId();
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-5 px-6">
      <div className="flex items-center justify-between">
        <LockKeyhole className="size-7 text-primary" aria-hidden="true" />
        <Account />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">
        This workspace is private
      </h1>
      <p className="text-sm leading-6 text-muted-foreground">
        Only the owner can open this workspace. You can switch accounts or
        explore the public apps.
      </p>
      {id && (
        <div className="grid gap-1 rounded-xl border bg-card p-4">
          <span className="text-sm font-medium">
            Your verified test account
          </span>
          <code className="select-all break-all text-sm text-muted-foreground">
            {id}
          </code>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/portfolio/visitor">View portfolio as a visitor</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">All apps</Link>
        </Button>
      </div>
    </main>
  );
}
