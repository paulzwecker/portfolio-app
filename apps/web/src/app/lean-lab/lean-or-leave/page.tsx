import { OwnerArea } from "@/components/app/owner-area";
import "../../lean-or-leave/factory.css";
import { Game } from "../../lean-or-leave/spiel/game";

export default function LeanOrLeave() {
  return (
    <OwnerArea>
      <div className="ll-game" lang="en">
        <Game />
      </div>
    </OwnerArea>
  );
}
