import { shareTags } from "@/lib/app-metadata";
import type { Metadata } from "next";
import { DetailingStudio } from "./studio";

export const metadata: Metadata = {
  title: "LF Detail – Fahrzeugaufbereitung in Karlsruhe",
  description:
    "Fahrzeugaufbereitung in Karlsruhe für Pflege, Werterhalt, Verkauf und Leasingrückgabe. Mit besonderer Leidenschaft für Sportwagen und Klassiker.",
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
