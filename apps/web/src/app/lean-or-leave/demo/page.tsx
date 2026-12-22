import { linkPreview } from "@/lib/app-metadata";
import { PublishedDemo } from "./published-demo";
export const metadata = {
  ...linkPreview(
    "lean-or-leave",
    "Werksstudie · Lean or Leave",
    "Erkunde eine geteilte Werksstudie und sieh dir an, wie Material und Aufträge durch die Fertigung laufen.",
    "/lean-or-leave/demo",
  ),
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function DemoPage() {
  return <PublishedDemo />;
}
