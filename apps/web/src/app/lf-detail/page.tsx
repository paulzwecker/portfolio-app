import type { Metadata } from "next";
import { DetailingStudio } from "./studio";

export const metadata: Metadata = {
  title: "LF Detail – Fahrzeugaufbereitung in Karlsruhe-Oststadt",
  description:
    "Lackpolitur, Keramikversiegelung, Trockeneisreinigung im Motorraum und Innenraumpflege für Premiumfahrzeuge, Sportwagen und Oldtimer in Karlsruhe.",
  robots: { index: false, follow: false },
};

export default function DetailPage() {
  return <DetailingStudio />;
}
