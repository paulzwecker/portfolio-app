import { PortfolioDecisions } from "@/components/features/portfolio/portfolio-decisions";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ company?: string | string[] }>;
}) {
  const [{ id }, { company }] = await Promise.all([params, searchParams]);
  const companyId = typeof company === "string" ? company : undefined;
  return (
    <PortfolioDecisions key={companyId ?? id} id={id} companyId={companyId} />
  );
}
