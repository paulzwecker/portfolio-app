import type { Metadata } from "next";
import "./factory.css";
export const metadata: Metadata = {
  title: "Lean or Leaf · Werk 01",
  description:
    "Fünf Schichten, eine Fabrik und ein sehr optimistischer Vertrieb. Ein Produktionsspiel für zwischendurch.",
};
export default function GameLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div lang="de" className="leafgame">
      {children}
    </div>
  );
}
