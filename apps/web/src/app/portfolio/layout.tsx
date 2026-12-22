import { appIcons } from "@/lib/app-metadata";
import { Account } from "@/components/app/account";
import { OwnerArea } from "@/components/app/owner-area";
import { Button } from "@/components/ui/button";
import { previewWithoutBackend } from "@/lib/server-access";
import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceShell } from "@/components/app/workspace-shell";
export const metadata: Metadata = {
  title: "Portfolio Research",
  icons: appIcons("portfolio"),
  description:
    "An equity research and portfolio management workspace for long-term ownership.",
};

export default function PortfolioLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (previewWithoutBackend())
    return (
      <OwnerArea>
        <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-5 px-6">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-primary">
              Portfolio Research · Preview
            </span>
            <Account />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Owner access confirmed
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            You’re signed in as the owner of this preview. Your live portfolio
            is separate. Portfolio data will appear here once a test database is
            connected.
          </p>
          <Button asChild className="justify-self-start">
            <Link href="/">All apps</Link>
          </Button>
        </main>
      </OwnerArea>
    );
  return (
    <OwnerArea>
      <WorkspaceShell account={<Account />}>{children}</WorkspaceShell>
    </OwnerArea>
  );
}
