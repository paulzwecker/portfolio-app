import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { projectStore } from "./plant-projects";
import { chainStudy } from "../src/app/lean-or-leave/site-builder/week-resin-chain.fixture";
import { normalizeDocument } from "../src/app/lean-or-leave/site-builder/project-model";
import { simulateWeek } from "../src/app/lean-or-leave/site-builder/week-engine";
import { resinDecision } from "../src/app/lean-or-leave/site-builder/resin-balance";

test("the order editor and assistant bind the same receiving group and reproduce a resin hold after reopening", async ({
  page,
}) => {
  test.setTimeout(150000);
  const store = await projectStore(page);
  const { site, plan, options } = chainStudy();
  const binding = plan.orders[0].process!;
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const combo = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const requests: { id: string; current: string }[][] = [];
  await page.route("**/api/lean-or-leave/assistant/chat", async (route) => {
    const { targets } = route.request().postDataJSON();
    requests.push(targets);
    await route.fulfill({
      json: {
        reply: "Review the seed.",
        questions: [],
        changes: [
          {
            id: targets[0].id,
            fields: [{ key: "value", value: "17" }],
            reason: "Repeat this draw.",
            assumption: false,
          },
        ],
      },
    });
  });
  async function openAssistant() {
    if (await button("Open assistant").isVisible())
      await click("Open assistant");
    await field("Include plant context").check();
  }
  async function ask(message: string) {
    await field("Message assistant").fill(message);
    await click("Send message");
    await expect(button("Accept")).toBeEnabled();
  }
  async function accept() {
    await click("Accept");
    await click("Collapse assistant");
  }
  async function select(
    label: string,
    value: string,
    assisted: boolean,
    command?: string,
  ) {
    const input = combo(label);
    if (assisted) {
      const option = await input
        .locator("option")
        .evaluateAll(
          (choices, id) =>
            choices.find((c) => (c as HTMLOptionElement).value === id)
              ?.textContent,
          value,
        );
      expect(option).toBeTruthy();
      const before = await input.inputValue();
      await openAssistant();
      await ask(command ?? "Set " + label + " to " + option);
      await expect(input).toHaveValue(before);
      await accept();
    } else await input.selectOption(value);
    await expect(input).toHaveValue(value);
  }
  async function exercise(assisted: boolean) {
    const id = randomUUID();
    const draft = structuredClone(plan);
    delete draft.orders[0].process;
    store.set(id, {
      id,
      work_id: id,
      parent_id: null,
      kind: "work",
      name: "Order check",
      revision: 1,
      shared: false,
      updated_at: new Date().toISOString(),
      document: { site, study: { plan: draft, options } },
    });
    const url = "/lean-lab/factory-twin/plants?project=" + id;
    await page.goto(url);
    await click("Simulate");
    await click("Orders");
    await click("Order A · Edit");
    await click("Use process");
    await select(
      "Process model",
      "in",
      assisted,
      "Wähle Mix resin für Prozessmodell",
    );
    if (assisted) {
      // Changing only the unsaved draft must invalidate a pending seed, even
      // when the same input stays mounted and still contains its previous value.
      await openAssistant();
      await ask("Setze Prozessstartwert auf 11");
      await combo("Process stage").selectOption("preparation");
      await expect(button("Accept")).toBeDisabled();
      await click("Decline");
      await click("Collapse assistant");
      await expect(field("Process seed")).toHaveValue("1");
      await select("Process stage", "receiving", true);
    }
    await select("Process scope", binding.groupId!, assisted);
    await select("Release step", binding.releaseId, assisted);
    const seed = field("Process seed");
    if (assisted) {
      await openAssistant();
      await seed.focus();
      await click("Use field · Process seed");
      await ask("Use seventeen for this draw");
      await expect(seed).toHaveValue("1");
      await accept();
    } else await seed.fill("17");
    await expect(seed).toHaveValue("17");
    expect(
      store.get(id)!.document.study!.plan.orders[0].process,
    ).toBeUndefined();
    await click("Apply process");
    await page.locator("details.resin-review summary").click();
    await select(
      "After resin inspection",
      "hold",
      assisted,
      "Wähle Qualitätssperre für Harzprüfung",
    );
    const delay = field("Extra feedback time");
    if (assisted) {
      await openAssistant();
      await ask("Setze zusätzliche Rückmeldezeit auf 20 min");
      await expect(delay).toHaveValue("0");
      await accept();
    } else {
      await delay.fill("20");
      await delay.press("Enter");
    }
    await expect(delay).toHaveValue("20");
    await page.getByRole("link", { name: "My plants", exact: true }).click();
    await page.waitForURL("/lean-lab/factory-twin/plants");
    const saved = normalizeDocument(store.get(id)!.document);
    const study = saved.study!;
    expect(study.plan.orders[0]).toMatchObject({
      process: { ...binding, seed: 17 },
      resinReview: { delayMinutes: 20, hold: true },
    });
    await page.goto(url);
    await click("Simulate");
    await click("Replay");
    await click("Lot tracking");
    const decision = page.getByRole("region", {
      name: "Resin at quality decision",
    });
    await expect(decision).toContainText("Quality hold");
    const result = simulateWeek(saved.site, study.plan, study.options);
    const quality = resinDecision(result.lots[0])!;
    expect(quality.held).toBe(true);
    await expect(decision.locator("dd")).toHaveText(
      Object.values(quality.kg).map((kg) => kg + " kg"),
    );
    return { study, result };
  }
  const manual = await exercise(false);
  expect(requests).toEqual([]);
  const assisted = await exercise(true);
  expect(requests).toEqual([
    [
      expect.objectContaining({
        id: expect.stringMatching(/^control:C/),
        current: "1",
      }),
    ],
  ]);
  expect(assisted).toEqual(manual);
});
