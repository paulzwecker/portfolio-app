import { redirect } from "next/navigation";

export default function ResearchQueueCompatibilityRoute() {
  redirect("/portfolio/research?view=tasks");
}
