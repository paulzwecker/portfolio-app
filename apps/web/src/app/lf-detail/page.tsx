import { shareTags } from "@/lib/app-metadata";
import type { Metadata } from "next";
import { DetailingStudio } from "./studio";

export const metadata: Metadata = {
  title: "LF Detail – Fahrzeugaufbereitung in Karlsruhe-Oststadt",
  description:
    "Lackpolitur, Keramikversiegelung, Trockeneisreinigung im Motorraum und Innenraumpflege für Premiumfahrzeuge, Sportwagen und Oldtimer in Karlsruhe.",
  robots: { index: false, follow: false },
  ...shareTags(
    "lf-detail",
    "LF Detail · Fahrzeugaufbereitung in Karlsruhe",
    "Begleite einen Porsche 911 durch die Werkstatt. Entdecke Lackpolitur, Keramikversiegelung, Trockeneisreinigung und Innenraumpflege.",
  ),
};

export default function DetailPage() {
  return <DetailingStudio />;
}
