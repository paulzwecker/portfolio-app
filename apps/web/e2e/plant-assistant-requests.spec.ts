import { test, expect, type Page } from "@playwright/test";
import { plantFixture } from "./plant-projects";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function example(page: Page) {
  const { read, suffix } = await plantFixture(page);
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /^Explore example/ }).click();
  await page
    .getByLabel("Plant name", { exact: true })
    .fill("Context test" + suffix);
  await button(page, "Create copy").click();
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  return { id, read: async () => (await read(id)).document.site };
}
async function send(page: Page, message: string) {
  if (await button(page, "Open assistant").isVisible())
    await button(page, "Open assistant").click();
  if (await button(page, "Conversation").isVisible())
    await button(page, "Conversation").click();
  await page.getByLabel("Include plant context").check();
  await page.getByLabel("Message assistant").fill(message);
  await button(page, "Send message").click();
}

test("a provider 502 preserves only the requested edits as reviewable local proposals", async ({
  page,
  isMobile,
}) => {
  const { id, read } = await example(page);
  const before = await read();
  const requests: string[][] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const data = route.request().postDataJSON();
    requests.push(data.targets.map((t: { id: string }) => t.id).sort());
    await route.fulfill({
      status: 502,
      headers: { "X-Twin-Error": "provider-access" },
      body: "",
    });
  });
  const click = (name: string) => button(page, name).click();
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await click("M1");
  await page.getByRole("tab", { name: "Recipes & BOM" }).click();
  await send(
    page,
    "Could you please increase the maximum capacity of M1 to 350kg?",
  );
  await expect(button(page, "Accept")).toBeEnabled();
  await expect(page.getByRole("log")).toContainText(
    "Model access denied. Prepared locally for review.",
  );
  expect(requests).toEqual([["capacity:M1"]]);
  expect((await read()).assets.find((a) => a.id === "M1")?.capacity).toBe(280);
  await click("Accept");
  await click("Collapse assistant");
  await openModel(page, "People");
  await send(
    page,
    "Could you please add a new worker to the early shift that is qualified for F1 and F2?",
  );
  await expect(button(page, "Accept")).toBeEnabled();
  expect(requests[1]).toEqual([
    "create:operator:1",
    "equipment:F1",
    "equipment:F2",
  ]);
  expect((await read()).people).toEqual(before.people);
  await click("Accept");
  await click("Collapse assistant");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await openModel(page, "People");
  const after = await read();
  expect(after.people.length).toBe(before.people.length + 1);
  expect(after.people[0]).toMatchObject({
    shift: "Früh",
    skills: ["F1", "F2"],
  });
  expect(after.people[0].assignment).toBeUndefined();
  expect(after.assets.find((a) => a.id === "M1")?.capacity).toBe(350);
  expect(requests.length).toBe(2);
});

test("an empty model reply leaves a worker for human review", async ({
  page,
}) => {
  const { read } = await example(page);
  const before = await read();
  let requests = 0;
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    requests++;
    await route.fulfill({
      json: {
        reply: "The create:operator target isn't available.",
        questions: [],
        changes: [],
      },
    });
  });
  await openModel(page, "People");
  await send(
    page,
    "Could you please add a new worker to the early shift that is qualified for F1 and F2?",
  );
  await expect(page.getByRole("log")).toContainText(
    "The model returned no proposal. Prepared locally for review.",
  );
  expect((await read()).people).toEqual(before.people);
  await button(page, "Accept").click();
  await expect
    .poll(async () => (await read()).people.length)
    .toBe(before.people.length + 1);
  expect((await read()).people[0]).toMatchObject({
    shift: "Früh",
    skills: ["F1", "F2"],
  });
  expect(requests).toBe(1);
});

test("saved questions send filters, display the saved revision and keep query rows local", async ({
  page,
}) => {
  const { id } = await example(page);
  const requests: unknown[] = [];
  const chat: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/lookup", async (route) => {
    const filter = route.request().postDataJSON();
    requests.push(filter);
    if (requests.length === 3) return route.fulfill({ status: 409 });
    return route.fulfill({
      json: {
        topic: filter.topic,
        revision: filter.revision,
        rows: [
          filter.topic === "map"
            ? "R1 · rack · -18 °C base"
            : "Resin A · Toxic",
        ],
        total: 1,
      },
    });
  });
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const body = route.request().postDataJSON();
    chat.push(JSON.stringify(body));
    expect(body.allowLookup).toBe(true);
    await route.fulfill({
      json: {
        reply: "Checking",
        questions: [],
        changes: [],
        lookup: {
          topic: "materials",
          exact: false,
          search: null,
          kind: null,
          hazard: "Toxic",
          shift: null,
          role: null,
          skills: [],
        },
      },
    });
  });
  await send(page, "List all racks");
  await expect(page.getByText(/R1 · rack · -18 °C base/)).toBeVisible();
  expect(requests).toEqual([
    {
      topic: "map",
      project_id: id,
      revision: 1,
      limit: 12,
      kind: "rack",
      exact: false,
      search: null,
      skills: [],
      shift: null,
      hazard: null,
      role: null,
    },
  ]);
  expect(chat).toHaveLength(0);
  await send(page, "Do we store any toxic substances in our inventory?");
  await expect(page.getByText(/Resin A · Toxic/)).toBeVisible();
  expect(chat).toHaveLength(1);
  expect(chat[0]).not.toContain("R1 · rack");
  expect(chat[0]).not.toContain(id);
  await send(page, "What is the maximum capacity of M1?");
  await expect(page.getByText(/A newer revision exists/)).toBeVisible();
  expect(chat).toHaveLength(1);
  expect(requests[2]).toMatchObject({
    topic: "equipment",
    search: "m1",
    exact: true,
  });
});
