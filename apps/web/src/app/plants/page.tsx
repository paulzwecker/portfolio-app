import { Blattwerk } from "@/components/features/plants/blattwerk";
import "./plants.css";

export const metadata = {
  title: "Blattwerk · Personal Universe",
  robots: { index: false, follow: false },
};

export default function PlantsPage() {
  return <Blattwerk />;
}
