import { timingSafeEqual } from "node:crypto";

import { identity, workspaceRole } from "./identity";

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

// Recheck in every handler before reading sensitive input or attaching service
// credentials. Forward only Clerk's verified session token, never browser headers.
export async function workspaceAccess(
  request: Request,
): Promise<Response | { authorization?: string }> {
  const config = identity();
  if (config.mode === "legacy") return legacyAccessRejection(request) ?? {};
  if (config.mode !== "clerk") return accessError(503);
  try {
    const { auth } = await import("@clerk/nextjs/server");
    const session = await auth({ acceptsToken: "session_token" });
    const role = workspaceRole(config, session);
    if (role !== "owner") return accessError(role === "guest" ? 401 : 403);
    const token = await session.getToken();
    if (!token) return accessError(401);
    return { authorization: "Bearer " + token };
  } catch {
    return accessError(503);
  }
}
