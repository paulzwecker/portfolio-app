import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { portfolioFixture } from "../../../../e2e/fixtures/portfolio";
import { PortfolioSnapshotCard } from "./portfolio-snapshot-card";

it("shows a cash quota alongside the three largest security exposures", () => {
  const overview = portfolioFixture();
  const html = renderToStaticMarkup(
    <PortfolioSnapshotCard overview={overview} allocationHref="#allocation" />,
  );

  expect(html).toContain('aria-label="Portfolio allocation"');
  expect(html.match(/data-allocation-segment=/g)).toHaveLength(24);
  expect(html).toContain(
    'aria-label="Fixture issuer 02, €92.00, 4.07% of portfolio"',
  );
  expect(html).toContain('aria-label="USD cash, €92.00, 4.07% of portfolio"');
  expect(html).toContain("Cash quota");
  expect(html).toContain(">6.28%</dd>");
  expect(html).toContain('href="#allocation"');
  const top = html.split("<ul")[1].split("</ul>")[0];
  expect(top.match(/<li/g)).toHaveLength(3);
  expect(top).not.toContain(" cash");
});

it("leaves cash quota unavailable when a recorded currency has no valued weight", () => {
  const overview = portfolioFixture();
  overview.cash_valuations[1].portfolio_weight = null;
  const html = renderToStaticMarkup(
    <PortfolioSnapshotCard overview={overview} />,
  );

  expect(html).not.toContain('aria-label="Portfolio allocation"');
  expect(html).toContain("Available exposures");
  expect(html).toContain(">Unavailable</dd>");
});
