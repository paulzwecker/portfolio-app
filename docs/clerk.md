# Personal Universe accounts

[App Hub](architecture/personal-universe.md#web-routing) · [Clerk on Next.js](https://clerk.com/docs/nextjs/getting-started/quickstart) · [Clerk environments](https://clerk.com/docs/guides/development/managing-environments) · [Session verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification)

## Current access

The hub and public introductions remain open. The [visitor route](#visitor-view) shows the portfolio information the owner has explicitly shared. With Clerk enabled, anyone the instance admits can sign in or register. The existing private workspace has one explicitly configured owner. Signing up first, choosing a display name or supplying an email address cannot claim that workspace.

| Visitor                         | Open a private app                              | Call its web API                               |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| Guest                           | Sign in and return to the requested app         | 401                                            |
| Signed in, no matching owner ID | Private workspace notice with account menu      | 403                                            |
| Verified owner                  | Portfolio Research, Blattwerk and Lean or Leave | Existing per-operation permissions still apply |

Account registration creates no portfolio rows and does not publish private content. Blattwerk photos and saves for Lean or Leave still live in the browser profile. Signing out closes the app but leaves those stores on the device. Use separate browser profiles on shared devices. A later migration will support opt-in import, private per-user storage and other shared read views.

## Visitor view

Anyone can open `/portfolio/visitor` without signing in. The route lives outside the owner access guard. Both routes use the same workspace shell, navigation, portfolio screen and section components. Read-only adapters supply published values and links. Only the private route can load owner data and enable edits. A signed-in owner sees the same read-only information as any guest. The workspace links to the corresponding visitor tab. Private portfolio routes, operations, research endpoints, plants and the simulation still require their existing permissions.

The default is private. Verify the owner's binding and the intended public information before each step. These settings belong only on the production API. No new Vercel credentials or data migrations are needed.

1. With approval for basic sharing, set `PORTFOLIO_VISITOR_ID` to the verified owner portfolio UUID. This publishes names, tickers, rounded weights and the latest market date for positive holdings including ETFs. Total weight includes cash. Holdings change as the owner updates the portfolio.
2. With separate approval for expanded sharing, also set `PORTFOLIO_VISITOR_TABS_ID` to the same UUID. The original setting alone never enables any of the additional reads. The existing public page then uses the same eight tabs as the owner.

| Section             | Public information when expanded                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview            | Largest holdings, top-five exposure and cash, account returns and drawdown by period, SPYY comparison and invested exposure by geography or technology                               |
| Holdings            | Searchable securities and weights including standalone instruments                                                                                                                   |
| Allocation          | Current and target weights of held positions and cash, with the gap in percentage points                                                                                             |
| Strategy            | Effective date, required return, position limit and sizing in percentages                                                                                                            |
| Calendar            | Portfolio earnings dates, tickers, period ends and standardized filing labels within twelve months of the current month in either direction                                          |
| Risk                | Annualized returns and volatility over six months, one year or three years plus concentration                                                                                        |
| Review              | Issuer, publication date and standardized earnings review status                                                                                                                     |
| Transaction history | Monthly share of bookings by activity type, excluding superseded records. Each booking counts equally. Individual trades, exact trading dates, tickers and amounts are omitted here. |

The tab URLs use `?tab=holdings` and the other keys in [portfolio-sections.ts](../apps/web/src/components/features/portfolio/portfolio-sections.ts). Tab, risk period and calendar month can only select predefined views. No public input selects an account. Visitors can filter and sort, inspect charts and switch periods. No visitor action writes data, starts an agent or refreshes an external source.

The server retrieves fixed GET projections with the existing service credential. It sends no browser headers, user ID, query string or Clerk session. The API checks that exactly one non-demo portfolio exists and the configured IDs agree on every read. The new projections use read-only database sessions. For up to one minute the API can reuse a sanitized tab response for that portfolio after rechecking access. Browser responses use no shared cache. Preview builds can read only a dedicated test API. The page requests no indexing.

The API builds new responses from allowed fields. The web server rejects extra fields at every level before rendering. Percentages are rounded to two decimal places. Missing values stay missing. A blurred placeholder of fixed length replaces personal amounts and quantities. It has an accessible label and contains no financial data. Personal values never enter the visitor HTML, React payload, chart points or table rows. The account value, absolute gain and dividend charts are disabled. The portfolio projections exclude account and model IDs, private evidence, free text, strategy documents, receipt links and agent conversations. Dates, period selectors and navigation remain visible.

After release, compare the published percentages and date coverage with the owner's view. Check every tab without signing in on desktop and mobile, including a direct link and a reload. Confirm that guest writes and access to private data remain blocked. Remove the second setting and redeploy the API to restore holdings-only access. Remove both and redeploy to stop sharing. Previously saved copies or screenshots cannot be revoked.

### Company and research publication

Enable the research workspace only after the two portfolio settings above are active and the owner has approved the scope. Set `PORTFOLIO_VISITOR_RESEARCH_ID` on the production API to the same owner portfolio UUID. The original options alone cannot turn this on. This adds an issuer directory, exchange-specific company pages, a model index and a feed of published material. Current structured results change with the accepted data. Company amounts and per-share figures are public. Personal cash flows, balances, trades, share counts, costs and gains remain private.

| Address under `/portfolio/visitor`                     | Read-only content                                                                                                                                                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `?section=universe`                                    | Search non-demo companies by name or ticker, filter by lifecycle or available research and choose a listing.                                                                                                    |
| `?section=company` with `issuer`, `listing` and `view` | Overview, Financials including operating metrics, Valuation, Business mix, Prices & history, Thesis & risks and Filings & evidence. The address uses opaque public keys. A company with no listing uses `none`. |
| `?section=modeling`                                    | Accepted models by listing. Choose the valuation method and case in the company view. Return definitions and reference dates belong to their own model.                                                         |
| `?section=research`                                    | Latest public filing and released paper by issuer and current model dates by listing. No review queue, drafts, agent messages or internal operations.                                                           |

With all three portfolio settings enabled, `/v1/visitor/portfolio/comparison` adds market prices, three-month price returns and published scores for the shared tables in one read. Missing or unavailable comparisons leave those cells empty. The tables work with an earlier API during deployment. The public universe calendar uses the latest shared filing for each issuer. The company workspace uses the same header, listing selector, tabs and charts for both roles. Published research opens in the shared reader without the editing, agent and approval controls.

The workspace's **Visitor view** link opens the equivalent public page. A company link opens a separate tab and carries only public identifiers and the current view. An ambiguous holding stays unlinked. The API checks issuer, security and listing membership independently. Neither the directory nor company details use the in-process portfolio cache. Unknown fields or unexpected links fail validation before any response reaches the browser.

For text, review the exact current revision of each paper and model, including its scenario reasoning, claims, tables, figure labels and any personal information. After approval, set `PORTFOLIO_VISITOR_TEXT_REVISIONS` on the API to a comma-separated list of those immutable revision UUIDs. Keep the values outside Git and browser configuration. A missing or malformed list publishes no prose. Only the latest published paper for each stream and the selected current accepted model are eligible. Withdrawing or superseding a paper hides it. A changed revision needs its own review. The visitor projection also removes links, images, HTML and suspect personal passages. Embedded charts resolve only against the public series for that listing. Automated filtering cannot identify every possible disclosure in prose.

Before publishing, open a holding and a second listing in the visitor view. Check the scenarios, the dated price reference, an embedded paper chart, a source link and a missing-data case against the approved versions. Use a fresh guest session to repeat the checks. Remove the text list and redeploy to stop sharing texts. Remove the research setting and redeploy to return to the eight portfolio tabs. Removing a prerequisite also closes the dependent views. Saved copies cannot be recalled.

## First sign-in on a preview

1. Create or select a dedicated **Personal Universe** application in the [Clerk dashboard](https://dashboard.clerk.com/). Use its **Development** instance. Enable email verification and optionally Google.
2. In Vercel, scope the two development keys below to **Preview** and the reviewed feature branch only. Keep the existing login settings for builds without Clerk. Leave the owner ID unset for the first login. Use a fresh preview build. No API credentials or data changes are needed for this check.
3. Open the preview as a guest. Check the public hub, the sign-in link and the return from a private bookmark. Register, verify the account, check the profile menu and sign out. A newly registered user should see the private workspace notice. On the protected app's private notice, an unassigned preview displays only the signed-in user's own ID after Clerk has verified their primary email. Match the profile with the owner's registration. The operator sets that exact development ID as `CLERK_OWNER_USER_ID` on this branch and rebuilds. The ID is hidden after assignment. Opening the portfolio then confirms owner access without fetching live data.
4. For a full rehearsal use an isolated API and test data. Only the two optional preview API variables below can connect a Clerk preview to a backend. Without them the portfolio confirms the owner's role, local plant care and gameplay work, and API requests including image analysis are unavailable. The shared API and reviewer credentials are never forwarded by the Clerk preview. Set the owner ID and allowed origins on both services and configure the API verifier. Never connect a Clerk development instance to production data. Test a second account and a signed-out browser before proceeding.

Use the ignored root `.env` and `npm run dev:web` for local work. Clerk mode binds to `http://localhost:3000`. Use the same hostname when setting the allowed origin and opening the browser.

## Environment settings

| Variable                            | Where              | Value                                                                                       |
| ----------------------------------- | ------------------ | ------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Vercel             | Publishable key for this instance, available at build time                                  |
| `CLERK_SECRET_KEY`                  | Vercel server only | Matching secret key, stored in the environment settings                                     |
| `CLERK_ENROLLMENT_ONLY`             | Vercel Production  | Set to `true` only for first registration with the old gate. Remove before owner assignment |
| `CLERK_PREVIEW_API_BASE_URL`        | Vercel Preview     | Optional separate test API over HTTPS                                                       |
| `CLERK_PREVIEW_API_ACCESS_TOKEN`    | Vercel Preview     | Service token for that test API only                                                        |
| `CLERK_OWNER_USER_ID`               | Vercel and FastAPI | Exact `user_…` ID from the verified account in this instance                                |
| `CLERK_OWNER_PORTFOLIO_ID`          | FastAPI Production | UUID of the single existing portfolio, verified on the primary database                     |
| `CLERK_ALLOWED_ORIGINS`             | Vercel and FastAPI | Comma-separated exact browser origins without paths or trailing slashes. Use HTTPS remotely |
| `CLERK_ISSUER`                      | FastAPI            | Exact HTTPS issuer, optionally followed by the verified same-site proxy issuer              |
| `CLERK_JWT_KEY`                     | FastAPI            | Clerk public PEM for session verification. Escaped newlines are supported                   |

Preview defaults to Vercel's deployment and branch URLs when explicit origins are absent. Production requires explicit origins and live keys. Keep development and production owner IDs separate. Preserve the existing proxy and reviewer credentials. Never put a secret in a public variable, commit, test log or chat.

## Clerk behind the Vercel proxy

Use the instance's direct Frontend API issuer from the live publishable key. For
a verified proxy, compare the public discovery document at
`/__clerk/.well-known/openid-configuration` with that exact app's origin and check
the signing key against the same instance. When both forms are in use, configure
`CLERK_ISSUER=https://clerk.app.example.com,https://app.example.com/__clerk` and
`CLERK_ALLOWED_ORIGINS=https://app.example.com` on the API. Only that explicit pair
is supported. A single issuer keeps its original exact match. The signature,
session category, authorized party, owner, service credential and database binding
are still required. An absent optional JWT type is supported as in the pinned SDK.

A healthy service and successful web sign-in do not prove access to holdings.
Require a real owner to open `/portfolio/overview` and verify successful reads of
both the portfolio list and its overview. Check the browser displays the existing
holdings. If either call fails, look for the rejection category in server logs.
Never copy the session token or request headers. Use the recovery order below.

## Bind the existing portfolio in production

1. In the [Clerk dashboard](https://dashboard.clerk.com/) select Personal Universe and follow [Clerk's production setup](https://clerk.com/docs/guides/development/deployment/production). Check that Clerk accepts the exact Vercel production hostname as a [provider domain](https://clerk.com/docs/guides/development/migrating/vercel) and supports the requested sign-in methods. Use the in-app sign-in pages and the SDK's [Frontend API proxy](https://clerk.com/docs/guides/dashboard/dns-domains/proxy-fapi) at `/__clerk` on that host. Keep Vercel system variables enabled. Do not rely on an Account Portal, set a wildcard, override the SDK's automatic proxy or switch domains without approval. Stop if Clerk rejects the host. Configure verified email and [Google sign-in](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google) using the production callback from Clerk and a Google Web client.
2. Cloning settings leaves the production user list empty. For the approved first registration build, set the live key pair, exact HTTPS origin and `CLERK_ENROLLMENT_ONLY=true` on Vercel. Leave the owner ID unset and keep both existing password settings. Leave the API on its existing gate. Confirm that registration works at `/sign-up` and that a Clerk session alone cannot open private apps or call the data API. Have the owner verify their email and check both login methods resolve to one **Production → Users** record. Independently confirm that account with the owner. Never choose the first registration, copy the preview ID or trust a browser-supplied role.
3. Use the [canonical target checks](production-canonical-baseline.md) to identify the primary database. Read the portfolio IDs, demo flags, currencies and presence of holdings privately. Confirm there is exactly one row, that it is real and that the owner recognizes the intended portfolio. Store that UUID only in the API environment. Stop on any ambiguity. No portfolio, holding or transaction is created, copied or updated by this binding.
4. Configure the API with the production issuer, public signing key, exact allowed origins, owner ID and portfolio ID together. Both `APP_ENV` and `DATABASE_TARGET_ENVIRONMENT` must be `production`. Startup checks the public key format and database binding. Financial requests from the owner recheck the single row. A different portfolio ID or an attempt to create another portfolio is rejected. Adding another portfolio, including a demo, blocks financial access until the discrepancy is resolved. Multi-user portfolios require separate data isolation before this rule can change.
5. On Vercel Production remove the enrollment flag and set the matching owner ID in the same rollout. Keep the exact HTTPS origin and live keys (`pk_live_` and `sk_live_`). Enter the secret directly in the hosting provider's secret field. The production build rejects test keys, incomplete Clerk settings, enrollment with an owner and enrollment without the existing password gate. These checks cover configuration shape. Verify instance identity and a real owner session separately.

## Release and recovery

Both builds retain the original gate when Clerk is entirely unconfigured. The explicit registration stage keeps that gate on private routes while permitting sign-up. Partial configuration blocks private access. After owner activation, Basic credentials cannot substitute for a session. The Next.js proxy handles navigation. Page and API code check the session again, and the proxy forwards a verified session token over HTTPS. FastAPI verifies the issuer, signature, session category, lifetime, authorized party and owner. Dedicated proposal publishers, the narrow company-read integration and health probes retain their existing scopes.

Before an approved cutover, remove any development keys from Production with the owner's authorization. Deploy compatible code to both services with the previous complete password gate and all Clerk variables unset. Preserve the protected builds. Verify the production host, instance and owner independently. Enable API enforcement before activating the matching web build. Private access may briefly be unavailable. Check guest and member rejection, the owner's existing portfolio and holdings, sign-out, origin rejection and photo permissions. Use read-only checks for real data. When Clerk rotates its signing key, update the API public PEM and verify a fresh session.

If access fails, keep protected routes closed while checking the instance, key and origin. For an approved rollback restore the previous password-protected web configuration and build before restoring the matching API configuration. Verify rejection without credentials. No schema reversal is required.
