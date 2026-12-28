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
  const captured: { id: string; kind: string; pending?: string }[][] = [];
  await page.route(endpoint, (route) => {
    const { targets } = route.request().postDataJSON();
    captured.push(targets);
    if (captured.length > 1)
      return route.fulfill({
        json: { reply: "Reviewed.", questions: [], changes: [] },
      });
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
  await click(page, "Next change");
  await page
    .getByLabel("Proposed maximum batch size", { exact: true })
    .fill("550");
  await click(page, "Discuss");
  await input(page).fill("Wie wirkt sich die neue Kapazität aus?");
  await click(page, "Send message");
  await expect(page.getByText("Reviewed.", { exact: true })).toBeVisible();
  expect(
    JSON.parse(
      captured[1].find((t) => t.id === "create:equipment:1")!.pending!,
    ),
  ).toMatchObject({ name: "M5", capacity: "550" });
  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar(page)).toHaveCount(0);
  await click(page, "Collapse assistant");
  await page.reload();
  await click(page, "Open assistant");
  await click(page, "Inspect editable fields");
  const fields = page.locator(".fta-target");
  await expect(fields.filter({ hasText: "Equipment · M5" })).toContainText(
    "550 kg",
  );
  await expect(fields.filter({ hasText: "Location · Dock J" })).toContainText(
    "Equipment M5",
  );
});

test("editing two linked drafts updates the review and keeps other fields through a discussion", async ({
  page,
}) => {
  await page.goto(route);
  await choose(page, /Add a mixer and crew/);
  const kg = page.getByLabel("Proposed maximum batch size", { exact: true });
  await kg.fill("");
  await expect(
    page.getByRole("button", { name: "Accept", exact: true }),
  ).toBeDisabled();
  await click(page, "Changes");
  await expect(
    page.getByRole("button", { name: "Accept all", exact: true }),
  ).toBeDisabled();
  await click(page, "Conversation");
  await kg.pressSequentially("375");
  await expect(bar(page)).toContainText("375 kg");
  await click(page, "Reset changes to Equipment · M4");
  await expect(kg).toHaveValue("350");
  await page
    .getByLabel("Proposed equipment name", { exact: true })
    .fill("Mixer Pilot");
  await click(page, "Next change");
  const person = page.getByRole("group", {
    name: "Operator · P073",
    exact: true,
  });
  await expect(person.getByLabel("Qualified for Mixer Pilot")).toBeChecked();
  await person.getByLabel("Proposed shift").selectOption("late");
  await person.getByLabel("Qualified for M1", { exact: true }).check();
  await person.getByLabel("Proposed assignment").selectOption("equipment:M1");
  await expect(bar(page)).toContainText("Assigned M1");
  await click(page, "Next change");
  await expect(bar(page)).toContainText("Early");
  await expect(bar(page)).toContainText("Assigned Mixer Pilot");
  await click(page, "Next change");
  await click(page, "Discuss");
  await input(page).fill("400 kg");
  await click(page, "Send message");
  await expect(kg).toHaveValue("400");
  await expect(bar(page)).toContainText("Mixer Pilot");
  await click(page, "Accept");
  await expect(person.getByLabel("Proposed shift")).toHaveValue("late");
  await expect(person.getByLabel("Proposed assignment")).toHaveValue(
    "equipment:M1",
  );
  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar(page)).toHaveCount(0);
});

test("a material correction survives switching to the map and back", async ({
  page,
}) => {
  await page.goto(route);
  await choose(page, /Connect a material delivery/);
  await page.getByLabel("Proposed lead time", { exact: true }).fill("8");
  await page
    .getByLabel("Proposed quantity per container", { exact: true })
    .fill("25");
  await expect(bar(page)).toContainText("25 kg");
  await click(page, "Next change");
  await expect(
    page.getByLabel("Proposed material link", { exact: true }),
  ).toHaveValue("create:material:1");
  await click(page, "Previous change");
  await expect(
    page.getByLabel("Proposed lead time", { exact: true }),
  ).toHaveValue("8");
  await click(page, "Changes");
  await click(page, "Decline all");
  await expect(
    page.getByLabel("Proposed lead time", { exact: true }),
  ).toHaveCount(0);
});

test("a proposed cycle can be corrected at the recipe or restored before accepting", async ({
  page,
}) => {
  await page.goto(route);
  await choose(page, /Adjust a mixing cycle/);
  const mode = page.getByLabel(/^Proposed most likely · M2/);
  await expect(mode).toHaveValue("480");
  await mode.fill("550");
  await expect(
    page.getByRole("button", { name: "Accept", exact: true }),
  ).toBeDisabled();
  await mode.fill("510");
  await expect(bar(page)).toContainText("420 / 510 / 540");
  await page.getByRole("button", { name: /^Reset to assistant · M2/ }).click();
  await expect(mode).toHaveValue("480");
  await click(page, "Accept");
  await expect(bar(page)).toHaveCount(0);
});
