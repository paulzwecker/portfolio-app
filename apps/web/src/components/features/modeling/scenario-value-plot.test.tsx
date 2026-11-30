import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { ScenarioValuePlot } from "./scenario-value-plot";

describe("Scenario fair value plot", () => {
  it("uses one value scale and shows a separately dated listing close", () => {
    const html = renderToStaticMarkup(
      <ScenarioValuePlot
        currency="EUR"
        cases={[
          { scenario: "BEAR", value: "20", probability: "0.2" },
          { scenario: "BASE", value: "30", probability: "0.6" },
          { scenario: "BULL", value: "40", probability: "0.2" },
        ]}
        close="35"
        closeDate="2026-11-27"
        selected="BASE"
        onSelect={() => {}}
      />,
    );
    expect(html).toContain("left:5%");
    expect(html).toContain("left:50%");
    expect(html).toContain("left:95%");
    expect(html).toContain("left:72.5%");
    expect(html).toContain("Price at acceptance");
    expect(html).toContain('aria-pressed="true"');
  });
  it("centers a single value without placing a missing scenario or an undated quote at zero", () => {
    const html = renderToStaticMarkup(
      <ScenarioValuePlot
        currency="USD"
        cases={[
          { scenario: "BEAR", value: null, probability: null },
          { scenario: "BASE", value: "0", probability: "1" },
        ]}
        close="10"
        closeDate={null}
        selected="BASE"
        onSelect={() => {}}
      />,
    );
    expect(html.match(/style="left:50%"/g)).toHaveLength(1);
    expect(html).toContain("fair value unavailable");
    expect(html).not.toContain("Price at acceptance");
    expect(html).not.toContain("NaN");
  });
});
