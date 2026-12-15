import { redirect } from "next/navigation";

/** Keep the legacy entry point pointed at the consolidated proposal review. */
export default function ModelSyncCompatibilityRoute() {
  redirect("/portfolio/research?view=reviews");
}
