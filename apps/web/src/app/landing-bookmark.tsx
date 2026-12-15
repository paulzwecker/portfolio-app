"use client";
import { useEffect } from "react";

// The original public tour lived at /. A URL fragment is only visible in the browser.
export function LandingBookmark() {
  useEffect(() => {
    if (location.hash && !document.getElementById(location.hash.slice(1))) {
      location.replace("/portfolio" + location.search + location.hash);
    }
  }, []);
  return null;
}
