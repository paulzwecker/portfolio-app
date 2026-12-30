import { expect, test, type Page } from "@playwright/test";
import type { components } from "@portfolio/contracts";
type Request = components["schemas"]["TwinChatRequest"];
const endpoint = "**/api/lean-or-leave/assistant/chat";
const model = "/lean-or-leave/site-builder#processes";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const click = (page: Page, name: string) => button(page, name).click();
const input = (page: Page) => page.getByLabel("Message assistant");
const send = async (page: Page, text: string) => {
  await input(page).fill(text);
  await click(page, "Send message");
};
const edit = (id: string, ...values: number[]) => ({
  id,
  values,
  reason: "Shift supervisor confirmed",
  assumption: false,
});
const cycle = "cycle:M2:h1-a-c:resin";
const image = {
  name: "private-plant-name.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
};
const open = async (page: Page) => {
  await page.goto(model);
  await click(page, "Open assistant");
  const checkbox = page.getByLabel("Include plant context");
  await expect(checkbox).not.toBeChecked();
  return checkbox;
};
const attach = async (page: Page) => {
  await page.getByLabel("Assistant image").setInputFiles(image);
  await expect(
    page.getByRole("img", { name: "Attachment preview" }),
  ).toBeVisible();
};

test("a conversation and an image move across editors without silently editing the plant", async ({
  page,
}) => {
  const requests: Request[] = [];
  await page.route(endpoint, (route) => {
    requests.push(route.request().postDataJSON());
    const json =
      requests.length === 1
        ? {
            reply: "M2 hat bereits 300 kg Kapazität.",
            questions: ["Gilt das auch für H2?"],
            changes: [
              edit("capacity:M2", 300),
              edit(cycle, 420, 480, 540),
              edit("resinCleaningCrew:M2", 2),
              edit("department:Warehouse:early", 4),
              edit("leadDays:agent-h1", 7),
            ],
          }
        : {
            reply: "Für H1 auf 490 Minuten angepasst.",
            questions: [],
            changes: [edit(cycle, 420, 490, 540)],
          };
    return route.fulfill({ json });
  });
  const include = await open(page);
  await include.check();
  await attach(page);
  await send(
    page,
    "M2 300 kg. Zyklus H1 7–9 h, meist 8. Zwei Personen zur Reinigung. Lager früh 4. Härter H1 7 Tage.",
  );
  const bar = page.getByRole("group", { name: "Review suggestions" });
  await expect(bar).toContainText("1 of 4");
  await expect(bar).toContainText("420 / 480 / 540");
  const first = requests[0];
  expect(first.targets.find((t) => t.id === cycle)?.impact).toContain("Comet");
  expect(first.context).toMatch(/Processes/);
  expect(first.image).toMatch(/^data:image\/jpeg;base64,/);
  expect(JSON.stringify(first)).not.toContain(image.name);
  await expect(page.getByLabel("Select equipment")).toHaveValue("M2");
  await expect(page.locator(".twin-proposal:visible")).toContainText(
    "Triangular",
  );
  await click(page, "Questions");
  await expect(page.getByText("Gilt das auch für H2?")).toBeVisible();
  await click(page, "Next change");
  await expect(page.getByLabel("Resin change cleaning crew")).toHaveCount(0);
  await expect(page.getByLabel("Changeover crew")).toBeVisible();
  await expect(page.getByLabel("Change type", { exact: true })).toHaveValue(
    "cleaning",
  );
  await click(page, "Next change");
  await expect(
    page.getByRole("table", { name: "Department staffing by shift" }),
  ).toBeVisible();
  await click(page, "Next change");
  await expect(page.getByLabel("Proposed lead times")).toContainText("7 days");
  await click(page, "Collapse assistant");
  await expect(button(page, "Open assistant")).toContainText("4 changes");
  await page
    .getByRole("button", { name: /^Review change ·/ })
    .first()
    .click();
  await expect(button(page, "Changes")).toHaveAttribute("aria-pressed", "true");
  await click(page, "Next change");
  await click(page, "Discuss");
  await send(
    page,
    "Bitte ändere den wahrscheinlichsten Wert für H1 auf 490 Minuten.",
  );
  await expect(bar).toContainText("420 / 490 / 540");
  expect(requests[1].focus).toBe(cycle);
  expect(requests[1].history[1].text).toContain("Gilt das auch für H2?");
  expect(requests[1].image).toBeUndefined();
  expect(requests[1].targets.find((t) => t.id === cycle)?.pending).toContain(
    "480",
  );
  await click(page, "Accept");
  await expect(bar).toContainText("of 3");
  await click(page, "Decline");
  await expect(bar).toContainText("of 2");
  await click(page, "Changes");
  await click(page, "Accept all");
  await expect(bar).toHaveCount(0);
  await click(page, "Undo assistant edit");
  await click(page, "Collapse assistant");
  await page.reload();
  await click(page, "Open assistant");
  await click(page, "Inspect editable fields");
  const context = page.locator(".fta-target");
  await expect(context.filter({ hasText: "M2 · Resin H1" })).toContainText(
    "420 / 490 / 540",
  );
  await expect(context.filter({ hasText: "M2 · Crew" })).toContainText(
    "Follows machine crew",
  );
  await expect(context.filter({ hasText: "Warehouse · Early" })).toContainText(
    "2 people",
  );
});

