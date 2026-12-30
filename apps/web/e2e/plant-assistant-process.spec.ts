import { expect, test, type Page } from "@playwright/test";
import type { components } from "@portfolio/contracts";
import { openModel } from "./plant-navigation";

const preview = "/lean-lab/factory-twin/plant?view=assistant-preview";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const click = (page: Page, name: string) => button(page, name).click();
const choose = async (page: Page, name: RegExp) => {
  await page.goto(preview);
  await page.getByRole("button", { name }).click();
  await click(page, "Send message");
};
const send = async (page: Page, message: string) => {
  await page.getByLabel("Message assistant").fill(message);
  await click(page, "Send message");
};
const trial = (page: Page) =>
  page.getByRole("dialog", { name: "Draft process test" });
const field = (page: Page, name: string) =>
  page.getByLabel("Proposed " + name, { exact: true });

test("compare a released lot and a quarantine before applying one reversible process", async ({
  page,
  isMobile,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) requests.push(r.url());
  });
  await choose(page, /Goods receipt to M2/);
  const minutes = field(page, "minutes");
  const change = field(page, "process change");
  await expect(minutes).toHaveValue("10");
  await minutes.fill("");
  await expect(button(page, "Accept")).toBeDisabled();
  await expect(button(page, "Test draft")).toBeDisabled();
  await minutes.pressSequentially("19");
  await expect(minutes).toBeFocused();
  await click(page, "Reset process proposal");
  await expect(minutes).toHaveValue("10");
  await click(page, "Test draft");
  const testRun = trial(page);
  const outcome = testRun.getByLabel(/Check incoming lot/);
  const mixer = testRun
    .locator(".tp-result > div")
    .filter({ hasText: "Make resin" });
  await outcome.selectOption({ label: "Passed" });
  await expect(mixer).toContainText("710–1215 min");
  await outcome.selectOption({ label: "Failed" });
  await expect(testRun).toContainText("Lot on hold · Quarantine lot");
  await expect(mixer).toContainText("skipped");
  await click(page, "Close draft test");
  await field(page, "block name").fill("Dock inspection");
  if (isMobile) await click(page, "Show diagram");
  await change.selectOption("E1");
  if (isMobile) await click(page, "Show fields");
  const source = field(page, "source block");
  const before = await source.inputValue();
  await source.selectOption({ label: "Inspection result" });
  await expect(field(page, "outcome")).toBeVisible();
  await source.selectOption(before);
  await expect(field(page, "outcome")).toHaveCount(0);
  await click(page, "View original");
  const group = page
    .getByText("Incoming material · M2", { exact: true })
    .first();
  await expect(group).toHaveCount(0);
  await click(page, "View process draft");
  await expect(field(page, "block name")).toHaveValue("Dock inspection");
  await click(page, "Next process change");
  await expect(change).toHaveValue("B2");
  await minutes.fill("9");
  await click(page, "Discuss");
  await send(page, "15 min");
  await change.selectOption("B1");
  await expect(minutes).toHaveValue("15");
  await expect(field(page, "block name")).toHaveValue("Dock inspection");
  await change.selectOption("B2");
  await expect(minutes).toHaveValue("9");
  await click(page, "Accept");
  await expect(group).toBeVisible();
  await click(page, "Undo assistant edit");
  await expect(group).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("insert a mixer check on the process canvas and decline it without a history entry", async ({
  page,
}) => {
  await choose(page, /Insert a mixer check/);
  await expect(field(page, "block name")).toHaveValue("Verify lot identity");
  await click(page, "Test draft");
  await expect(trial(page)).toContainText("Verify lot identity");
  await expect(trial(page)).toContainText("2962 min");
  await click(page, "Close draft test");
  await click(page, "Decline");
  await expect(
    page.getByRole("region", { name: "Process proposal" }),
  ).toHaveCount(0);
  await expect(button(page, "Undo assistant edit")).toHaveCount(0);
});

test("connected editor shares the selected workflow and the user's revised field only with consent", async ({
  page,
}) => {
  const requests: components["schemas"]["TwinChatRequest"][] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const process = body.targets.find(
      (t: { kind: string }) => t.kind === "process",
    );
    const edge = process && JSON.parse(process.current).edges[0];
    await route.fulfill({
      json: {
        reply: "Review the call-off.",
        questions: [],
        changes: edge
          ? [
              {
                id: process.id,
                reason: "Call the warehouse",
                assumption: true,
                operations: [
                  {
                    op: "insert",
                    ref: "B1",
                    fields: [
                      { key: "edge", value: edge[0] },
                      { key: "kind", value: "activity" },
                      { key: "name", value: "Call the warehouse" },
                      { key: "owner", value: "Warehouse" },
                      {
                        key: "minutes",
                        value: requests.length === 2 ? "12" : "15",
                      },
                    ],
                  },
                ],
              },
            ]
          : [],
      },
    });
  });
  await page.goto("/lean-or-leave/site-builder#processes");
  await openModel(page, "Processes");
  await click(page, "Open assistant");
  await send(page, "Which steps can I change?");
  await expect(page.getByText("Review the call-off.")).toBeVisible();
  expect(requests[0].targets).toEqual([]);
  await page.getByLabel("Include plant context").check();
  await send(page, "Insert a 12 minute call-off after mixing.");
  const minutes = field(page, "minutes");
  await expect(minutes).toHaveValue("12");
  await minutes.fill("13");
  await click(page, "Discuss");
  await send(page, "Add another two minutes.");
  await expect(minutes).toHaveValue("15");
  const processes = requests[2].targets.filter((t) => t.kind === "process");
  expect(processes).toHaveLength(1);
  expect(requests[2].focus).toBe(processes[0].id);
  expect(processes[0].pending).toContain('"13"');
  await click(page, "Accept");
  await click(page, "Undo assistant edit");
});
