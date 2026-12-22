import { linkPreview } from "@/lib/app-metadata";
import { Builder } from "../site-builder/builder";

export const metadata = {
  ...linkPreview(
    "lean-or-leave",
    "Beispielwerk · Lean or Leave",
    "Erkunde zehn Hallen, ändere die Produktionsplanung und simuliere eine Woche im Prepreg-Werk. Ohne Anmeldung.",
    "/lean-or-leave/beispiel",
  ),
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function ExamplePage() {
  return <Builder visitor />;
}
