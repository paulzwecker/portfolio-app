# What has to be true for a model to hold?

From an accepted valuation, choose **Read model reasoning** or open **Narrative**. The explanation starts with the accepted revision's rationale and recorded sources. A native DCF shows its opening figures, the selected scenario's rationale and operating forecast, and the inputs that govern the cash-flow tail. Numbers come from that model revision. Open **Compare with the market** to review market-implied assumptions or test a linked forecast input in **What-if**.

Use one condition for one assumption you would reconsider if the evidence changed. Give the condition a falsifiable statement, choose the exact scenario and input, and cite the disclosure or other public evidence that led to the judgment. The link belongs to this model, including its listing, method and accepted revision. A condition reviewed on an earlier model revision shows its original reviewed value alongside the current input. Review the condition when new results, guidance or company updates affect its evidence.

For example, an investor might link _customers moving more of their payment volume to this platform_ to an annual processed-volume projection. A quarterly release may support that explanation, challenge it, or cover a different merchant cohort. Record the period, definition and evidence locator before comparing the two. A single quarter can raise a review question even when it cannot supply a replacement annual assumption. This example is illustrative.

## How to review a change

| What changed                                       | What to inspect                                                                  | How to resolve it                                                                                                   |
| -------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| The accepted assumption moved                      | The value when the condition was reviewed, the current value and their units     | Revisit the source. Keep or revise the explanation and its falsification test.                                      |
| A source changed the investment case               | The claim, its supporting or contrary evidence, and the model input it underpins | Keep the input with a rationale, prepare a sourced model change for review, or leave the question open.             |
| A line disappeared or the evidence is incomparable | The original revision, measurement basis, scenario and period                    | Keep the original link visible as unresolved. Choose an appropriate input only after reviewing the new model.       |
| The model has no reviewed conditions               | Its material assumptions and the issuer's latest primary disclosure              | Start with one consequential dependency. A model value alone is insufficient evidence for the business explanation. |

A narrative condition describes an investment judgment. It can be supported, weakened or left unresolved by a new fact. The displayed change in a linked input does not attribute a change in fair value to the condition. To quantify an impact, use the existing valuation preview on a separately proposed model revision.

## Review a proposal from the morning report

In the selected model’s **Narrative** tab, choose **Review agent proposal**. Load the proposal’s JSON file or paste the object from the private report. Choose **Preview proposal** to see the business claim, its sources, the event that would challenge it and the exact scenario input at stake. Compare it with the existing condition and inspect any contrary evidence. Choose **Accept proposal** to publish that condition when you agree. Close the preview to leave it pending. If the accepted model or the condition has changed, obtain a proposal based on the new revision. A separate model proposal is needed to change any forecast number.

## Evidence and agent work

Open the original source. Record its publisher, publication date, fiscal period or event, URL or canonical document ID, and a short section or page locator. Keep reported facts, management expectations, analyst estimates and the investor's inference identifiable. Preserve counterevidence and the reason a condition is still unresolved.

The research queue and agent work feeds use accepted research and model history. The thesis agent reviews the narrative when an assumption changes. The model agent reviews the assumption when a linked thesis changes. Use the existing source and proposal channels below. A sourced proposal may conclude that the model should stay as it is.

- [Thesis revisions and evidence](investment-thesis.md)
- [Agent work delivery and acknowledgments](research-agent-operations.md)
- [Research and model proposal review](research-to-model.md)
- [Scheduled evidence collection](scheduled-model-input-evidence.md)

For a proposal, read `GET /v1/financial-models/{model_id}/narrative` and choose an entry from `assumptions`. Use the returned model and security IDs, the accepted `revision_id`, and that entry’s exact `scenario`, `forecast_year` and `field`. The [existing thesis contract](investment-thesis.md) carries one condition per stream. Use `model-narrative:{model_id}:{claim_key}` for its `stream_key`. Include a `CONTEXT` citation with `external_identifier` equal to `model-assumption:{revision_id}:{scenario}:{forecast_year}:{field}` and at least one separate independent citation with a locator. A forecast year of zero identifies an assumption that applies to the whole scenario. Reuse an existing stream and its current `supersedes_revision_id` when the same condition is reviewed again.

A signed-in portfolio reviewer saves a condition through `POST /v1/financial-models/{model_id}/narrative`. The web server supplies the existing reviewer credential. The API binds the authenticated reviewer, the model in the path, the accepted model revision and the preceding thesis revision before appending the review. The feature uses the existing thesis tables. Deploy the API and web changes together under the repository’s current schema and release checks.

Use the original work identity on retries. Check for an existing pending proposal before submitting another. If the accepted thesis or model revision changes during review, read the new revision and reassess the evidence. Approved revisions retain their earlier sources and values.
