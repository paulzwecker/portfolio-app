import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const preview = "/lean-lab/factory-twin/plant?view=assistant-preview";
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
const board = (p: Page) => p.getByRole("region", { name: "Component backlog" });
const entries = (p: Page) => board(p).getByRole("rowheader");
const status = (p: Page, value: string) =>
  board(p).getByLabel("Backlog status").selectOption(value);
const receipt = "Goods receipt · Base resin B";
test("review gaps, discuss a fix, recheck only the confirmed graph and track regressions", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) requests.push(r.url());
  });
  await page.goto(preview);
  await click(page, "Backlog");
  await click(page, "Check process");
  await expect(entries(page)).toHaveCount(1);
  await click(page, receipt);
  await click(page, "Discuss");
  await expect(page.getByLabel("Message assistant")).toHaveValue(
    /Add goods receipt to M2/,
  );
  await click(page, "Send message");
  await expect(page.getByLabel("Proposed minutes")).toHaveValue("10");
  await click(page, "Backlog");
  await click(page, "Check process");
  await expect(entries(page)).toHaveCount(1);
  await expect(board(page)).toContainText("0 new");
  await click(page, "Conversation");
  await click(page, "Accept");
  await click(page, "Backlog");
  await expect(entries(page)).toHaveCount(6);
  await status(page, "resolved");
  await expect(entries(page)).toContainText(receipt);
  await status(page, "open");
  await board(page).getByLabel("Backlog type").selectOption("component");
  await expect(entries(page)).toHaveCount(1);
  const replacement = "Replacement lot after quarantine";
  await click(page, replacement);
  await expect(board(page)).toContainText("Priority reason");
  await expect(board(page)).toContainText("Should the order remain blocked");
  await click(page, "Edit");
  await board(page)
    .getByRole("combobox", { name: "Priority", exact: true })
    .selectOption("high");
  await click(page, "Save changes");
  await click(page, "Check process");
  await expect(entries(page)).toHaveCount(6);
  await expect(
    board(page).getByRole("row").filter({ hasText: replacement }),
  ).toContainText("High");
  const file = page.waitForEvent("download");
  await click(page, "Export backlog CSV");
  const contents = await readFile(await (await file).path(), "utf8");
  expect(contents).toContain(
    '"high","component","Replacement lot after quarantine"',
  );
  expect(contents).toContain('"resolved","check","cleared"');
  await click(page, "Undo assistant edit");
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toContainText(receipt);
  await page.reload();
  await click(page, "Backlog");
  await expect(entries(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("chat adds a private reusable component without changing the model or overwriting triage", async ({
  page,
}) => {
  await page.goto(preview);
  const name = "Supplier escalation for repeated delays";
  await page
    .getByRole("button", { name: /Record a missing component/ })
    .click();
  await click(page, "Send message");
  await click(page, "Review backlog");
  await click(page, name);
  await expect(board(page)).toContainText(
    "Notify Purchasing after 3 late deliveries",
  );
  await click(page, "Dismiss");
  await click(page, "Conversation");
  await click(page, "Examples");
  await page
    .getByRole("button", { name: /Record a missing component/ })
    .click();
  await click(page, "Send message");
  await click(page, "Clear chat");
  await click(page, "Backlog");
  await expect(entries(page)).toHaveCount(0);
  await status(page, "dismissed");
  await expect(entries(page)).toHaveCount(1);
  await click(page, name);
  await click(page, "Reopen");
  await status(page, "open");
  await click(page, name);
  await click(page, "Mark resolved");
  await status(page, "resolved");
  await expect(entries(page)).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Undo assistant edit" }),
  ).toHaveCount(0);
});
test("private archive retains validated chat findings across reload without attaching them to new requests", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    requests.push(route.request().postData() ?? "");
    await route.fulfill({
      json: {
        reply: "Review the backlog.",
        questions: [],
        changes: [],
        backlog: [
          {
            targetId: "",
            kind: "component",
            component: "Substitute supplier selector",
            purpose: "Notify Purchasing",
            priority: "medium",
            rationale: "Critical batch",
            question: "Private escalation threshold?",
          },
        ],
      },
    });
  });
  async function ask() {
    await page
      .getByLabel("Message assistant")
      .fill("Which capability is missing?");
    await click(page, "Send message");
    await expect(page.getByText("Review the backlog.")).toBeVisible();
  }
  await page.goto("/lean-or-leave/site-builder#processes");
  await click(page, "Open assistant");
  await ask();
  await click(page, "Backlog");
  await click(page, "Substitute supplier selector");
  await click(page, "Edit");
  await board(page).getByLabel("Missing item").fill("Supplier choice");
  await board(page)
    .getByRole("combobox", { name: "Priority", exact: true })
    .selectOption("high");
  await click(page, "Save changes");
  await expect(entries(page)).toContainText("Supplier choice");
  await page.reload();
  await click(page, "Open assistant");
  await page.getByLabel("Include plant context").check();
  await ask();
  expect(requests).toHaveLength(2);
  expect(requests[1]).not.toContain("Private escalation threshold");
  await click(page, "Backlog");
  await expect(entries(page)).toHaveCount(1);
  await expect(board(page)).toContainText("High");
  await click(page, "Supplier choice");
  await expect(board(page)).toContainText("Private escalation threshold");
});
