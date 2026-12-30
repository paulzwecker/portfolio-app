import { SessionBoundary } from "@/components/app/session-boundary";
import { auth } from "@clerk/nextjs/server";
import { identity, workspaceRole } from "@/lib/identity";
import { visitorBackend } from "@/lib/server-access";
import { linkPreview } from "@/lib/app-metadata";
import {
  FactoryTwin,
  PlantPreview,
} from "@/app/lean-or-leave/site-builder/builder";

export const metadata = {
  ...linkPreview(
    "lean-or-leave",
    "The Plant · Factory Twin",
    "Explore the plant, try different shifts and compare production scenarios. Guest changes stay in this tab.",
    "/lean-lab/factory-twin/plant",
  ),
  referrer: "no-referrer" as const,
};

export default async function PlantPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  // An isolated, tab-only reference plant. This link never connects to
  // saved projects, publications or the paid inference endpoint.
  const { view } = await searchParams;
  if (process.env.VERCEL_ENV === "preview" || !process.env.VERCEL_ENV) {
    if (view === "plant-preview") return <PlantPreview />;
    if (view === "assistant-preview")
      return <FactoryTwin owner={false} connected={false} preview />;
  }
  const config = identity();
  const publicView = view === "published";
  if (!publicView && config.mode === "clerk" && !config.enrollmentOnly) {
    const session = await auth({ acceptsToken: "session_token" });
    if (session.userId && workspaceRole(config, session) === "owner") {
      return (
        <SessionBoundary expectedUser={session.userId}>
          <FactoryTwin owner connected />
        </SessionBoundary>
      );
    }
  }
  return (
    <FactoryTwin
      owner={false}
      connected={
        (config.mode === "clerk" && !!visitorBackend()) ||
        process.env.VERCEL_ENV === "production"
      }
    />
  );
}
