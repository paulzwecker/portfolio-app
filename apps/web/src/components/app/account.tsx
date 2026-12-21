import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { LogIn } from "lucide-react";
import { identity } from "@/lib/identity";
import { Button } from "@/components/ui/button";

export async function Account() {
  const config = identity();
  if (config.mode === "legacy") return null;
  if (config.mode === "unavailable") {
    return (
      <span className="text-xs text-muted-foreground">Sign-in unavailable</span>
    );
  }
  const { userId } = await auth({ acceptsToken: "session_token" });
  if (!userId)
    return (
      <Button asChild className="px-3 text-xs sm:text-sm">
        <Link href="/sign-in">
          <LogIn aria-hidden="true" className="hidden size-4 sm:block" />
          Sign in
        </Link>
      </Button>
    );
  return (
    <div className="grid size-10 shrink-0 place-items-center">
      <UserButton appearance={{ elements: { avatarBox: "size-9" } }} />
    </div>
  );
}
