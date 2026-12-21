import { AccountEntry } from "@/components/app/account-entry";

export const metadata = {
  title: "Sign in · Personal Universe",
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  return <AccountEntry create={false} next={(await searchParams).next} />;
}
