import { auth } from "@clerk/nextjs/server";
import { identity, workspaceRole } from "@/lib/identity";
import { visitorBackend } from "@/lib/server-access";
import { linkPreview } from "@/lib/app-metadata";
import { FactoryTwin } from "@/app/lean-or-leave/site-builder/builder";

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
  const config = identity();
  const owner =
    (await searchParams).view !== "published" &&
    config.mode === "clerk" &&
    !config.enrollmentOnly &&
    workspaceRole(config, await auth({ acceptsToken: "session_token" })) ===
      "owner";
  return (
    <FactoryTwin
      key={owner ? "owner" : "guest"}
      owner={owner}
      connected={
        (config.mode === "clerk" && !!visitorBackend()) ||
        process.env.VERCEL_ENV === "production"
      }
    />
  );
}
