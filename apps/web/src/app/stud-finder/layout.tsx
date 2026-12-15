import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "StudFinder", robots: { index: false } };

export default function StudFinderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-2 text-sm text-primary"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> All apps
      </Link>
      <h1 className="mt-8 text-3xl font-semibold tracking-tight">StudFinder</h1>
      {children}
    </main>
  );
}
