import Link from "next/link";
import { ClerkFailed, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";
import { ArrowLeft, Orbit } from "lucide-react";
import { notFound } from "next/navigation";
import { identity } from "@/lib/identity";
import { signInReturn } from "@/lib/sign-in-return";

export function AccountEntry({
  create,
  next,
}: {
  create: boolean;
  next?: string | string[];
}) {
  if (identity().mode !== "clerk") notFound();
  const destination = signInReturn(next);
  const suffix =
    destination === "/" ? "" : "?next=" + encodeURIComponent(destination);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-3 py-8">
      <Link
        href="/"
        className="inline-flex min-h-10 items-center gap-2 self-start rounded-lg px-2 text-sm font-medium text-primary hover:bg-accent"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> All apps
      </Link>
      <div className="flex items-center justify-center gap-2 text-lg font-bold tracking-tight">
        <Orbit aria-hidden="true" className="size-7 text-primary" />
        Personal Universe
      </div>
      {destination.startsWith("/portfolio/") && (
        <Link
          href="/portfolio/visitor"
          className="self-center text-sm font-medium text-primary underline underline-offset-4"
        >
          View portfolio as a visitor
        </Link>
      )}
      <div className="grid min-h-64 justify-items-center">
        <ClerkLoading>
          <div
            role="status"
            className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6"
          >
            <p className="text-sm text-muted-foreground">
              Loading {create ? "registration" : "sign-in"}…
            </p>
            <div className="h-10 rounded-lg bg-muted motion-safe:animate-pulse" />
            <div className="h-10 rounded-lg bg-muted motion-safe:animate-pulse" />
          </div>
        </ClerkLoading>
        {create ? (
          <SignUp
            routing="path"
            path="/sign-up"
            signInUrl={"/sign-in" + suffix}
            forceRedirectUrl={destination}
          />
        ) : (
          <SignIn
            routing="path"
            path="/sign-in"
            signUpUrl={"/sign-up" + suffix}
            forceRedirectUrl={destination}
          />
        )}
        <ClerkFailed>
          <p role="alert" className="rounded-xl border bg-card p-5 text-sm">
            Sign-in is temporarily unavailable. Please try again later.
          </p>
        </ClerkFailed>
      </div>
    </main>
  );
}
