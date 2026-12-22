import { expect, test } from "@playwright/test";

test("edit individual times and trigger settings without changing other crews or systems", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/beispiel");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Anlageneditor").click();
  async function pick(id: string) {
    if (isMobile) await page.getByLabel("Anlage wählen").selectOption(id);
    else await button(id).click();
  }
  await pick("M1");
  const crew = page.getByLabel("Personen beim Wechsel");
  const activity = page.getByLabel("Wechselart", { exact: true });
  const field = (event: string) =>
    page.getByLabel(event + " · H1 nach H2 in Minuten");
  await expect(field("Rüsten")).toHaveValue("25");
  await activity.selectOption("cleaning");
  await expect(field("Reinigen")).toHaveValue("70");
  await field("Reinigen").fill("72,5");
  await field("Reinigen").press("Enter");
  await expect(page.getByLabel("Reinigen · H2 nach H1 in Minuten")).toHaveValue(
    "75",
  );
  await activity.selectOption("deep");
  await expect(field("Großreinigung")).toHaveValue("72,5");
  await crew.selectOption("3");
  await expect(field("Großreinigung")).toHaveValue("53");
  await crew.selectOption("4");
  await expect(field("Großreinigung")).toHaveValue("");
  await button("Fehlende Zeiten von 2 Personen übernehmen").click();
  await expect(field("Großreinigung")).toHaveValue("72,5");
  await button("Rückgängig").click();
  await expect(field("Großreinigung")).toHaveValue("");
  await pick("M3");
  await expect(page.getByLabel("Rüsten · H4 nach H1 in Minuten")).toBeVisible();
  await pick("F1");
  await activity.selectOption("paper");
  const mode = page.getByLabel("Zeit in der Werkswoche");
  await mode.selectOption("parallel");
  await expect(field("Papierwechsel")).toHaveValue("12");
  await pick("T1");
  await activity.selectOption("fibre");
  await expect(
    page.getByLabel("Faserwechsel · Kohlefaser nach Glasfaser in Minuten"),
  ).toHaveValue("25");
  await pick("F1");
  await activity.selectOption("paper");
  await expect(mode).toHaveValue("parallel");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
