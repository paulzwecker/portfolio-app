# Quarterly operating KPI pilot

The external analyst selected four Booking metrics and three Uber metrics for the
first three quarters of 2026. Definitions, disclosure labels and the modeling
question each metric answers are in the [tracking plan](../apps/api/src/portfolio_api/operating_kpi_pilot.json).
The producer emits the existing source evidence contract. Accepted observations
appear in Company → Operating drivers and in the scoped company agent context.

| Issuer and reported metric | Q1 2026 | Q2 2026 | Q3 2026 |
| --- | ---: | ---: | ---: |
| Booking room nights, millions | 338 | 325 | 345 |
| Booking flight tickets, millions | 21 | 17 | 21 |
| Booking total gross bookings, USD millions | 53,758 | 50,957 | 54,461 |
| Booking merchant gross bookings, USD millions | 38,736 | 36,996 | 40,712 |
| Uber platform trips, millions | 3,643 | 3,867 | 4,061 |
| Uber gross bookings, USD millions | 53,720 | 58,022 | 59,819 |
| Uber monthly active platform consumers, millions | 199 | 208 | 215 |

Booking reports rounded volumes. Q1 uses the label “Airline tickets” for the
series labeled “Flight tickets” in Q2 and Q3. The values above come from the
three-month columns in MD&A.
[Q1 filing](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000025/bkng-20260331.htm) · [Q2 filing](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000037/bkng-20260630.htm) · [Q3 filing](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000045/bkng-20260930.htm)

Uber's platform trips include completed Mobility rides and Delivery orders.
MAPCs average three monthly unique consumer counts. This supports a frequency
check of quarterly trips divided by three times MAPCs. Booking's merchant mix
can likewise be calculated from merchant bookings divided by total bookings.
These calculations use rounded inputs. Autonomous passenger rides remain an
open research question across the three releases. Only a comparable worldwide
quarterly count qualifies for that series.
[Q1 release](https://investor.uber.com/news-events/news/press-release-details/2026/Uber-Announces-Results-for-First-Quarter-2026/default.aspx) · [Q2 release](https://investor.uber.com/news-events/news/press-release-details/2026/Uber-Announces-Results-for-Second-Quarter-2026/default.aspx) · [Q3 release](https://investor.uber.com/news-events/news/press-release-details/2026/Uber-Announces-Results-for-Third-Quarter-2026/default.aspx)

## Quarterly assignment for the analyst LLM

1. Read the scoped company's existing metric definitions, observations and tracking
   plan. Inspect the new primary disclosure, including the definitions and period
   headers. Use the open research questions when looking for new disclosures.
2. Pick operating metrics that explain a material modeling assumption. For each
   selection, state the economic question, source table and row, period, scope,
   unit, scale and aggregation. Reuse a key across wording changes only when its
   economics and measurement basis still match. Document a label alias for that
   source. Propose a separate definition for a changed basis and preserve history.
3. Add the new disclosure to the plan. When an issuer omits a tracked series,
   record the gap and the source checked. Never substitute a year-to-date value,
   management target, weekly run rate or another company's count. A new source
   layout needs a verified reader before it can create evidence.
4. Produce the evidence pack and compare it with the scoped context. Submit new
   definitions first and refresh the context after review. Exact matches drop
   out, and conflicting accepted observations require explicit correction review.
   A change in a KPI can justify a separate model-assumption review.

## Generate and review a quarter

With the API environment active, this example downloads the allowlisted Uber
source and generates a pack for the existing proposal workflow. Booking uses
the configured SEC contact in `SEC_USER_AGENT`. A previously retained official
HTML file can be supplied with `--source-html`. Set `authored_at` to the actual
analysis timestamp and retain it when replaying that analysis.

```sh
python -m portfolio_api.operating_kpi_pilot UBER 2026-09-30 \
  --authored-at "$authored_at" --output "$pack"
python -m portfolio_api.data_universe_proposal_handoff \
  --api-base-url "$api" --company-id "$company_id" --source-pack "$pack" \
  --output "$review"
```

The handoff defaults to a read-only comparison. Existing proposal and reviewer
roles govern submission and acceptance. The pilot uses the existing external
analyst workflow and has no recurring trigger.

[Additional issuer coverage, sources and quarterly values](quarterly-kpi-coverage.md).

For future quarters, the [analyst registration and review workflow](quarterly-analyst-review.md) accepts a new disclosure at runtime and verifies it before submitting an inbox candidate.
