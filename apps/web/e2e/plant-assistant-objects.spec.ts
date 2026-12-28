import { test, expect, type Page } from "@playwright/test";
const route = "/lean-lab/factory-twin/plant?view=assistant-preview";
const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const input = (page: Page) => page.getByLabel("Message assistant");
const bar = (page: Page) =>
  page.getByRole("group", { name: "Review suggestions" });
const choose = async (page: Page, name: RegExp) => {
  await page.getByRole("button", { name }).click();
  await click(page, "Send message");
};
test("isolated preview links a new mixer with its crew, revises it and accepts in stages", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) requests.push(r.url());
  });
  await page.goto(route);
  await expect(page.getByText("Local preview · No AI calls")).toBeVisible();
  await expect(page.getByLabel("Assistant image")).toHaveCount(0);
  await choose(page, /Add a mixer and crew/);
  await expect(bar(page)).toContainText("350 kg");
  await expect(
    page.getByRole("region", { name: "Proposed equipment", exact: true }),
  ).toContainText("M4");
  await click(page, "Next change");
  await expect(
    page.getByRole("region", { name: "Proposed production operators" }),
  ).toContainText("M4");
  await expect(
    page.getByRole("button", { name: "Accept", exact: true }),
  ).toBeDisabled();
  await click(page, "Previous change");
  await click(page, "Discuss");
  await input(page).fill("400 kg");
  await click(page, "Send message");
  await expect(bar(page)).toContainText("400 kg");
  await click(page, "Accept");
  await expect(bar(page)).toContainText("of 2");
  await expect(
    page.getByRole("button", { name: "Accept", exact: true }),
  ).toBeEnabled();
  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar(page)).toHaveCount(0);
  await click(page, "Undo assistant edit");
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Add a mixer and crew/ }),
  ).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await choose(page, /Add a mixer and crew/);
  await expect(bar(page)).toContainText("350 kg");
  expect(requests).toEqual([]);
});
test("map and material previews work in both directions and a declined prerequisite blocks its dependent", async ({
  page,
}) => {
  await page.goto(route);
  await choose(page, /Connect a material delivery/);
  await expect(
    page.getByRole("region", { name: "Proposed materials" }),
  ).toContainText("R42");
  await click(page, "Next change");
  await expect(
    page.getByRole("img", { name: /Proposed footprint · R42/ }),
  ).toBeVisible();
  await expect(bar(page)).toContainText("M2");
  await click(page, "Previous change");
  await click(page, "Decline");
  await expect(bar(page)).toContainText("Conflict");
  await expect(
    page.getByRole("button", { name: "Accept", exact: true }),
  ).toBeDisabled();
  await click(page, "Decline");
  await click(page, "Examples");
  await choose(page, /Place a freezer/);
  await expect(
    page.getByRole("img", { name: /Proposed footprint · Cold store B/ }),
  ).toBeVisible();
  await click(page, "Accept");
  await expect(bar(page)).toHaveCount(0);
  await click(page, "Undo assistant edit");
});
test("owner chat sends coded plant context and applies structured proposals to the real catalog", async ({
  page,
}) => {
  const endpoint = "**/api/lean-or-leave/assistant/chat";
  const captured: { id: string; kind: string }[][] = [];
  await page.route(endpoint, (route) => {
    const { targets } = route.request().postDataJSON();
    captured.push(targets);
    return route.fulfill({
      json: {
        reply: "Review the delivery point and mixer.",
        questions: [],
        changes: [
          {
            id: "create:location:1",
            fields: [
              { key: "kind", value: "inbound" },
              { key: "name", value: "Dock J" },
              { key: "machine", value: "create:equipment:1" },
            ],
            reason: "Mixer supplies",
            assumption: false,
          },
          {
            id: "create:equipment:1",
            fields: [
              { key: "name", value: "M5" },
              { key: "kind", value: "mixer" },
              { key: "capacity", value: "520" },
            ],
            reason: "Pilot line",
            assumption: false,
          },
        ],
      },
    });
  });
  await page.goto("/lean-or-leave/site-builder#processes");
  await click(page, "Open assistant");
  await page.getByLabel("Include plant context").check();
  await input(page).fill("Erstelle M5 mit einer Materialanlieferung.");
  await click(page, "Send message");
  await expect(bar(page)).toContainText("Dock J");
  expect(
    captured[0].some(
      (t) => t.id === "create:operator:1" && t.kind === "object",
    ),
  ).toBe(true);
  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar(page)).toHaveCount(0);
  await click(page, "Collapse assistant");
  await page.reload();
  await click(page, "Open assistant");
  await click(page, "Inspect editable fields");
  const fields = page.locator(".fta-target");
  await expect(fields.filter({ hasText: "Equipment · M5" })).toContainText(
    "520 kg",
  );
  await expect(fields.filter({ hasText: "Location · Dock J" })).toContainText(
    "Equipment M5",
  );
});
