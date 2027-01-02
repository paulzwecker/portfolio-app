import { expect, test } from "@playwright/test";
import { baselineV7Study } from "../src/app/lean-or-leave/site-builder/baseline-v7";
import { serializeStudy } from "../src/app/lean-or-leave/site-builder/week-study";
import { openModel } from "./plant-navigation";

test("a creeler delay gives the same loading and delivery history manually and after review", async ({
  page,
}) => {
  test.setTimeout(110000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const study = baselineV7Study();
  study.plan.orders = study.plan.orders.slice(0, 1);
  study.site.support!.enabled = true;
  Object.assign(study.site.support!.creel, {
    enabled: true,
    delay: 0,
    delayedStation: 0,
    lead: 0,
  });
  async function run(chat: boolean) {
    await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
    await page.getByRole("button", { name: /^Import plant/ }).click();
    await page.getByLabel("Plant file (.json)").setInputFiles({
      name: "creel.json",
      mimeType: "application/json",
      buffer: Buffer.from(serializeStudy(study)),
    });
    await button("Import as new plant").click();
    await openModel(page, "Processes");
    await button("Open plant workflow · Creeling").click();
    const panel = page.getByRole("region", { name: "Plant workflow" });
    const delay = panel.getByLabel("Delay per creel", { exact: true });
    const station = panel.getByLabel("Delayed station (0 for all)", {
      exact: true,
    });
    if (chat) {
      if (await button("Open assistant").isVisible())
        await button("Open assistant").click();
      if (await button("Conversation").isVisible())
        await button("Conversation").click();
      await page
        .getByLabel("Message assistant")
        .fill("Setze die Verzögerung an Creeler 1 auf 90 Minuten");
      await button("Send message").click();
      await button("Review changes").click();
      await expect(button("Accept all")).toBeEnabled();
      await expect(delay).toHaveValue("0");
      await expect(station).toHaveValue("0");
      await button("Accept all").click();
      await button("Collapse assistant").click();
    } else {
      await station.fill("1");
      await station.press("Enter");
      await delay.fill("90");
      await delay.press("Enter");
    }
    await expect(delay).toHaveValue("90");
    await expect(station).toHaveValue("1");
    await button("Simulate week").click();
    await button("Replay").click();
    await page.locator(".sbu-results > summary").click();
    const history = page.getByRole("region", { name: "External creeling" });
    await expect(history).toContainText("Station 1");
    await expect(history).toContainText("90 min delay");
    await expect(history).not.toContainText(/NaN|Infinity|Pending/);
    expect(
      await history.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    return history.innerText();
  }
  const manual = await run(false);
  expect(await run(true)).toEqual(manual);
});
