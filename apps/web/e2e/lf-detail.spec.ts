import { expect, test } from "@playwright/test";

test("LF Detail opens from the hub, selects a service and prepares the request locally", async ({
  page,
  isMobile,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" ||
      new URL(request.url()).pathname.startsWith("/api/")
    )
      writes.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: "LF Detail", exact: true }).click();
  await expect(page).toHaveURL(/\/lf-detail$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Präzision",
  );
  await page.getByRole("link", { name: "Leistungen entdecken" }).click();
  const polish = page.getByRole("heading", { name: "Lackpolitur" });
  await expect(polish).toBeInViewport();
  await page.getByRole("button", { name: "Zur Anfrage hinzufügen" }).click();
  await page
    .getByRole("button", { name: isMobile ? "Menü" : "Leistungen" })
    .click();
  await page
    .getByRole("link", { name: "Innenraumpflege", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Zur Anfrage hinzufügen" }).click();
  await page.getByRole("link", { name: "Anfrage (2)" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Lackpolitur" }),
  ).toBeChecked();
  const interior = page.getByRole("checkbox", { name: "Innenraumpflege" });
  await expect(interior).toBeChecked();
  await interior.uncheck();
  await page.getByLabel("Fahrzeug", { exact: true }).fill("Coupé 1970");
  await page.getByText("Anfragetext ansehen").click();
  const draft = page.locator("#anfrage details p");
  await expect(draft).toContainText("Coupé 1970");
  await expect(draft).toContainText("Lackpolitur");
  await expect(draft).not.toContainText("Innenraumpflege");
  expect(writes).toEqual([]);
  await page.getByRole("link", { name: "Alle Apps" }).click();
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeVisible();
});

test("direct links keep both directions of the tour accessible with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lf-detail#trockeneis");
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Zurück zu Keramikversiegelung" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Keramikversiegelung" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Weiter zu Trockeneisreinigung" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
