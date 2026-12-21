import { AccountEntry } from "@/components/app/account-entry";

export const metadata = {
  title: "Create an account · Personal Universe",
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  return <AccountEntry create={true} next={(await searchParams).next} />;
}
