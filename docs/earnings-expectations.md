# Review a holding before and after earnings

Open **Portfolio → Models**, choose the holding and open **Reviews** in its valuation workspace. Select the listing and accepted revision whose assumptions you want to review.

## Before the release

1. Find the reporting period and announcement date on the issuer's public calendar. Save the calendar link. Use a fresh date from the issuer if it reschedules.
2. Choose the dated consensus, individual analyst estimates and management guidance you want to preserve. For a missing estimate, record the metric, fiscal period, source checked and reason. Keep the lower and upper ends of guidance identifiable.
3. Supply the exact first forecast year end and its source when the model documentation establishes it. Without that anchor you can still compare source figures and review the result, but the app cannot propose replacing a specific annual model field.
4. Save the expectations. Open the receipt to inspect the frozen accepted assumptions, source values, fiscal and accounting bases, prior reported figures, and checked gaps. A fresh forecast or interim result can produce a second receipt. Each receipt preserves what the investor knew at that time.

PostgreSQL records capture time. A new receipt requires a current accepted revision and must precede the release day in UTC. An already known release or actual for the event also closes the capture window. Exact replay returns the original receipt. A source discrepancy remains visible for investigation.

## Confirm a review and identify Y1

Open **Discuss assumptions** for a published assessment. With no changed assumptions, choose **Confirm review**. Read the suggested reason and next check, edit either if needed and select **Confirm & save**. If there is no suitable reason, enter one. **Edit full assessment** opens the editor for additional detail. The decision retains the accepted revision and strategy version. A model change still requires a proposal, a full argument and a separate decision.

**Year 1 → Matched** shows the fiscal year immediately after the model's base year. For a DCF, a unique exact match to the annual revenue in the same currency, filed by the revision date, and two full fiscal years with consistent month ends support the match. The model's creation date, import date and current quarter cannot determine Y1. Check the linked report or correct the year before saving. Saving the review records the match for the reviewed revision. A later report cannot move an existing link. A match leaves revenue comparability unverified.

**Year 1 → Link fiscal year** records which full year the accepted model forecasts. Check the issuer's year label, annual period end, HTTPS source and location in that source. The quarter under discussion can end on a different date. Guidance may prefill a suggestion. Only a confirmed link or an existing sourced receipt establishes the annual end. An existing receipt can be completed with its fiscal label. A conflict prevents comparison. The year stays tied to that revision across reviews.

Only check the revenue box if the projection uses the same definition as reported consolidated revenue. You can reopen Year 1 and verify this later. The confirmation time determines eligibility. The panel compares the accepted Base projection with an eligible annual result and displays the difference and source. A link or verification made after year end can document the period but cannot earn a historical score. Earlier receipts and model values stay intact. See [forecast accuracy](forecast-accuracy.md) for coverage.

## After the release

Open the issuer document in **Reviews**, then compare the published result with the dated expectation. A result may appear ahead of its numerical evidence. The comparison checks the event, listing, fiscal period, source publication, currency or share unit, and accounting basis. A like-for-like source comparison can be useful even when it cannot be mapped to a model assumption.

| Review outcome | What the investor records                                                                            | What happens next                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Keep           | Why the accepted assumption still holds and which observation would change that judgment             | The earnings inbox shows the rationale and trigger                                                             |
| Revise         | A supported replacement for one comparable assumption, its source and the trigger for another review | A separate proposal previews valuation and return at the same price. The reviewer can then accept or reject it |
| Wait           | The missing evidence and what would resolve it, optionally with a follow-up date                     | The decision can reopen when the evidence arrives. Its earlier receipt remains available                       |

Alternative issuer and SEC links for the same economic result share a decision history. A changed model revision, a superseded receipt or an unresolved linked proposal requires refreshing the review before continuing.

| Pilot   | Evidence to inspect                                                                                   | Decision rule                                                                                                                                           |
| ------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Booking | The published release, dated driver expectation, accepted annual assumption and original source       | Test a comparable actual against the dated expectation. Preserve a visible gap when no prospective record exists                                        |
| Adyen   | Processed volume, the issuer's net revenue and growth guidance, and the provider's revenue definition | Check the revenue definition and constant-currency basis before drawing a conclusion about the annual model                                             |
| ASML    | Annual and Q4 consensus, reported nine-month net sales and issuer guidance                            | Check whether nine-month sales plus the Q4 consensus reconcile to the annual consensus. An implied quarter is an arithmetic cross-check                 |
| dLocal  | The reported diluted share basis, fiscal period and the owner cash flow model's annual share count    | Quarterly weighted-average shares require a documented bridge to the annual assumption. A supported revision previews its effect on per-share cash flow |

## Production rollout

- This change adds two append-only tables at revision `f8194e6c2ad0`. The existing attestation covers `4c9adf7e1632`. Use the [guarded migration procedure](deployment-and-migrations.md#schema-aware-release-check) with a fresh, independently verified, populated recovery point on the approved target. Verify the new revision, both empty tables and prior inventory before promoting the attestation.
- Dispatch **Reviewed earnings expectations migration** on main with the reviewed commit SHA, fresh recovery branch and direct recovery endpoint. The applying run saves its prior inventory fingerprint. If verification needs a retry after the schema advanced, use that fingerprint for readback. An already-current schema check on its own cannot prove which prior rows existed.
- Release the API and web client against the verified schema. Confirm readiness, access to the selected listing and capture readback. The signed-in reviewer records a decision. The existing model-proposal review governs acceptance.
- The existing **Held issuer earnings releases** workflow gains an optional expectations job. The operation `scheduled_earnings_expectations` in [the write-target policy](../apps/api/src/portfolio_api/database_write_target.py) lists its required privileges. It reads the latest complete snapshot and current models and can insert source documents and captures. Configure its existing restricted connection and target-verification secrets using the workflow. The separate morning evidence worker keeps its existing role.
- Activate `EARNINGS_EXPECTATION_CAPTURES_ENABLED` for that workflow after readback. The first supervised run should reuse an identical manual receipt, recognize a known early release, or report the missing forecast or calendar. Confirm the next genuinely scheduled run in Actions and read its result back from the database.
- Disabling the expectations job pauses future captures. A populated capture table requires reviewed recovery before any schema downgrade.
