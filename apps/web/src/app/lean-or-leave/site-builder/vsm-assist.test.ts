import { afterEach, describe, expect, it, vi } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { reviewVsm, vsmExample } from "./vsm-draft";
import {
  emptyVsmContext,
  requestVsm,
  vsmContext,
  prepareVsmImage,
} from "./vsm-assist";

afterEach(() => vi.unstubAllGlobals());

describe("Private VSM assistant", () => {
  it("selects only the requested catalogue labels and refreshes them from the current product", () => {
    const { site } = baselineV7Study();
    site.people[0].name = "Private operator";
    site.name = "Private plant";
    site.workflows![0].graph.blocks[0].mapSource = "Private evidence";
    const product = site.products.find((p) => p.id === "h1-a-c")!;
    const context = vsmContext(site, product);
    expect(context.product).toBe(product.name);
    expect(context.materials).toContain("Hardener H1");
    expect(context.materials).not.toContain("Hardener H2");
    expect(context.equipment.length).toBeGreaterThan(0);
    expect(context.locations.length).toBeGreaterThan(0);
    expect(JSON.stringify(context)).not.toContain("Private");
    site.materials!.find((m) => m.id === "agent-h1")!.name = "Revised H1";
    expect(vsmContext(site, product).materials).toContain("Revised H1");
    expect(vsmContext(site).materials).toContain("Hardener H2");
  });
  it("keeps all submitted evidence visible and can turn a revised proposal into a runnable group", async () => {
    const { site } = baselineV7Study();
    const draft = JSON.parse(vsmExample);
    delete draft.steps[1].minutes;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ draft }))
      .mockResolvedValueOnce(Response.json({ draft: JSON.parse(vsmExample) }));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    const input = { notes: "Inspect a delivery", context: emptyVsmContext };
    const raw = await requestVsm(input, signal);
    expect(reviewVsm(raw, site).graph).toBeUndefined();
    const final = await requestVsm(
      {
        ...input,
        previous: raw,
        notes: input.notes + "\nReceiving takes 5 min",
      },
      signal,
    );
    const proposal = reviewVsm(final, site);
    expect(proposal.steps).toHaveLength(5);
    expect(proposal.links).toHaveLength(4);
    expect(proposal.links.at(-1)).toMatchObject({
      from: "Laboratory check",
      to: "Quarantine lot",
      when: "fail",
      source: "Example · rejected",
    });
    expect(proposal.graph).toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual(input);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).previous).toBe(
      raw,
    );
  });
  it("never displays returned error bodies or automatically repeats a model request", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ detail: "private input" }, { status: 429 }),
      )
      .mockResolvedValueOnce(new Response("not JSON"));
    vi.stubGlobal("fetch", fetcher);
    const send = () =>
      requestVsm(
        { notes: "Notes", context: emptyVsmContext },
        new AbortController().signal,
      );
    await expect(send()).rejects.toThrow("A draft is still running.");
    await expect(send()).rejects.toThrow("No usable draft");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("checks input before decoding", async () => {
    await expect(
      prepareVsmImage(new File(["<svg/>"], "map.jpg", { type: "image/jpeg" })),
    ).rejects.toThrow("PNG");
    await expect(
      prepareVsmImage(
        new File([new Uint8Array(12 * 1024 * 1024 + 1)], "map.png", {
          type: "image/png",
        }),
      ),
    ).rejects.toThrow("12 MB");
  });
});
