import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { nominalQuantity } from "./commitment";
import {
  materialChain,
  materialConnectionProposal,
  materialFlow,
} from "./material-flow";
import { addFragment } from "./process-library";
import { parseProject } from "./storage";
import { simulateWeek } from "./week-engine";
import { inspectProcess } from "./week-process";
import { weekRoutes } from "./week-routes";
import { productionModel } from "./werk-process";

describe("Comet material supply from the process editor to shipment", () => {
  it.each(["base", "paper"])(
    "issues %s at the consuming operation",
    (materialId) => {
      const { site, plan, options } = baselineV7Study();
      const route = weekRoutes(site).routes.find(
        (r) =>
          r.upper.product.id === "h1-a-c" &&
          r.upper.mixer.id === "M1" &&
          r.upper.film.id === "F1",
      )!;
      const product = route.upper.product;
      const fragment = materialFlow(site, product);
      fragment.blocks.find((b) => b.flowRole === "inventory")!.materialId =
        materialId;
      const isolated = addFragment(
        productionModel(site, route),
        fragment,
      )!.graph;
      const inventory = isolated.blocks.find(
        (b) => b.flowRole === "inventory",
      )!;
      const graph = {
        ...isolated,
        edges: materialConnectionProposal(
          isolated,
          site,
          inventory.id,
          materialId,
        )!.edges,
      };
      const { receiving, ready } = materialChain(graph, inventory.id);
      expect(
        graph.edges.filter((e) => e.from === ready!.id).map((e) => e.to),
      ).toEqual(materialId === "base" ? ["request", "ready"] : ["upper"]);
      const lab = graph.blocks.find((b) => b.outcomes)!;
      lab.outcomes!.forEach(
        (outcome, i) => (outcome.probability = i ? 0 : 100),
      );
      const model = {
        id: "comet",
        name: product.name,
        graph,
        routeId: route.id,
        productId: product.id,
      };
      site.workflows!.push(model);
      const binding = {
        stage: "receiving" as const,
        modelId: model.id,
        groupId: receiving!.id,
        releaseId: "",
      };
      const inspection = inspectProcess(site, binding);
      expect(inspection.issues).toEqual([]);
      site.inventory = [
        {
          ...binding,
          releaseId: inspection.exits.find((e) => !e.hold)!.id,
          inventoryId: inventory.id,
          locationId: inventory.to!,
          materialId,
          opening: 0,
        },
      ];
      plan.orders = [
        {
          ...plan.orders[0],
          routeId: route.id,
          batches: 1,
          target: nominalQuantity(route),
        },
      ];
      const result = simulateWeek(parseProject(JSON.stringify(site)), plan, {
        ...options,
        pickupHours: 24,
      });
      expect(result.issues).toEqual([]);
      expect(result.lots).toHaveLength(1);
      const [lot] = result.lots;
      expect(lot.status, lot.reason).toBe("complete");
      expect(lot.pickupAt).toBeDefined();
      expect(result.inventory).toHaveLength(1);
      const [supply] = result.inventory!;
      expect(supply.status).toBe("released");
      expect(supply.issued).toBeGreaterThan(0);
      expect(lot.stockUses!.reduce((n, use) => n + use.amount, 0)).toBeCloseTo(
        supply.issued,
      );
      expect(
        lot.stockUses!.every((u) => u.lotId === supply.id && u.issuedAt! >= 15),
      ).toBe(true);
      for (const use of lot.stockUses!) {
        expect(
          result.events.some(
            (e) =>
              e.itemId === use.operation &&
              e.label === "Issue material" &&
              e.end === use.issuedAt,
          ),
        ).toBe(true);
        const start =
          materialId === "base"
            ? lot.start
            : result.events.find(
                (e) =>
                  e.assetId === route.upper.film.id &&
                  e.kind === "work" &&
                  e.itemId === use.operation,
              )?.start;
        expect(start, use.operation).toBeGreaterThanOrEqual(use.issuedAt!);
      }
    },
  );
});
