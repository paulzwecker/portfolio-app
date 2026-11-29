import { PortfolioDecisions } from "@/components/features/portfolio/portfolio-decisions";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PortfolioDecisions id={id} />;
}
