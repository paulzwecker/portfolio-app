import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { Account } from "@/components/app/account";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Private workspace · Personal Universe",
  robots: { index: false, follow: false },
};

export default function PrivateWorkspace() {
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
      <Button asChild className="justify-self-start">
        <Link href="/">All apps</Link>
      </Button>
    </main>
  );
}
