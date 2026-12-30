import { test, expect } from "@playwright/test";
import { plantFixture } from "./plant-projects";
import { openModel } from "./plant-navigation";

test("the owner roster and component keep manual and reviewed corrections after reopening", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(110000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const member = page.getByLabel("P001 · Shift model and team");
  const crew = page.getByLabel("Maintenance staff for Agitator");
  const last = page.getByLabel("Last service for Agitator");
  const equipment = async () => {
    await openModel(page, "Equipment editor");
    if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
    else await click("M1");
    await page.getByRole("tab", { name: "Equipment details" }).click();
  };
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /^Explore example/ }).click();
  await page
    .getByLabel("Plant name", { exact: true })
    .fill("Rotating teams" + suffix);
  await click("Create copy");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await equipment();
  await last.fill("2026-03-19");
  await openModel(page, "People");
  await click("Shift models");
  await click("Add shift model");
  await click("24/7 · 4 teams");
  await click("Save model");
  await click("Production");
  await member.selectOption({ label: "24/7 · Team A" });
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const targets: { id: string; current: string }[] = route
      .request()
      .postDataJSON().targets;
    const pattern = targets.find((t) => t.id.startsWith("rotation:"))!;
    expect(pattern.current).toContain("4 teams");
    expect(targets.find((t) => t.id === "operator:P001")?.current).toContain(
      "24/7 · Team A",
    );
    const machine = targets.find((t) => t.id === "equipment:M1")!;
    expect(machine.current).toContain("2026-03-19");
    await route.fulfill({
      json: {
        reply: "Review both changes.",
        questions: [],
        changes: [
          {
            id: "operator:P001",
            fields: [{ key: "shift", value: pattern.id + "/B" }],
            reason: "Team change",
            assumption: false,
          },
          {
            id: machine.id,
            fields: [
              { key: "component", value: "Agitator" },
              { key: "serviceStaff", value: "3" },
            ],
            reason: "Maintenance coverage",
            assumption: false,
          },
        ],
      },
    });
  });
  await click("Open assistant");
  await page.getByLabel("Include plant context").check();
  await page
    .getByLabel("Message assistant")
    .fill(
      "Move P001 to 24/7 team B and use three people to service the agitator on M1.",
    );
  await click("Send message");
  await click("Review changes");
  await expect(button("Accept all")).toBeEnabled();
  await expect(member.locator("option:checked")).toHaveText("24/7 · Team A");
  await click("Accept all");
  await click("Collapse assistant");
  await openModel(page, "People");
  await expect(member.locator("option:checked")).toHaveText("24/7 · Team B");
  await member.selectOption({ label: "24/7 · Team D" });
  await equipment();
  await expect(crew).toHaveValue("3");
  await expect(last).toHaveValue("2026-03-19");
  await page.getByLabel("Clean first for Agitator").check();
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const { site } = (await read(id)).document;
  expect(site.people.find((p) => p.id === "P001")?.rotation).toEqual({
    modelId: site.shiftModels![0].id,
    team: 3,
  });
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await openModel(page, "People");
  await expect(member.locator("option:checked")).toHaveText("24/7 · Team D");
  await equipment();
  await expect(crew).toHaveValue("3");
  await expect(last).toHaveValue("2026-03-19");
  await expect(page.getByLabel("Clean first for Agitator")).toBeChecked();
});
