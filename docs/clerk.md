# Personal Universe accounts

[App Hub](architecture/personal-universe.md#web-routing) · [Clerk on Next.js](https://clerk.com/docs/nextjs/getting-started/quickstart) · [Clerk environments](https://clerk.com/docs/guides/development/managing-environments) · [Session verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification)

## Current access

The hub and public introductions remain open. With Clerk enabled, anyone the instance admits can sign in or register. The existing private workspace has one explicitly configured owner. Signing up first, choosing a display name or supplying an email address cannot claim that workspace.

| Visitor                         | Open a private app                              | Call its web API                               |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| Guest                           | Sign in and return to the requested app         | 401                                            |
| Signed in, no matching owner ID | Private workspace notice with account menu      | 403                                            |
| Verified owner                  | Portfolio Research, Blattwerk and Lean or Leave | Existing per-operation permissions still apply |

This release creates no database rows and publishes no private content. Blattwerk photos and saves for Lean or Leave still live in the browser profile. Signing out closes the app but leaves those stores on the device. Use separate browser profiles on shared devices. A later migration will support opt-in import, private per-user storage and explicitly shared read views.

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
| `CLERK_PREVIEW_API_BASE_URL`        | Vercel Preview     | Optional separate test API over HTTPS                                                       |
| `CLERK_PREVIEW_API_ACCESS_TOKEN`    | Vercel Preview     | Service token for that test API only                                                        |
| `CLERK_OWNER_USER_ID`               | Vercel and FastAPI | Exact `user_…` ID from the verified account in this instance                                |
| `CLERK_ALLOWED_ORIGINS`             | Vercel and FastAPI | Comma-separated exact browser origins without paths or trailing slashes. Use HTTPS remotely |
| `CLERK_ISSUER`                      | FastAPI            | Exact HTTPS issuer of this instance, without a trailing slash                               |
| `CLERK_JWT_KEY`                     | FastAPI            | Clerk public PEM for session verification. Escaped newlines are supported                   |

Preview defaults to Vercel's deployment and branch URLs when explicit origins are absent. Production requires explicit origins and live keys. Keep development and production owner IDs separate. Preserve the existing proxy and reviewer credentials. Never put a secret in a public variable, commit, test log or chat.

## Release and recovery

Both builds retain the original gate when Clerk is entirely unconfigured. Partial configuration blocks private access. Once Clerk is enabled on the web, Basic credentials cannot substitute for a session. The Next.js proxy handles navigation. Page and API code check the session again, and the proxy forwards a verified session token over HTTPS. FastAPI verifies the issuer, signature, session category, lifetime, authorized party and owner. Dedicated proposal publishers, the narrow company-read integration and health probes retain their existing scopes.

For an approved cutover, deploy compatible code to both services first. Verify the production host, instance and owner independently. Enable API enforcement before activating the web build. Private access may briefly be unavailable. Check guest, member and owner access, sign-out, origin rejection, portfolio reads and photo permissions. Keep the previous protected builds available. When Clerk rotates its signing key, update the API public PEM and verify a fresh session.

If access fails, keep protected routes closed while checking the instance, key and origin. For an approved rollback restore the previous password-protected web configuration and build before restoring the matching API configuration. Verify rejection without credentials. No schema reversal is required.
