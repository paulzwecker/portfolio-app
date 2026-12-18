import type { Viewport } from "next";
import type { ReactNode } from "react";

// Keep the active block above the on-screen keyboard on supported phones.
export const viewport: Viewport = { interactiveWidget: "resizes-content" };

export default function OverviewLayout({ children }: { children: ReactNode }) {
  return children;
}
