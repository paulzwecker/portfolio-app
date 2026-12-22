import type { Page } from "@playwright/test";
import { exampleSite } from "../src/app/lean-or-leave/site-builder/example";
import { withExampleSources } from "../src/app/lean-or-leave/site-builder/intake-provenance";

// These scenarios exercise existing local projects with the original plant,
// including its exact positions, qualifications and batch timelines.
export async function legacyDraft({ page }: { page: Page }) {
  await page.addInitScript(
    (project) => {
      const key = "lean-or-leave.builder.v1";
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, project);
    },
    JSON.stringify(withExampleSources(exampleSite())),
  );
}
