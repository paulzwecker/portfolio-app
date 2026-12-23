import { appIcons } from "@/lib/app-metadata";
import type { Metadata } from "next";
import "./factory.css";
export const metadata: Metadata = {
  title: "Factory Twin · Lean Lab",
  icons: appIcons("lean-or-leave"),
  description: "Explore plant operations in Lean Lab.",
};
export default function GameLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div lang="en">{children}</div>;
}
