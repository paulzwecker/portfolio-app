import { expect, test, type Page } from "@playwright/test";

const plant = "/lean-lab/factory-twin/plant";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const overview = (page: Page) =>
  page.getByRole("region", { name: "Plant overview" });

async function checkLayout(page: Page) {
  await expect(overview(page)).toBeVisible();
  await expect
    .poll(() =>
      overview(page).evaluate((panel) => {
        const viewport = panel.querySelector(".po-viewport")!;
        const canvas = panel.querySelector(".po-canvas")!;
        const details = panel.querySelector(".po-detail")!;
        const bottom = (el: Element) => el.getBoundingClientRect().bottom;
        const fills = (el: Element) => Math.abs(bottom(el) - bottom(panel)) < 2;
        const scrollable = (el: Element) =>
          getComputedStyle(el).overflowY === "auto";
        if (!fills(viewport) || viewport.scrollWidth > viewport.clientWidth + 1)
          return false;
        return panel.clientWidth > 1030
          ? fills(canvas) &&
              fills(details) &&
              scrollable(canvas) &&
              scrollable(details) &&
              viewport.scrollHeight <= viewport.clientHeight + 1
          : scrollable(viewport) &&
              viewport.scrollHeight > viewport.clientHeight &&
              !scrollable(canvas) &&
              !scrollable(details);
      }),
    )
    .toBe(true);
}

test("theme follows the system until toggled and persists across plant views and reloads", async ({
  page,
}) => {
  const toggle = button(page, "Toggle light and dark mode");
  const theme = async (value: string) => {
    await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    await expect(toggle).toBeInViewport({ ratio: 1 });
    await expect(toggle).toHaveCSS("color-scheme", value);
    await expect(toggle.locator("svg:visible")).toHaveCount(1);
  };
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(plant + "?view=plant-preview");
  await theme("dark");
  await toggle.press("Enter");
  await theme("light");
  await button(page, "Copy example plant").click();
  await button(page, "Create copy").click();
  await theme("light");
  await toggle.click();
  await theme("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await theme("dark");
  await page.goto(plant + "#processes");
  await checkLayout(page);
  await theme("dark");
  await toggle.click();
  await theme("light");
  await button(page, "Product flow").click();
  await theme("light");
  await button(page, "Plan").click();
  await theme("light");
  await button(page, "Simulate").click();
  await theme("light");
  await page.setViewportSize({ width: 320, height: 640 });
  await toggle.click();
  await theme("dark");
});

test("plant overview fills the space above both assistant drawer sizes", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 966 });
  await page.goto(plant + "?view=plant-preview");
  await button(page, "Copy example plant").click();
  await button(page, "Create copy").click();
  if (isMobile) await button(page, "Model").click();
  await button(page, "Processes").click();
  await page.getByLabel("Filter by product").selectOption("h1-a-c");
  if (await button(page, "Collapse assistant").isVisible())
    await button(page, "Collapse assistant").click();
  await checkLayout(page);
  await button(page, "Inspect Production planning").click();
  const details = page.getByRole("complementary", { name: "Process details" });
  await expect(details).toBeInViewport();
  await button(page, "Open assistant").click();
  await expect(button(page, "Collapse assistant")).toBeVisible();
  await checkLayout(page);
  await button(page, "Collapse assistant").click();
  await checkLayout(page);
});

test("the Factory Twin button shares the app appearance preference", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/design-system");
  const picker = page.getByLabel("Appearance", { exact: true });
  const html = page.locator("html");
  // The server-rendered picker is visible before theme sync attaches.
  await expect(html).toHaveAttribute("data-theme", "light");
  await picker.selectOption("dark");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.goto(plant + "?view=plant-preview");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await button(page, "Toggle light and dark mode").click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.goto("/design-system");
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(picker).toHaveValue("light");
  await picker.selectOption("system");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.goto(plant + "?view=plant-preview");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
