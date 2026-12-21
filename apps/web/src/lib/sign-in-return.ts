// Only return to known in-app pages. Never send a user to an arbitrary redirect target.
export function signInReturn(value: string | string[] | undefined): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    Array.from(value).some((char) => char.charCodeAt(0) < 32)
  )
    return "/";
  const url = new URL(value, "https://local.invalid");
  if (
    url.origin !== "https://local.invalid" ||
    !/^\/(?:portfolio(?:\/[a-zA-Z0-9_-]+)*|plants|lean-or-lea(?:ve|f)\/spiel|stud-finder\/feature|research|operations|universe|company\/[a-zA-Z0-9_-]+)?$/.test(
      url.pathname,
    )
  )
    return "/";
  return url.pathname + url.search;
}
