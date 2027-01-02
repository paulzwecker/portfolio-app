import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { werkSite } from "../src/app/lean-or-leave/site-builder/werk-v7";
import { openModel } from "./plant-navigation";
import { projectStore } from "./plant-projects";

for (const station of ["F1", "T1"]) {
  test(
    station +
      " keeps the same startup and tail losses after manual or assisted edits",
    async ({ page, isMobile }) => {
      test.setTimeout(100000);
      const projects = await projectStore(page);
      const site = werkSite();
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const field = (name: string) => page.getByLabel(name, { exact: true });
      const panel = page.getByRole("region", { name: "Production scrap" });
      const requests: string[] = [];
      await page.route("**/api/lean-or-leave/assistant/**", async (route) => {
        requests.push(route.request().url());
        await route.abort();
      });
      async function exercise(assisted: boolean) {
        const id = randomUUID();
        projects.set(id, {
          id,
          work_id: id,
          parent_id: null,
          kind: "work",
          shared: false,
          name: "Web losses",
          revision: 1,
          updated_at: new Date().toISOString(),
          document: { site },
        });
        const url = "/lean-lab/factory-twin/plants?project=" + id;
        async function open() {
          await page.goto(url);
          await openModel(page, "Equipment editor");
          if (isMobile) await field("Select equipment").selectOption(station);
          else await button(station).click();
          await page.getByRole("tab", { name: "Recipes & BOM" }).click();
          await expect(panel).toBeVisible();
        }
        await open();
        const name =
          station === "T1"
            ? await field("Recipe for").locator("option:checked").innerText()
            : await field("Recipe name").inputValue();
        const stored = () =>
          projects.get(id)!.document.site.assets.find((a) => a.id === station)!
            .recipes![0];
        const before = stored();
        await expect(field("Startup scrap")).toHaveValue("0");
        if (assisted) {
          if (await button("Open assistant").isVisible())
            await button("Open assistant").click();
          if (await button("Conversation").isVisible())
            await button("Conversation").click();
          await field("Include plant context").check();
          await field("Message assistant").fill(
            "Setze für Rezept „" +
              name +
              "“ auf " +
              station +
              " den Anfahrausschuss auf 20 m und den Endausschuss auf 15 m.",
          );
          await button("Send message").click();
          const tail = field("Proposed changeover scrap (m)");
          await expect(tail).toHaveValue("15");
          await tail.fill("10");
          await expect(button("Accept")).toBeEnabled();
          expect(stored()).toEqual(before);
          await button("Accept").click();
          await button("Collapse assistant").click();
        } else {
          for (const [label, value] of [
            ["Startup scrap", "20"],
            ["Changeover scrap", "10"],
          ]) {
            await field(label).fill(value);
            await field(label).press("Enter");
          }
        }
        await expect(panel).toContainText("1,030 m gross · 1,000 m usable");
        await page
          .getByRole("link", { name: "My plants", exact: true })
          .click();
        await page.waitForURL("/lean-lab/factory-twin/plants");
        expect(stored()).toMatchObject({
          startupScrapM: 20,
          changeoverScrapM: 10,
          inputs: before.inputs,
          web: before.web,
        });
        await open();
        await expect(field("Startup scrap")).toHaveValue("20");
        await expect(field("Changeover scrap")).toHaveValue("10");
        await expect(panel).toContainText("1,030 m gross · 1,000 m usable");
        expect(
          await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
        ).toBe(true);
        await expect(page.locator(".sbb-rate b")).toHaveText(
          station === "F1"
            ? ["41.2 kg", "1,030 m", "1 pcs", "1 pcs"]
            : ["530 m", "530 m", "84.8 kg", "1 pcs", "1 pcs"],
        );
        return projects.get(id)!.document.site;
      }
      const manual = await exercise(false);
      expect(await exercise(true)).toEqual(manual);
      expect(requests).toEqual([]);
    },
  );
}
