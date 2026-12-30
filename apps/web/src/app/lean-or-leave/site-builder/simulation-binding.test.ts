import { describe, expect, it } from "vitest";
import { applyAssistant, assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import { localProcess } from "./assistant-process-examples";
import { baselineV7Study } from "./baseline-v7";
import { receivingChoices } from "./simulation-binding";
import { simulateWeek } from "./week-engine";
import { addOrderCheck } from "./week-process-editor";
import { materialFlow } from "./material-flow";
import { labExample } from "./lab-example";

function withReceipt() {
  const study = baselineV7Study();
  const model = study.site.workflows![0];
  const id = processId(model.id);
  const targets = assistantTargets(study.site, new Set([id]));
  const site = applyAssistant(study.site, [localProcess(targets, "10", true)]);
  return { study: { ...study, site }, id, model };
}
describe("Review a receiving link before changing the weekly plan", () => {
  it("binds the confirmed M2 receipt to just the selected matching order and runs its Lab step", () => {
    const { study, id, model } = withReceipt();
    const { site, plan, options } = study;
    const before = structuredClone(study);
    const choices = receivingChoices(study, id)!;
    expect(choices?.candidates).toHaveLength(1);
    const [{ binding, orders }] = choices.candidates;
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.every((o) => o.routeId === model.routeId)).toBe(true);
    expect(orders).toHaveLength(
      plan.orders.filter((o) => o.routeId === model.routeId).length,
    );
    expect(binding.stage).toBe("receiving");
    expect(binding.groupId).toBeTruthy();
    const order = orders[0];
    const next = addOrderCheck(plan, order, binding);
    expect(study).toEqual(before);
    expect(next.orders.filter((o) => o.process)).toHaveLength(1);
    const chosen = next.orders.find((o) => o.id === order.id)!;
    expect(addOrderCheck(next, chosen, binding)).toBe(next);
    const updated = receivingChoices({ ...study, plan: next }, id);
    expect(updated?.candidates[0].orders.some((o) => o.id === order.id)).toBe(
      false,
    );
    const run = simulateWeek(site, next, options);
    expect(run.issues).toEqual([]);
    const tested = run.events.filter(
      (e) => e.processOwner === "Lab" && e.processStage === "receiving",
    );
    expect(tested.length).toBeGreaterThan(0);
    expect(tested.every((e) => e.lotId.startsWith(order.id + "-"))).toBe(true);
    expect(study).toEqual(before);
  });
  it("refuses frozen orders and materials covered by inventory", () => {
    const { study, id } = withReceipt();
    const [{ binding, orders }] = receivingChoices(study, id)!.candidates;
    const frozen = { ...study.plan, frozen: true };
    expect(receivingChoices({ ...study, plan: frozen }, id)).toBeUndefined();
    expect(addOrderCheck(frozen, orders[0], binding)).toBe(frozen);
    study.site.inventory = [
      {
        materialId: "base-b",
        locationId: "stock",
        modelId: "other",
        groupId: "receive",
        releaseId: "done",
      },
    ];
    expect(receivingChoices(study, id)).toBeUndefined();
  });
  it("accepts a saved Lab inspection but never a machine route, missing model or inventory chain", () => {
    const study = baselineV7Study();
    const { site } = study;
    expect(
      receivingChoices(study, processId(site.workflows![0].id)),
    ).toBeUndefined();
    expect(receivingChoices(study, "missing")).toBeUndefined();
    site.workflows!.push({
      id: "goods",
      name: "Inventory chain",
      graph: materialFlow(site, site.products[0]),
    });
    expect(receivingChoices(study, processId("goods"))).toBeUndefined();
    const { site: example } = labExample(study);
    const check = example.workflows!.at(-1)!;
    check.id = "sample:check/1";
    const choices = receivingChoices(
      { ...study, site: example },
      processId(check.id),
    );
    expect(choices?.candidates[0].binding.releaseId).toBe("inspect");
  });
});
