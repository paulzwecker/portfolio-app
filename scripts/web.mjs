import { createRequire } from "node:module";
import path from "node:path";
import { loadEnv, root, run } from "./process.mjs";

loadEnv();
const web = path.join(root, "apps", "web");
const require = createRequire(path.join(web, "package.json"));
const action = process.argv[2];
const port = process.env.E2E_WEB_PORT ?? "3000";
if (!["dev", "build", "start"].includes(action))
  throw new Error("Expected dev, build, or start.");
if (action === "build" && process.env.VERCEL_ENV === "production") {
  const { checkProductionAccess } =
    await import("../apps/web/src/lib/identity.ts");
  checkProductionAccess();
}
const args = [require.resolve("next/dist/bin/next"), action];
// Next normalizes loopback addresses to localhost in Clerk's same-page rewrite.
// Match that origin so the dev server never tries to proxy back to itself.
const host = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ? "localhost"
  : "127.0.0.1";
if (action !== "build") args.push("--hostname", host, "--port", port);
run(process.execPath, args, { cwd: web });
