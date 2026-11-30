# Investor agents in Portfolio Research

## What does the share price require?

Open a company, choose **Valuation**, select its accepted model and open **What’s priced in?**. Choose **Analyze current price**. Start with Adyen to compare the growth or margin implied by its listing price with the assumptions you accepted. A result belongs to one listing, currency, method, model revision and dated price. The chart shows the accepted and implied first-year values. Open a driver to see its tested range and the years it changes.

Each calculation varies one base-case input. Revenue growth changes in year one and flows through later revenue. Margin changes in parallel across explicit forecast years, or in year one when the UFCF model derives its terminal fade from later years. Scenario probabilities, other assumptions and the method’s terminal policy remain fixed. The native engine must reproduce the required return at the observed price. Several different combinations could explain the same market price. A result outside the tested range is shown with its reason.

Enterprise UFCF models use the accepted model’s enterprise hurdle. Owner cash flow models use a 15% shareholder hurdle. The panel groups issuer actuals, management guidance and analyst estimates by source. A numeric difference requires the matching revision, annual period end, metric, measurement basis and units. For example, an Adyen processed-volume outlook can inform a review while supplying no comparable revenue-growth percentage. An unsupported model or a missing eligible quote has an explicit status.

## Where do holdings depend on the same thing?

Open **Portfolio → Risk**. Under **Shared exposures**, choose **Review portfolio exposure**. The first four channels cover AI infrastructure demand, semiconductor capacity investment, merchant payment volume and travel demand. For the semiconductor pilot, expand a theme and inspect the specific passage for each issuer. Two holdings in the same sector can depend on different things.

The analyst checks positive holdings in the current complete snapshot. It uses reviewed conditions bound to their model and retained issuer passages, including eligible SEC primary documents with matching archive identity and verified uncompressed SHA-256. The review is bounded to recent disclosures. Each shared theme needs evidence for at least two distinct companies. Open the coverage list for companies searched, inconclusive passages, unavailable sources and standalone holdings without issuer look-through. An issuer’s description and an investor-reviewed condition have distinct labels.

The displayed weight is the sum of participating positions as a share of the portfolio. It measures the size of holdings with a shared dependency. It does not estimate a loss or how much each company earns from that activity. The same holding can appear in several themes. Missing prices or FX can leave a supported theme without a numeric weight.

## How updates run

The first reviewer-initiated run enrolls that model or portfolio for updates. Opening a panel reads saved results. The existing API process rechecks enrolled subjects when stored inputs change, including accepted revisions, prices, holdings, evidence and filings. Each subject has a separate transaction and concurrency lock. An unchanged result reuses its receipt. A change appends a dated result labelled with its trigger. The prior finding and source information remain available for comparison.

While serving, the API checks for input changes every minute, processes up to four subjects per check and reconciles each subject periodically. A suspended API catches up on wake. On sleeping hosts, setting the existing GitHub variable `PORTFOLIO_API_BASE_URL` to the HTTPS API origin at repository level also allows the existing holdings-close and SEC workflows to wake it after collection. This optional liveness request carries no credential. The worker uses the existing stored inputs and does not invoke another collector. `INVESTOR_AGENT_REFRESH_ENABLED=false` pauses automatic analysis. On-demand analysis remains available to authenticated reviewers.

## Release and readback

Follow the [guarded migration sequence](deployment-and-migrations.md) before deploying the API and web revision. The application database role needs its existing read access to models, valuation inputs, holdings and retained evidence, plus `SELECT, INSERT` on `public.investor_agent_runs`. Manual runs use the existing server-side reviewer credential. Verify one manual run through each production view, inspect the cited evidence and confirm a second unchanged run reuses its receipt. After a relevant source update, read the new input-change receipt and compare the prior result. Only those production readbacks establish operation on live data.
