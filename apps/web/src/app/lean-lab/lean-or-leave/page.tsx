import { linkPreview } from "@/lib/app-metadata";
import { OwnerArea } from "@/components/app/owner-area";
import "../../lean-or-leave/factory.css";
import { Game } from "../../lean-or-leave/spiel/game";

export const metadata = {
  ...linkPreview(
    "lean-or-leave",
    "Lean or Leave · Lean Lab",
    "Deliver three orders in 21 shifts to keep Plant 07 open.",
  ),
  robots: { index: false, follow: false },
};
export default function LeanOrLeave() {
  return (
    <OwnerArea>
      <div className="ll-game" lang="en">
        <Game />
      </div>
    </OwnerArea>
  );
}
