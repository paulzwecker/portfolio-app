import { permanentRedirect } from "next/navigation";

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ portfolio?: string | string[] }>;
}) {
  const { portfolio } = await searchParams;
  const query = new URLSearchParams();
  for (const id of typeof portfolio === "string"
    ? [portfolio]
    : (portfolio ?? []))
    query.append("portfolio", id);
  permanentRedirect(
    `/portfolio/overview${query.size ? `?${query}` : ""}#portfolio-transactions`,
  );
}
