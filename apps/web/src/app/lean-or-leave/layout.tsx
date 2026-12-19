import type { Metadata } from "next";
import "./factory.css";
export const metadata: Metadata = {
  title: "Lean or Leave · Werk 07",
  description:
    "Zwei Linien, fünf Schichten. Liefere die Slit Tapes, bevor der Chef aus Werk 07 eine Padelhalle macht.",
};
export default function GameLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div lang="de" className="ll-game">
      {children}
    </div>
  );
}
