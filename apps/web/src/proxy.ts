import { NextResponse, NextRequest, type NextFetchEvent } from "next/server";

import { sharePaths } from "@/lib/app-links";
import { identity, workspaceRole } from "@/lib/identity";
import { accessError, legacyAccessRejection } from "@/lib/server-access";

// Only these static files accompany the public landing page. Workspace and
// API requests continue through the existing access gate.
const landingAssets = new Set([
  "/favicon.ico",
  "/lean-lab/twin.svg",
  "/lean-lab/game.svg",
  ...Object.keys(sharePaths).flatMap((id) =>
    ["icon.png", "icon.svg", "apple-touch-icon.png", "share.jpg"].map(
      (file) => "/brand/" + id + "/" + file,
    ),
  ),
  "/lf-detail/911-v14.mp4",
  "/lf-detail/911-v14-back.mp4",
  "/lf-detail/911-v14-mobile.mp4",
  "/lf-detail/911-v14-mobile-back.mp4",
  "/landing/index.html",
  "/landing/landing.css",
  "/landing/landing.js",
  "/landing/booking-proposal.webp",
  "/landing/booking-review-note.pdf",
  "/landing/filing-lookup.json",
  "/landing/microsoft-model-preview.webp",
  "/landing/microsoft-model-replay.json",
  "/landing/portfolio-overview.webp",
  "/landing/portfolio-overview-wait.webp",
  "/landing/portfolio-overview-mobile-wait.webp",
  "/landing/portfolio-overview-mobile.webp",
  "/landing/research-universe.webp",
  "/landing/tour-execution-detail.webp",
  "/landing/tour-execution.webp",
  "/landing/tour-model-detail.webp",
  "/landing/tour-model.webp",
  "/landing/tour-scoring-detail.webp",
  "/landing/tour-scoring.webp",
]);

const legacyPages = new Set(["/research", "/universe", "/operations"]);

function route(
  request: NextRequest,
  authorize: () => Response | null,
  withClerk = false,
) {
  const { pathname, searchParams } = request.nextUrl;
  if (
    ((request.method === "GET" || request.method === "HEAD") &&
      pathname === "/lean-or-leave/demo") ||
    (request.method === "POST" && pathname === "/api/lean-or-leave/demo")
  )
    return NextResponse.next();
  const read = request.method === "GET" || request.method === "HEAD";
  const oldSelection =
    (pathname === "/" || pathname === "/portfolio") &&
    searchParams.has("portfolio");

  if (read && !oldSelection) {
    // Let old bookmarks return to the hub without asking for a login.
    if (pathname === "/stud-finder" || pathname === "/stud-finder/feature")
      return NextResponse.redirect(new URL("/", request.url));
    if (pathname === "/lean-or-leaf" || pathname === "/lean-or-leave") {
      const target = request.nextUrl.clone();
      target.pathname = "/lean-lab";
      return NextResponse.redirect(target, 308);
    }
    if (pathname === "/lean-or-leave/beispiel")
      return NextResponse.redirect(
        new URL("/lean-lab/factory-twin/plant", request.url),
        308,
      );
    if (pathname === "/portfolio") {
      return NextResponse.rewrite(new URL("/landing/index.html", request.url));
    }
    if (
      pathname === "/" ||
      pathname === "/portfolio/visitor" ||
      (withClerk &&
        (/^\/sign-(?:in|up)(?:\/|$)/.test(pathname) ||
          pathname === "/private")) ||
      pathname === "/lf-detail" ||
      pathname === "/lean-lab" ||
      pathname === "/lean-lab/factory-twin" ||
      pathname === "/lean-lab/factory-twin/plant" ||
      pathname === "/api/lean-or-leave/factory-twin/public" ||
      landingAssets.has(pathname)
    ) {
      return NextResponse.next();
    }
  }

  const rejection = authorize();
  if (rejection) return rejection;
  if (read) {
    const target = request.nextUrl.clone();
    if (
      pathname === "/lean-or-leaf/spiel" ||
      pathname === "/lean-or-leave/spiel"
    ) {
      target.pathname = "/lean-lab/lean-or-leave";
    } else if (oldSelection) {
      target.pathname = "/portfolio/overview";
    } else if (pathname === "/portfolio/feature") {
      target.pathname = "/portfolio/research";
    } else if (
      legacyPages.has(pathname) ||
      /^\/company\/[^/]+$/.test(pathname)
    ) {
      target.pathname = "/portfolio" + pathname;
    } else {
      return NextResponse.next();
    }
    return NextResponse.redirect(target);
  }
  return NextResponse.next();
}

export async function proxy(
  request: NextRequest,
  event: NextFetchEvent,
): Promise<Response> {
  // The exact route checks its own password, including for the owner.
  if (
    request.nextUrl.pathname === "/weihnachten" &&
    ["GET", "HEAD", "POST"].includes(request.method)
  )
    return NextResponse.next();
  const config = identity();
  if (config.mode === "legacy")
    return route(request, () => legacyAccessRejection(request));
  if (config.mode === "unavailable")
    return route(request, () => accessError(503));

  const { pathname } = request.nextUrl;
  // The SDK handles its own Frontend API on Vercel before the route callback.
  // Limit it to the approved origin and keep old credentials out of Clerk.
  if (pathname === "/__clerk" || pathname.startsWith("/__clerk/")) {
    if (
      process.env.VERCEL_ENV !== "production" ||
      !config.origins.includes(request.nextUrl.origin)
    )
      return accessError(403);
    const headers = new Headers(request.headers);
    if (/^Basic\s/i.test(headers.get("authorization") ?? ""))
      headers.delete("authorization");
    headers.set("x-forwarded-host", request.nextUrl.host);
    headers.set("x-forwarded-proto", "https");
    request = new NextRequest(request, { headers });
  }
  // Static media and the public product tour need no session lookup.
  if (
    landingAssets.has(pathname) ||
    (pathname === "/portfolio" &&
      !request.nextUrl.searchParams.has("portfolio"))
  ) {
    if (request.method === "GET" || request.method === "HEAD")
      return route(request, () => accessError(401));
  }
  try {
    const { clerkMiddleware } = await import("@clerk/nextjs/server");
    const middleware = clerkMiddleware(
      async (auth, req) => {
        const session = await auth({ acceptsToken: "session_token" });
        const role = workspaceRole(config, session);
        const response = route(
          req,
          () => {
            if (config.enrollmentOnly) return legacyAccessRejection(request);
            if (role === "owner") return null;
            if (
              pathname.startsWith("/api/") ||
              !["GET", "HEAD"].includes(req.method)
            )
              return accessError(role === "guest" ? 401 : 403);
            const destination = new URL(
              role === "guest" ? "/sign-in" : "/private",
              req.url,
            );
            if (role === "guest")
              destination.searchParams.set(
                "next",
                pathname + req.nextUrl.search,
              );
            return NextResponse.redirect(destination);
          },
          true,
        );
        response.headers.set("Cache-Control", "private, no-store");
        return response;
      },
      {
        authorizedParties: config.origins,
        signInUrl: "/sign-in",
        signUpUrl: "/sign-up",
        jwtKey: process.env.CLERK_JWT_KEY?.replace(/\\n/g, "\n"),
      },
    );
    const result = await middleware(request, event);
    return result instanceof Response ? result : accessError(503);
  } catch {
    return accessError(503);
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
