import { malatelierPreview } from "@/lib/app-metadata";
import { OwnerArea } from "@/components/app/owner-area";
import { Malatelier } from "@/components/features/malatelier/malatelier";
import "./malatelier.css";

export const metadata = {
  ...malatelierPreview,
  title: "Malatelier · Personal Universe",
  description: "Zeichenhilfe für eigene Motive und Acrylmalerei.",
  robots: { index: false, follow: false },
};

export default function MalatelierPage() {
  return (
    <OwnerArea>
      <Malatelier />
    </OwnerArea>
  );
}
