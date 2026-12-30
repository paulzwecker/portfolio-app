import { expect, test, type Page } from "@playwright/test";
import type { components } from "@portfolio/contracts";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const click = (page: Page, name: string) => button(page, name).click();
const send = async (page: Page, message: string) => {
  await page.getByLabel("Message assistant").fill(message);
  await click(page, "Send message");
};
const bar = (page: Page) =>
  page.getByRole("group", { name: "Review suggestions" });

test("vehicle status and a trained driver follow one review, correction and undo", async ({
  page,
}) => {
  test.setTimeout(80000);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/assistant/")) calls.push(r.url());
  });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await click(page, "Copy example plant");
  await click(page, "Create copy");
  await openModel(page, "People");
  await click(page, "Transport vehicles");
  const status = page.getByLabel("Status · Forklift 01", { exact: true });
  await expect(status).toHaveValue("maintenance");

  await page
    .getByRole("region", { name: "Suggested conversations" })
    .getByRole("button", { name: /Return to service.*Forklift 01/ })
    .click();
  await click(page, "Send message");
  await expect(page.getByLabel("Proposed status")).toHaveValue("available");
  await expect(status).toHaveValue("maintenance");
  // A newer manual decision wins even when the edited record still exists.
  await status.selectOption("unavailable");
  await expect(button(page, "Accept")).toBeDisabled();
  await expect(bar(page)).toContainText("Conflict");
  await click(page, "Decline");
  await expect(status).toHaveValue("unavailable");

  await send(page, "Return Forklift 01 to service and assign W001 to it.");
  await click(page, "Next change");
  await click(page, "W001 · Forklift 01 · Qualified");
  await expect(bar(page)).toContainText("Conflict");
  await click(page, "Changes");
  await expect(button(page, "Accept all")).toBeDisabled();
  await click(page, "Decline all");
  await expect(button(page, "W001 · Forklift 01 · Assigned")).toBeVisible();
  await click(page, "Undo");
  await expect(button(page, "W001 · Tugger 01 · Assigned")).toBeVisible();
  await click(page, "Conversation");

  await send(page, "Setze Forklift 01 auf verfügbar und teile W001 dafür ein.");
  await expect(bar(page)).toContainText("1 of 2");
  const vehicle = page.getByRole("region", {
    name: "Proposed transport vehicles",
  });
  await vehicle.getByLabel("Proposed slots").fill("2");
  await click(page, "Discuss");
  await send(page, "8 km/h");
  await expect(vehicle.getByLabel("Proposed speed")).toHaveValue("8");
  await expect(vehicle.getByLabel("Proposed slots")).toHaveValue("2");
  await expect(status).toHaveValue("unavailable");
  await click(page, "Next change");
  const team = page.getByRole("region", { name: "Proposed warehouse team" });
  await expect(team.getByLabel("Proposed assignment")).toHaveValue(
    "vehicle:lift",
  );
  await expect(
    team.getByRole("checkbox", {
      name: "Qualified for Tugger 01",
      exact: true,
    }),
  ).toBeChecked();
  const previous = button(page, "W001 · Tugger 01 · Assigned");
  await expect(previous).toBeVisible();

  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar(page)).toHaveCount(0);
  await expect(button(page, "W001 · Forklift 01 · Assigned")).toBeVisible();
  await expect(button(page, "W001 · Tugger 01 · Qualified")).toBeVisible();
  await click(page, "Transport vehicles");
  await expect(status).toHaveValue("available");
  await click(page, "Undo assistant edit");
  await expect(status).toHaveValue("unavailable");
  await click(page, "Warehouse");
  await expect(previous).toBeVisible();
  expect(calls).toEqual([]);
});

test("owner chat links a new lab device to a coded technician across draft corrections", async ({
  page,
}) => {
  test.setTimeout(80000);
  const requests: components["schemas"]["TwinChatRequest"][] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        reply: "Review the lab register and training.",
        questions: [],
        changes:
          requests.length === 1
            ? [
                {
                  id: "create:device:1",
                  assumption: false,
                  reason: "Register the second test station.",
                  fields: [
                    { key: "name", value: "Pilot bench" },
                    { key: "status", value: "available" },
                  ],
                },
                {
                  id: "create:labstaff:1",
                  assumption: false,
                  reason: "Qualified early shift technician.",
                  fields: [
                    { key: "shift", value: "early" },
                    { key: "skills", value: "create:device:1" },
                    { key: "assignment", value: "create:device:1" },
                  ],
                },
              ]
            : [],
      },
    });
  });
  await page.goto("/lean-or-leave/site-builder#processes");
  await openModel(page, "People");
  await click(page, "Lab equipment");
  await click(page, "Open assistant");
  const include = page.getByLabel("Include plant context");
  await expect(include).not.toBeChecked();
  await include.check();
  await send(
    page,
    "Add Pilot bench and create a trained early shift technician for it.",
  );
  const device = page.getByRole("region", { name: "Proposed lab devices" });
  await device.getByLabel("Proposed device name").fill("Pilot bench A");
  expect(requests[0].context).toContain("Lab equipment");
  expect(requests[0].targets.map((t) => t.id)).toEqual(
    expect.arrayContaining(["create:device:1", "create:labstaff:1"]),
  );
  await click(page, "Next change");
  const team = page.getByRole("region", { name: "Proposed lab team" });
  await expect(
    team.getByRole("checkbox", {
      name: "Qualified for Pilot bench A",
      exact: true,
    }),
  ).toBeChecked();
  await expect(team.getByLabel("Proposed assignment")).toHaveValue(
    "create:device:1",
  );
  await expect(button(page, "Accept")).toBeDisabled();
  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^L\d+ · Pilot bench A · Assigned$/ }),
  ).toBeVisible();
  await click(page, "Lab equipment");
  await expect(page.getByLabel("Status · Pilot bench A")).toHaveValue(
    "available",
  );
  await click(page, "Conversation");
  await send(page, "Check the resulting coverage.");
  await expect.poll(() => requests.length).toBe(2);
  const current = requests[1].targets;
  const station = current.find((t) => t.label === "Device · Pilot bench A");
  expect(station?.id).toMatch(/^device:/);
  expect(
    current.some(
      (t) =>
        t.id.startsWith("labstaff:") &&
        t.current.includes("Assigned " + station!.id),
    ),
  ).toBe(true);
});

test("break rules use the same shift editor for corrections and the model changes only on acceptance", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await click(page, "Copy example plant");
  await click(page, "Create copy");
  await openModel(page, "People");
  await click(page, "Shift settings");
  await send(page, "Enable staggered breaks with 6 minutes handover");
  await click(page, "Edit proposed rules");
  const field = page.getByLabel("Handover (min)", { exact: true });
  await expect(field).toHaveValue("6");
  await field.fill("8");
  await click(page, "Update proposal");
  await click(page, "Breaks and relief");
  await expect(field).toHaveValue("5");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await click(page, "Accept");
  await click(page, "Breaks and relief");
  await expect(field).toHaveValue("8");
  await expect(
    page.getByLabel("Apply to all shifts in this model"),
  ).toBeChecked();
});
