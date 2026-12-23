import type { Metadata } from "next";
import { Builder } from "./builder";

export const metadata: Metadata = {
  title: "Project archive · Factory Twin",
  description: "Open previous private projects and local drafts.",
};
export default function BuilderPage() {
  return <Builder />;
}
