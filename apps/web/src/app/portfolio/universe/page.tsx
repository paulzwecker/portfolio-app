import { UniverseWorkspace } from "@/components/features/company/universe-workspace";
export default async function UniverseRoute({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const calendar = (await searchParams).view === "calendar";
  return <UniverseWorkspace calendar={calendar} />;
}
