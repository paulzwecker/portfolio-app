import { visitorResearch } from "./visitor-research.mjs";
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import path from "node:path";
import {
  modelId,
  malformedModelId,
  revisionId,
  sensitivityFixture,
} from "./dcf-sensitivity.mjs";

const directory = process.env.E2E_TLS_DIRECTORY;
const token = process.env.API_ACCESS_TOKEN;
const port = process.env.E2E_FIXTURE_API_PORT;
if (
  process.env.E2E_MANAGED_PRODUCTION_SERVER !== "1" ||
  !directory ||
  !token ||
  !port ||
  !/^\d{4,5}$/.test(port)
)
  throw new Error("Start this synthetic fixture with --managed-production.");

const server = createServer(
  {
    key: readFileSync(path.join(directory, "server.key")),
    cert: readFileSync(path.join(directory, "server.pem")),
  },
  (request, response) => {
    const url = new URL(request.url ?? "/", `https://127.0.0.1:${port}`);
    response.setHeader("content-type", "application/json");
    response.setHeader("cache-control", "no-store");
    const reply = (status, body) => {
      response.writeHead(status);
      response.end(JSON.stringify(body));
    };
    if (request.method !== "GET")
      return reply(405, { detail: "Read-only synthetic fixture" });
    if (url.pathname === "/health/live") return reply(200, { status: "ok" });
    if (
      request.headers["x-api-access-token"] !== token ||
      request.headers.authorization
    )
      return reply(401, {
        detail: "Synthetic backend authentication required",
      });
    if (url.pathname === "/v1/visitor/portfolio" && !url.search)
      return reply(200, {
        market_date: "2026-12-18",
        holdings: [
          {
            ticker: "SUN",
            name: "Sunrise Manufacturing",
            weight_percent: "18.76",
          },
          {
            ticker: "MKT",
            name: "Example Global Equity Index ETF",
            weight_percent: "9.83",
          },
          { ticker: "BIO", name: "Example Biotech", weight_percent: "6.15" },
        ],
      });
    if (!url.search && url.pathname.startsWith("/v1/visitor/portfolio/")) {
      const path = url.pathname.slice("/v1/visitor/portfolio/".length);
      const research = visitorResearch(path);
      if (research) return reply(200, research);
      const holdings = [
        {
          ticker: "SUN",
          name: "Sunrise Manufacturing",
          weight_percent: "18.76",
        },
        {
          ticker: "MKT",
          name: "Example Global Equity Index ETF",
          weight_percent: "9.83",
        },
        { ticker: "BIO", name: "Example Biotech", weight_percent: "6.15" },
        { ticker: "ITS", name: "Ithaca Systems", weight_percent: "6.01" },
        { ticker: "BLA", name: "Blue Lake Automation", weight_percent: "5.87" },
        { ticker: "ORA", name: "Orange Grove Retail", weight_percent: "4.91" },
      ];
      if (path === "summary")
        return reply(200, {
          market_date: "2026-12-18",
          holdings,
          allocations: holdings.map((item, i) => ({
            name: item.name,
            weight: item.weight_percent,
            target: i === 0 ? "16.00" : null,
            gap: i === 0 ? "-2.76" : null,
          })),
          cash: {
            name: "Cash",
            weight: "48.47",
            target: "16.00",
            gap: "-32.47",
          },
          top_five: "46.62",
          strategy: {
            effective: "2026-08-15",
            required_return: "15.00",
            max_position: "20.00",
          },
          country: [
            {
              label: "United States",
              weight: "81.26",
              tickers: ["SUN", "BIO", "ITS", "BLA", "ORA"],
            },
          ],
          technology: [
            {
              label: "Industrial automation",
              weight: "26.31",
              tickers: ["SUN", "BLA"],
            },
          ],
        });
      if (path === "performance") {
        const values = [
          0, 1.2, 0.3, 1.1, 2.4, 1.7, 3.8, 4.2, 3.1, 1.8, 2.5, 4.6, 4.2, 4.7,
          5.3, 7.2, 6.6, 6.1, 6.6, 6.2, 7.9, 8.2, 7.7, 8.4, 8.1, 7.7, 7.8, 9.3,
          9.8, 10.2,
        ];
        return reply(200, {
          periods: ["Month"].map((period) => ({
            period,
            start: "2026-11-19",
            end: "2026-12-18",
            total_return: "10.20",
            annualized_irr: null,
            drawdown: "-2.30",
            benchmark: "6.91",
            points: values.map((p, i) => [
              new Date(Date.UTC(2026, 10, 19 + i)).toISOString().slice(0, 10),
              p.toFixed(2),
              Math.min(0, p - Math.max(...values.slice(0, i + 1))).toFixed(2),
            ]),
          })),
        });
      }
      if (path.startsWith("calendar/")) {
        const month = path.slice(9);
        return reply(200, {
          month,
          events: [
            {
              day: month + "-03",
              name: "Sunrise Manufacturing",
              ticker: "SUN",
              expected: false,
              period_end: null,
              form: "10-Q",
            },
            {
              day: month + "-28",
              name: "Example Biotech",
              ticker: "BIO",
              expected: true,
              period_end: null,
              form: "Results",
            },
          ],
        });
      }
      if (path.startsWith("risk/"))
        return reply(200, {
          window: path.slice(5),
          through: "2026-12-18",
          portfolio: {
            name: "Portfolio",
            ticker: null,
            annual_return: "12.40",
            volatility: "21.62",
          },
          benchmark: {
            name: "SPYY benchmark",
            ticker: "SPYY",
            annual_return: "11.01",
            volatility: "15.71",
          },
          holdings: holdings.map(({ name, ticker }) => ({
            name,
            ticker,
            annual_return: "11.34",
            volatility: "24.20",
          })),
        });
      if (path === "review")
        return reply(200, {
          items: [
            {
              name: "Sunrise Manufacturing",
              published: "2026-11-29",
              status: "In review",
            },
            {
              name: "Example Biotech",
              published: "2026-11-27",
              status: "Keep",
            },
          ],
        });
      if (path === "transactions")
        return reply(200, {
          items: [
            { month: "2026-12", kind: "BUY", share: "25.00" },
            { month: "2026-12", kind: "DIVIDEND", share: "75.00" },
          ],
        });
    }
    if (url.pathname === `/v1/financial-models/${modelId}/sensitivity`) {
      if (url.searchParams.get("base_revision_id") !== revisionId)
        return reply(409, { detail: "Synthetic revision changed" });
      return reply(200, sensitivityFixture());
    }
    if (
      url.pathname === `/v1/financial-models/${malformedModelId}/sensitivity`
    ) {
      const malformed = sensitivityFixture();
      malformed.model_id = malformedModelId;
      malformed.cells.pop();
      return reply(200, malformed);
    }
    return reply(404, { detail: "Unknown synthetic read" });
  },
);
server.listen(Number(port), "127.0.0.1");
