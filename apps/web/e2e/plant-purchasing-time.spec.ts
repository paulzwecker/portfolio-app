import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";
import { projectStore } from "./plant-projects";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { dynamicMaterialsStudy } from "../src/app/lean-or-leave/site-builder/week-dynamic.fixture";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";

// C01 requires 125 kg at minute 5000. The receipt is due one day earlier,
// so a 16 h supplier lead time makes minute 2600 binding in both runs.
for (const early of [true, false]) {
  test(`releasing resin one minute ${early ? "before" : "after"} supplier commitment agrees for manual and assisted edits`, async ({
    page,
  }) => {
    test.setTimeout(150000);
    const projects = await projectStore(page);
    const source = dynamicMaterialsStudy();
    source.options.dynamicMaterials = true;
    source.plan.orders = source.plan.orders.slice(0, 3);
    const release = early ? 2599 : 2601;
    source.plan.orders[1].release = release;
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const click = (name: string) => button(name).click();
    const modal = page.getByRole("dialog", { name: "Edit material" });
    const supplier = modal.getByLabel("Supplier lead time (h)");
    const review = modal.getByLabel("Purchase review window (h)");

    async function openMaterial() {
      await page
        .getByRole("searchbox", { name: "Search materials" })
        .fill("Base resin");
      await click("Base resin · Edit");
      await modal
        .locator("summary")
        .filter({ hasText: "Handling & delivery" })
        .click();
      await expect(modal.getByLabel("Delivery lead time (days)")).toHaveValue(
        "1",
      );
    }

    async function exercise(assisted: boolean) {
      const id = randomUUID();
      const { site, plan, options } = structuredClone(source);
      projects.set(id, {
        id,
        work_id: id,
        parent_id: null,
        kind: "work",
        name: "Supply commitments",
        revision: 1,
        shared: false,
        updated_at: new Date().toISOString(),
        document: { site, study: { plan, options } },
      });
      const url = "/lean-lab/factory-twin/plants?project=" + id;
      await page.goto(url);
      await openModel(page, "Materials");
      if (assisted) {
        if (await button("Open assistant").isVisible())
          await click("Open assistant");
        if (await button("Conversation").isVisible())
          await click("Conversation");
        await page.getByLabel("Include plant context").check();
        await page
          .getByLabel("Message assistant")
          .fill(
            "Setze für Base resin die Lieferantenbindung auf 16 Stunden und das Prüffenster auf 4 Stunden",
          );
        await click("Send message");
        await expect(button("Accept")).toBeEnabled();
        const draft = page.getByRole("region", { name: "Proposed materials" });
        await expect(
          draft.getByLabel("Proposed supplier lead time"),
        ).toHaveValue("16");
        await expect(
          draft.getByLabel("Proposed purchase review window"),
        ).toHaveValue("4");
        expect(
          projects
            .get(id)!
            .document.site.materials!.find((m) => m.id === "base")!
            .supplierLeadHours,
        ).toBeUndefined();
        await click("Accept");
        await click("Collapse assistant");
      } else {
        await openMaterial();
        await supplier.fill("16");
        await review.fill("4");
        await modal.getByRole("button", { name: "Save", exact: true }).click();
        await expect(modal).toHaveCount(0);
      }

      await page.getByRole("link", { name: "My plants", exact: true }).click();
      await page.waitForURL("/lean-lab/factory-twin/plants");
      const saved = normalizeDocument(projects.get(id)!.document);
      const study = saved.study!;
      expect(saved.site.materials!.find((m) => m.id === "base")).toMatchObject({
        deliveryLeadDays: 1,
        supplierLeadHours: 16,
        purchaseReviewHours: 4,
        quantity: 125,
      });
      const result = simulateWeek(saved.site, study.plan, study.options);
      expect(result.issues).toEqual([]);
      expect(result.lots.map((lot) => lot.area)).toEqual([900, 600, 600]);
      expect(result.lots[1].mixCheck?.skipped).toBe(true);
      const changes = result.materialPlan!.changes.filter(
        (c) => c.materialId === "base",
      );
      expect(changes[0]).toMatchObject({
        kind: "release",
        at: release,
        amount: 125,
      });
      expect(changes.map((c) => c.kind)).toEqual(
        early ? ["release", "transfer", "reduce"] : ["release"],
      );

      await page.goto(url);
      await openModel(page, "Materials");
      await openMaterial();
      await expect(supplier).toHaveValue("16");
      await expect(review).toHaveValue("4");
      await modal.getByRole("button", { name: "Close", exact: true }).click();
      await click("Plan");
      await click("Orders");
      await page
        .locator("summary")
        .filter({ hasText: "Delivery plan" })
        .click();
      await click("Inventory lots");
      await page
        .getByLabel("Filter planned deliveries by material")
        .selectOption("base");
      const timeline = page.getByRole("region", { name: "Purchase timeline" });
      const c01 = timeline
        .locator("li")
        .filter({ hasText: "IN-base-C01-1-mix" });
      await expect(c01).toContainText("Tue 21:20");
      await expect(c01).toContainText("Wed 01:20");
      await expect(c01).toContainText("Wed 17:20");
      await click("Simulation results");
      const milestones = c01.locator("dl > div");
      await expect(milestones.filter({ hasText: "Requested" })).toContainText(
        "Tue 21:20",
      );
      await expect(milestones.filter({ hasText: "Approved" })).toContainText(
        "Tue 21:20",
      );
      const lots = page
        .getByRole("region", { name: "Inventory lots" })
        .getByRole("article");
      await expect(lots).toHaveCount(early ? 2 : 3);
      if (early) {
        await expect(milestones.filter({ hasText: "Cancelled" })).toContainText(
          "Wed 01:19",
        );
        await expect(c01).not.toContainText("Committed");
        await expect(
          lots.filter({ hasText: "IN-base-B01-1-mix" }),
        ).toContainText("C01-1-mix");
      } else {
        await expect(milestones.filter({ hasText: "Committed" })).toContainText(
          "Wed 01:20",
        );
        await expect(milestones.filter({ hasText: "Arrived" })).toContainText(
          "Wed 17:20",
        );
        await expect(
          timeline.locator("li").filter({ hasText: "IN-base-B01-1-mix" }),
        ).toContainText("125 kg surplus");
      }
      expect(
        await timeline.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
      ).toBe(true);
      return { study, result };
    }
    const manual = await exercise(false);
    expect(await exercise(true)).toEqual(manual);
  });
}
