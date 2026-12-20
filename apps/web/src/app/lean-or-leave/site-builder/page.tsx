import type { Metadata } from "next";
import { Builder } from "./builder";

export const metadata: Metadata = {
  title: "Site Builder · Lean or Leave",
  description:
    "Werkskarte, Produktabläufe und Schichtbesetzung für dein Prepreg-Werk planen.",
};
export default function BuilderPage() {
  return <Builder />;
}
