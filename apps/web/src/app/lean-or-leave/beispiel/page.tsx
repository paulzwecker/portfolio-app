import { linkPreview } from "@/lib/app-metadata";
import { Builder } from "../site-builder/builder";

export const metadata = {
  ...linkPreview(
    "lean-or-leave",
    "Das Werk · Lean or Leave",
    "Erkunde Das Werk, verfolge eine Charge und prüfe Engpässe im Beispielbetrieb. Ohne Anmeldung.",
    "/lean-or-leave/beispiel",
  ),
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function ExamplePage() {
  return <Builder visitor />;
}
