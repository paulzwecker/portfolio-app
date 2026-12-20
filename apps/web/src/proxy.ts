import { NextResponse, type NextRequest } from "next/server";

import { webAccessRejection } from "@/lib/server-access";

// Only these static files accompany the public landing page. Workspace and
// API requests continue through the existing access gate.
const landingAssets = new Set([
  "/lf-detail/gt-vii.mp4",
  "/lf-detail/gt-vii-back.mp4",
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

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const read = request.method === "GET" || request.method === "HEAD";
  const oldSelection =
    (pathname === "/" || pathname === "/portfolio") &&
    searchParams.has("portfolio");

  if (read && !oldSelection) {
    if (pathname === "/lean-or-leaf") {
      const target = request.nextUrl.clone();
      target.pathname = "/lean-or-leave";
      return NextResponse.redirect(target, 308);
    }
    if (pathname === "/portfolio") {
      return NextResponse.rewrite(new URL("/landing/index.html", request.url));
    }
    if (
      pathname === "/" ||
      pathname === "/stud-finder" ||
      pathname === "/lf-detail" ||
      pathname === "/lean-or-leave" ||
      landingAssets.has(pathname)
    ) {
      return NextResponse.next();
    }
  }

  const rejection = webAccessRejection(request);
  if (rejection) return rejection;
  if (read) {
    const target = request.nextUrl.clone();
    if (pathname === "/lean-or-leaf/spiel") {
      target.pathname = "/lean-or-leave/spiel";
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
