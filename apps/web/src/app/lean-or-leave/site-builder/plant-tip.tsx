import { useEffect, useState, type ReactNode } from "react";
import { Lightbulb, X } from "lucide-react";
import { isMachine, names, type Asset } from "./model";
import "./plant-tip.css";

function placementStep(asset: Asset) {
  if (isMachine(asset)) return "machine";
  switch (asset.kind) {
    case "buffer":
    case "rack":
    case "hall":
    case "wall":
    case "lab":
    case "road":
    case "inbound":
    case "outbound":
    case "kanban":
      return asset.kind;
    default:
      return "storage";
  }
}

const tips = {
  buffer:
    "Choose Usage to turn this floor space into a delivery or pickup point.",
  rack: "Open Usage & conditions to select a level or slot and assign its purpose.",
  machine:
    "Use Edit in Equipment to set capacity and approve outputs for your process.",
  hall: "Check the building dimensions, then add a room or place machines inside. Moving the building moves its contents.",
  wall: "Adjust the length and depth under Floor plan. Use Rotate 90° to change the wall’s direction.",
  road: "Set the road’s width and depth under Floor plan. Use Rotate 90° to change its direction.",
  lab: "Set the lab’s footprint here, then link it to sample checks in Processes.",
  storage:
    "Set the room conditions and add racks. Each rack inherits its room’s settings until you change them.",
  inbound:
    "Select the machine that receives deliveries and the materials it uses. Add missing inputs in Materials.",
  outbound:
    "Choose the machine and the material collected here. Add a missing output in Materials first.",
  kanban:
    "Choose a machine and its material, then set the stock level that triggers replenishment.",
};

// Only remember which instructions have appeared, never plant data or names.
// A disconnected demo must not consume the hints for the private editor.
const seen = new Set<string>();
export function PlantTip({
  step,
  title,
  children,
}: {
  step: keyof typeof tips | "start" | "review";
  title: string;
  children: ReactNode;
}) {
  const preview =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search)
      .get("view")
      ?.endsWith("-preview");
  const key = "factory-twin.tip." + (preview ? "preview." : "") + step;
  const [visible, show] = useState(() => {
    if (seen.has(key)) return false;
    try {
      return preview || !localStorage.getItem(key);
    } catch {
      return true;
    }
  });
  useEffect(() => {
    if (!visible) return;
    seen.add(key);
    try {
      if (!preview) localStorage.setItem(key, "1");
    } catch {
      // The in-memory marker still works when storage is disabled.
    }
  }, [key, preview, visible]);
  if (!visible) return null;
  return (
    <div className="sb-tip" data-step={step}>
      <Lightbulb size={17} aria-hidden />
      <div role="status">
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
      <button
        type="button"
        aria-label="Dismiss tip"
        onClick={() => show(false)}
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

export function PlacementTip({ asset }: { asset: Asset }) {
  const step = placementStep(asset);
  return (
    <PlantTip step={step} title={names[asset.kind] + " added · " + asset.name}>
      {tips[step]}
    </PlantTip>
  );
}
