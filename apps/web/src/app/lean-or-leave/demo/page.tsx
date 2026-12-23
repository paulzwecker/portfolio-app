import { linkPreview } from "@/lib/app-metadata";
import { PublishedDemo } from "./published-demo";
export const metadata = {
  ...linkPreview(
    "lean-or-leave",
    "Plant study · Factory Twin",
    "Follow materials and orders through a shared factory simulation.",
    "/lean-or-leave/demo",
  ),
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function DemoPage() {
  return <PublishedDemo />;
}
