import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { createAsset, emptySite, exampleSite } from "./example";
import { prepareImport, template, updateRow } from "./intake-data";
import { csvRows, readRows, sheetRows } from "./intake-files";
import {
  evidence,
  pruneEvidence,
  quality,
  withExampleSources,
} from "./intake-provenance";
import { checkIntake, intakeSummary } from "./intake-summary";
import { parseProject } from "./storage";
import { weekExample } from "./week-routes";

describe("Master data capture", () => {
  it("counts examples separately from estimates and confirmed values, invalidating stale data", () => {
    const initial = withExampleSources({
      ...emptySite(),
      assets: [createAsset("mixer", [])],
    });
    expect(intakeSummary(initial)).toMatchObject({
      percent: 0,
      total: 7,
      examples: 7,
    });
    const site = updateRow(initial, initial.assets[0], {
      capacity: { text: "355.5", source: "Z1", status: "measured" },
      crew: { text: "3", status: "estimated" },
      name: { text: "A", status: "verified" },
    });
    const asset = site.assets[0];
    expect(evidence(asset, "capacity")).toEqual({
      source: "Z1",
      status: "measured",
    });
    expect(intakeSummary(site)).toMatchObject({
      percent: 42,
      documented: 3,
      confirmed: 2,
      examples: 4,
    });
    expect(evidence({ ...asset, capacity: 350 }, "capacity")).toEqual({
      status: "unknown",
    });
    expect(pruneEvidence(site)).toBe(site);
    const redacted = pruneEvidence({
      ...site,
      assets: [{ ...asset, capacity: 350 }],
    });
    expect(JSON.stringify(redacted)).not.toContain("Z1");
    expect(redacted.assets[0].provenance?.name?.status).toBe("verified");
    expect(initial.assets[0].capacity).toBe(500);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    expect(() =>
      parseProject(JSON.stringify(site).replace('"measured"', '"forged"')),
    ).toThrow(/Data source/);
  });
  it("keeps recipe references and evidence after material edits, except for unit changes", () => {
    const site = withExampleSources(exampleSite());
    const before = site.products[0].steps[0].inputs[0];
    const material = site.materials!.find(
      (item) => item.id === before.materialId,
    )!;
    const updated = updateRow(site, material, {
      name: { text: "Raw material 01", status: "verified" },
      quantity: { text: "12", status: "measured" },
    });
    const next = updated.materials!.find(
      (item) => item.id === before.materialId,
    )!;
    expect(updated.products[0].steps[0].inputs[0]).toEqual({
      ...before,
      name: "Raw material 01",
    });
    expect(quality(next).confirmed).toBe(2);
    expect(quality({ ...next, unit: "t" }).confirmed).toBe(1);
    expect(quality({ ...next, outtime: undefined }).total).toBe(7);
  });
  it("reports missing setup and gaps for disconnected equipment, invalid routes and shifts", () => {
    expect(intakeSummary(emptySite())).toMatchObject({
      percent: 0,
      total: 0,
      issues: 3,
    });
    const site = weekExample();
    expect(intakeSummary(site).routes).toBeGreaterThan(0);
    site.assets.push({ ...createAsset("mixer", []), name: "New" });
    site.people = [];
    site.products.forEach((p) => {
      p.flows = [];
      p.links.forEach((l) => {
        l.pairs = [];
      });
    });
    site.products[0].steps[0].phases = [];
    const { summary, findings } = checkIntake(site);
    expect(summary.routes).toBe(0);
    expect(findings.map((f) => f.label)).toEqual(
      expect.arrayContaining([
        "New",
        "Early shift",
        "Late shift",
        "Night shift",
      ]),
    );
    expect(findings.some((f) => f.message.includes("equipment pair"))).toBe(
      true,
    );
    expect(findings.some((f) => f.message.includes("phases"))).toBe(true);
  });
});

describe("Table preview", () => {
  it("imports examples, preserves unchanged values and IDs on repeat, applies sparse updates by name", () => {
    const site = exampleSite();
    const rows = csvRows(template("asset"));
    const preview = prepareImport(site, "asset", rows);
    expect(preview.errors).toEqual([]);
    expect(preview.lines[0].status).toBe("New");
    const next = preview.next!;
    const inserted = next.assets.at(-1)!;
    expect(inserted.capacity).toBe(350);
    expect(site.assets.length + 1).toBe(next.assets.length);
    expect(prepareImport(next, "asset", rows).lines[0].status).toBe(
      "Unchanged",
    );
    const patch = prepareImport(next, "asset", [
      rows[0],
      {
        line: 2,
        cells: [
          "Mixer",
          "M-101",
          "355.5",
          "",
          "",
          "",
          "",
          "",
          "Measured",
          "Q1",
        ],
      },
    ]);
    expect(patch.lines[0].status).toBe("Updated");
    const after = patch.next!.assets.at(-1)!;
    expect(after).toMatchObject({
      id: inserted.id,
      capacity: 355.5,
      crew: inserted.crew,
    });
    expect(evidence(after, "capacity")).toEqual({
      status: "measured",
      source: "Q1",
    });
    expect(evidence(after, "crew").status).toBe("example");
  });
  it("supports separators, quoted fields and decimal commas", () => {
    const rows = csvRows(
      template("material")
        .replace("Resin X", '"A; ""B"""')
        .replace(";80;", ";80,25;"),
    );
    const preview = prepareImport(emptySite(), "material", rows);
    expect(preview.errors).toEqual([]);
    expect(preview.next?.materials?.[0]).toMatchObject({
      name: 'A; "B"',
      quantity: 80.25,
    });
    expect(csvRows('Name,Text\r\nA,"Part 1\nPart 2"\r\nB,C').at(-1)).toEqual({
      line: 4,
      cells: ["B", "C"],
    });
    expect(() => csvRows('a,"b')).toThrow(/Quotation marks/);
  });
  it("rejects ambiguous records, invalid numbers and out-of-bounds positions atomically", () => {
    const [header, data] = csvRows(template("asset"));
    const rows = [
      header,
      data,
      { line: 3, cells: ["Mixer", "m-101"] },
      { line: 4, cells: ["Mixer", "New", "350", "1.5"] },
      { line: 5, cells: ["Mixer", "New2", "10", "2", "800", "0", "5", "5"] },
      { line: 6, cells: ["Mixer", "=SUM(A1:A5)"] },
    ];
    const preview = prepareImport(emptySite(), "asset", rows);
    expect(preview.next).toBeUndefined();
    expect(preview.errors).toHaveLength(4);
    expect(preview.errors.join(" ")).toMatch(
      /twice.*People.*boundary.*formula symbols/,
    );
    expect(() => prepareImport(emptySite(), "material", rows)).toThrow(
      /template/,
    );
    expect(() => csvRows("A\n".repeat(502))).toThrow(/500/);
  });
  it("bounds and validates workbooks before parsing XML", async () => {
    await expect(readRows({ size: 2_000_001 } as File)).rejects.toThrow(/2 MB/);
    await expect(
      sheetRows(zipSync({ "xl/workbook.xml": new Uint8Array(8_000_001) })),
    ).rejects.toThrow(/too large/);
    await expect(
      sheetRows(zipSync({ "xl/connections.xml": new Uint8Array(2) })),
    ).rejects.toThrow(/external/);
    await expect(
      sheetRows(zipSync({ "xl/workbook.xml": strToU8("<!DOCTYPE workbook>") })),
    ).rejects.toThrow(/XML/);
  });
});
