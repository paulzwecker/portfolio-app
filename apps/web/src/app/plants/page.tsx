import { plantPreview } from "@/lib/app-metadata";
import { OwnerArea } from "@/components/app/owner-area";
import { Blattwerk } from "@/components/features/plants/blattwerk";
import "./plants.css";

export const metadata = {
  ...plantPreview,
  title: "Blattwerk · Personal Universe",
};

export default function PlantsPage() {
  return (
    <OwnerArea>
      <Blattwerk />
    </OwnerArea>
  );
}
