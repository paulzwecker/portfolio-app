// Server configuration. Only the publishable key is intended for the browser.
type Identity =
  | { mode: "legacy" }
  | { mode: "unavailable" }
  | { mode: "clerk"; origins: string[]; owner: string | undefined };

export function identity(): Identity {
  const publishable = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const secret = process.env.CLERK_SECRET_KEY;
  const owner = process.env.CLERK_OWNER_USER_ID;
  const allowed = process.env.CLERK_ALLOWED_ORIGINS;
  if (
    !publishable &&
    !secret &&
    !owner &&
    !allowed &&
    !process.env.CLERK_ISSUER &&
    !process.env.CLERK_JWT_KEY
  )
    return { mode: "legacy" };

  // A partial configuration must never silently turn Basic authentication back on.
  const unavailable = { mode: "unavailable" } as const;
  const live = publishable?.startsWith("pk_live_");
  if (
    !publishable ||
    !secret ||
    (!live && !publishable.startsWith("pk_test_")) ||
    !secret.startsWith(live ? "sk_live_" : "sk_test_") ||
    (process.env.VERCEL_ENV === "production" && !live) ||
    (process.env.VERCEL_ENV === "preview" && live) ||
    (owner && !/^user_[a-zA-Z0-9]+$/.test(owner))
  )
    return unavailable;

  // Trust only operator configuration or Vercel's own preview URLs, never Host.
  let origins = allowed?.split(",").map((value) => value.trim());
  if (!origins && process.env.VERCEL_ENV === "preview") {
    origins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
      .filter(Boolean)
      .map((host) => "https://" + host);
  }
  if (!origins && process.env.NODE_ENV === "development")
    origins = ["http://localhost:3000"];
  if (
    !origins?.length ||
    !origins.every((value) => {
      if (!URL.canParse(value) || value.includes("*")) return false;
      const url = new URL(value);
      return (
        url.origin === value &&
        (url.protocol === "https:" ||
          (!process.env.VERCEL &&
            url.protocol === "http:" &&
            ["localhost", "127.0.0.1"].includes(url.hostname)))
      );
    })
  )
    return unavailable;
  return { mode: "clerk", origins, owner };
}

type Session = {
  userId: string | null;
  sessionId: string | null;
  sessionClaims: { azp?: string; act?: unknown; sts?: string } | null;
};

// The existing data belongs to a single owner until each app has its own
// account-scoped storage. Registration or a client-supplied role cannot claim it.
export function workspaceRole(
  config: Extract<Identity, { mode: "clerk" }>,
  session: Session,
) {
  const { userId, sessionId, sessionClaims: claims } = session;
  if (
    !userId ||
    !sessionId ||
    !claims?.azp ||
    !config.origins.includes(claims.azp) ||
    claims.act ||
    (claims.sts && claims.sts !== "active")
  )
    return "guest";
  return config.owner && userId === config.owner ? "owner" : "member";
}
