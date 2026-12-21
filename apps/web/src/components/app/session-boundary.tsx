"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect } from "react";

export function SessionBoundary({
  expectedUser,
  children,
}: {
  expectedUser: string;
  children: React.ReactNode;
}) {
  const { isLoaded, userId } = useAuth();
  const matches = isLoaded && userId === expectedUser;
  useEffect(() => {
    if (isLoaded && !matches) window.location.replace("/");
    // A restore from browser history must consult the server again.
    const recheck = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", recheck);
    return () => window.removeEventListener("pageshow", recheck);
  }, [isLoaded, matches]);
  return matches ? children : null;
}
