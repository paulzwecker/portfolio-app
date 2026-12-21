import { timingSafeEqual } from "node:crypto";

import { identity, usesPassword, workspaceRole } from "./identity";

const challengeHeaders = {
  "Cache-Control": "no-store",
  "WWW-Authenticate": 'Basic realm="Portfolio Research", charset="UTF-8"',
};

/** Enforce the shared development/preview gate inside route handlers too. */
export function legacyAccessRejection(request: Request): Response | null {
  if (process.env.NODE_ENV !== "production") return null;

  const username = process.env.WEB_ACCESS_USERNAME;
  const password = process.env.WEB_ACCESS_PASSWORD;
  if (!username || !password) {
    return new Response("Remote access protection is not configured.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const match = request.headers
    .get("authorization")
    ?.match(/^Basic\s+([A-Za-z0-9+/]+={0,2})$/i);
  const supplied = match?.[1] ?? "";
  const expected = Buffer.from(`${username}:${password}`, "utf8").toString(
    "base64",
  );
  const suppliedBytes = Buffer.from(supplied, "ascii");
  const expectedBytes = Buffer.from(expected, "ascii");
  const authenticated =
    suppliedBytes.length === expectedBytes.length &&
    timingSafeEqual(suppliedBytes, expectedBytes);

  if (authenticated) return null;
  return new Response("Authentication required.", {
    status: 401,
    headers: challengeHeaders,
  });
}

export function accessError(status: 401 | 403 | 503) {
  const detail = {
    401: "Sign in to continue.",
    403: "This workspace is private.",
    503: "Sign-in is temporarily unavailable.",
  }[status];
  return Response.json(
    { detail },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

// Vercel can share the normal API configuration between Preview and Production.
// Never send a development session to that API or reuse its service credentials.
function backend(preview: boolean) {
  if (preview) {
    return {
      baseUrl: process.env.CLERK_PREVIEW_API_BASE_URL,
      apiToken: process.env.CLERK_PREVIEW_API_ACCESS_TOKEN,
      modelReviewer: undefined,
      observationReviewer: undefined,
    };
  }
  return {
    baseUrl: process.env.API_BASE_URL,
    apiToken: process.env.API_ACCESS_TOKEN,
    modelReviewer: process.env.MODEL_PROPOSAL_REVIEWER_TOKEN,
    observationReviewer: process.env.OBSERVATION_PROPOSAL_REVIEWER_TOKEN,
  };
}

export function previewWithoutBackend() {
  if (process.env.VERCEL_ENV !== "preview" || identity().mode !== "clerk")
    return false;
  const { baseUrl, apiToken } = backend(true);
  return !baseUrl || !apiToken;
}

// Visitor pages never inherit a signed-in user's credentials. Even a preview
// without Clerk must stay off the production API.
export function visitorBackend() {
  const config = identity();
  if (config.mode === "unavailable") return;
  if (
    process.env.VERCEL_ENV === "production" &&
    (config.mode !== "clerk" || config.enrollmentOnly || !config.owner)
  )
    return;
  const { baseUrl, apiToken } = backend(
    !!process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production",
  );
  if (!baseUrl || !apiToken) return;
  const url = new URL("v1/visitor/portfolio", baseUrl.replace(/\/$/, "") + "/");
  if (
    url.protocol !== "https:" &&
    !(
      process.env.NODE_ENV !== "production" &&
      !process.env.VERCEL_ENV &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname)
    )
  )
    return;
  return { url, apiToken };
}

// Recheck in every handler before reading sensitive input or attaching service
// credentials. Forward only Clerk's verified session token, never browser headers.
export async function workspaceAccess(
  request: Request,
): Promise<
  Response | (ReturnType<typeof backend> & { authorization?: string })
> {
  const config = identity();
  if (usesPassword(config))
    return legacyAccessRejection(request) ?? backend(false);
  if (config.mode !== "clerk") return accessError(503);
  try {
    const { auth } = await import("@clerk/nextjs/server");
    const session = await auth({ acceptsToken: "session_token" });
    const role = workspaceRole(config, session);
    if (role !== "owner") return accessError(role === "guest" ? 401 : 403);
    if (previewWithoutBackend())
      return Response.json(
        { detail: "No test API is connected to this preview." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    const token = await session.getToken();
    if (!token) return accessError(401);
    return {
      ...backend(process.env.VERCEL_ENV === "preview"),
      authorization: "Bearer " + token,
    };
  } catch {
    return accessError(503);
  }
}