test("stale suggestions cannot replace a manual edit, even after an unrelated answer", async ({
  page,
}) => {
  const requests: Request[] = [];
  await page.route(endpoint, (r) => {
    requests.push(r.request().postDataJSON());
    return r.fulfill({
      json: {
        reply: "OK",
        questions: [],
        changes: requests.length === 1 ? [edit("capacity:M2", 310)] : [],
      },
    });
  });
  const check = await open(page);
  await check.check();
  await send(page, "Set M2 capacity to 310 kg.");
  const capacity = page.getByLabel("Maximum batch size", { exact: true });
  await expect(capacity).toHaveValue("300");
  await capacity.fill("325");
  await capacity.press("Enter");
  await expect(button(page, "Accept")).toBeDisabled();
  await expect(page.getByText("Review conflict")).toBeVisible();
  await check.uncheck();
  await send(page, "How do I read a VSM?");
  await expect(
    page
      .getByRole("log", { name: "Assistant conversation" })
      .getByText("OK", { exact: true }),
  ).toHaveCount(2);
  expect(requests[1]).toMatchObject({
    targets: [],
    history: [],
    context: "Equipment",
  });
  await click(page, "Decline");
  await expect(capacity).toHaveValue("325");
});

test("context stays local by default, cancel and retry, hand an image to VSM and hide the assistant from guests", async ({
  page,
}) => {
  let count = 0;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(endpoint, async (route) => {
    count++;
    if (count === 1) await waiting;
    await route.fulfill({
      json: {
        reply: "Unexpected edit",
        questions: [],
        changes: [edit("capacity:M2", 350)],
      },
    });
  });
  await open(page);
  await click(page, "Maximize assistant");
  await click(page, "Restore assistant");
  await click(page, "Compact assistant");
  await click(page, "Expand assistant");
  await send(page, "Explain M2.");
  await expect.poll(() => count).toBe(1);
  await click(page, "Stop request");
  release();
  await expect(input(page)).toHaveValue("Explain M2.");
  await click(page, "Send message");
  await expect(page.getByText(/response could not be verified/)).toBeVisible();
  await expect(button(page, "Accept")).toHaveCount(0);
  await attach(page);
  await click(page, "Review as VSM");
  const modal = page.getByRole("dialog", { name: "Review value stream map" });
  await expect(modal.getByLabel("Process notes")).toHaveValue("Explain M2.");
  await expect(
    modal.getByRole("img", { name: "Map selected for review" }),
  ).toBeVisible();
  await click(page, "Close VSM review");
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await expect(button(page, "Review VSM")).toBeVisible();
  await expect(button(page, "Open assistant")).toHaveCount(0);
  expect(count).toBe(2);
});

test("the assistant stays with the planner and never changes view for a late reply", async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let sent = false;
  await page.route(endpoint, async (route) => {
    sent = true;
    await waiting;
    await route.fulfill({
      json: {
        reply: "Review the limit.",
        questions: [],
        changes: [edit("capacity:M2", 310)],
      },
    });
  });
  const include = await open(page);
  await include.check();
  await input(page).fill("Check capacity");
  const area = page.getByRole("navigation", { name: "Plant areas" });
  await area.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(input(page)).toHaveValue("Check capacity");
  await click(page, "Follow assistant");
  await click(page, "Send message");
  await expect.poll(() => sent).toBe(true);
  await area.getByRole("button", { name: "Simulate", exact: true }).click();
  release();
  await expect(button(page, "Accept")).toBeEnabled();
  await expect(
    area.getByRole("button", { name: "Simulate", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await click(page, "Changes");
  await page
    .getByRole("button", { name: /M2 · Maximum batch size.*Shift supervisor/ })
    .click();
  await expect(
    page.getByLabel("Maximum batch size", { exact: true }),
  ).toHaveValue("300");
  await click(page, "Accept");
  await expect(
    page.getByLabel("Maximum batch size", { exact: true }),
  ).toHaveValue("310");
  await click(page, "Undo assistant edit");
  await expect(
    page.getByLabel("Maximum batch size", { exact: true }),
  ).toHaveValue("300");
});
