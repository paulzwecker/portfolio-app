import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (relativePath) =>
  readFileSync(path.join(root, relativePath), "utf8");

test("Render deploys main only after CI and gates traffic on database readiness", () => {
  const render = read("render.yaml");
  assert.match(render, /name: portfolio-api/);
  assert.match(render, /branch: main/);
  assert.match(render, /autoDeployTrigger: checksPass/);
  assert.match(render, /healthCheckPath: \/health\/ready/);
  assert.doesNotMatch(render, /preDeployCommand:.*(?:db:migrate|alembic)/);
  for (const variable of [
    "DATABASE_TARGET_DATABASE",
    "NEON_PROJECT_ID",
    "NEON_BRANCH_ID",
    "NEON_ENDPOINT_ID",
  ]) {
    assert.match(
      render,
      new RegExp(`key: ${variable}\\s+sync: false`),
      `${variable} must be configured for the selected production database`,
    );
  }
  assert.doesNotMatch(
    render,
    /delicate-heart-04560404|br-morning-truth-b96361yh|ep-snowy-term-b9gr75j6/,
  );
});

test("Vercel retains the monorepo build and native preview/production Git behavior", () => {
  const vercel = JSON.parse(read("apps/web/vercel.json"));
  assert.equal(vercel.framework, "nextjs");
  assert.equal(vercel.installCommand, "npm ci --prefix ../..");
  assert.equal(
    vercel.buildCommand,
    "npm run build --workspace @portfolio/web --prefix ../..",
  );
  assert.equal(vercel.git, undefined);
});

test("GitHub PR and main CI provide the three documented required checks", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /pull_request:\s*\n\s+branches: \[main\]/);
  assert.match(ci, /push:\s*\n\s+branches: \[main\]/);
  assert.equal(
    (ci.match(/^\s+\/docs\/deployment-and-migrations\.md$/gm) ?? []).length,
    3,
  );
  for (const jobName of [
    "Quality, contracts and build",
    "PostgreSQL integration tests",
    "Windows migration command compatibility",
  ]) {
    assert.ok(ci.includes(`name: ${jobName}`), `missing CI check ${jobName}`);
  }
  for (const job of ["quality", "integration", "powershell"]) {
    const definition = ci.match(
      new RegExp(
        `^  ${job}:\\s*\\r?\\n([\\s\\S]*?)(?=^  [a-zA-Z_][\\w-]*:\\s*$|(?![\\s\\S]))`,
        "m",
      ),
    );
    assert.ok(definition, `missing required CI job ${job}`);
    assert.doesNotMatch(
      definition[1],
      /^    if:/m,
      `${job} must not be skipped`,
    );
  }
  assert.doesNotMatch(
    ci,
    /npm run db:migrate|db:production-preflight|DATABASE_PRODUCTION_WRITES_AUTHORIZED/,
  );
  assert.match(
    ci,
    /if: github\.event_name == 'pull_request'\s+run: node scripts\/deployment\/schema-gate\.mjs review/,
  );
  assert.match(
    ci,
    /if: github\.event_name == 'push'\s+run: node scripts\/deployment\/schema-gate\.mjs deploy/,
  );
  assert.doesNotMatch(ci, /continue-on-error:/);
});

test("production migrations stay manual and distinguish empty first activation from later recovery", () => {
  const preflight = read(
    "apps/api/src/portfolio_api/production_migration_preflight.py",
  );
  const runbook = read("docs/deployment-and-migrations.md");
  const packageJson = JSON.parse(read("package.json"));
  assert.match(preflight, /create_database_engine\(settings, read_only=True\)/);
  assert.match(preflight, /_verify_recovery\(settings, current, inventory\)/);
  assert.match(preflight, /run_fresh_bootstrap_preflight/);
  assert.match(
    preflight,
    /verify_database_read_target\(engine, required_tables=\(\)\)/,
  );
  assert.match(preflight, /_user_relations\(engine\)/);
  assert.doesNotMatch(preflight, /alembic_command\.upgrade|command\.upgrade/);
  assert.ok(packageJson.scripts["db:production-preflight"]);
  assert.match(runbook, /DATABASE_PRODUCTION_WRITES_AUTHORIZED=true/);
  assert.match(runbook, /fresh-bootstrap-preflight/);
  assert.match(runbook, /fresh-bootstrap-schema-check/);
  assert.match(runbook, /recovery_required=false/);
  assert.match(runbook, /alembic stamp/);
  assert.match(runbook, /fresh recovery point/i);
  assert.match(runbook, /Never run `npm run db:migrate` from CI/);
  assert.match(runbook, /Freeze production deployments before merge/i);
  assert.ok(runbook.includes("Auto-Deploy **After CI Checks Pass**"));
  assert.ok(runbook.includes("select **Only build pre-production**"));
  assert.match(runbook, /repository_history_sha256/);
  assert.match(runbook, /Never advance the marker/);
  assert.match(runbook, /fresh populated-state clone/i);
});

test("Execution migration verifies the maintenance window and keeps replay read-only", () => {
  const workflow = read(".github/workflows/holding-return-migration.yml");
  assert.match(workflow, /on:\s+workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^  (?:push|schedule|pull_request):/m);
  assert.match(workflow, /if: github.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /maintenance_window:[\s\S]*default: false/);
  assert.match(workflow, /test "\$WINDOW_OPEN" = true/);
  assert.match(workflow, /test "\$GITHUB_SHA" = "\$EXPECTED_CHECKOUT_SHA"/);
  assert.match(
    workflow,
    /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_CHECKOUT_SHA"/,
  );
  assert.doesNotMatch(
    workflow,
    /quarterly_sec_mappings|br-calm-morning|ep-summer-bread/,
  );
  assert.match(
    workflow,
    /MIGRATION_CONFIRMATION: MIGRATE \S+\/b6392c0f1a74->cb219bd7a6e4/,
  );
  assert.match(
    workflow,
    /Confirm production collection and migration jobs have drained/,
  );
  const apply = workflow.split("true)")[1].split("false)")[0];
  const replay = workflow.split("false)")[1];
  assert.match(
    apply,
    /migration-preflight[\s\S]*db:migrate[\s\S]*schema-check --prior-inventory/,
  );
  assert.equal((workflow.match(/db:migrate/g) ?? []).length, 1);
  assert.match(apply, /db:migrate > \/dev\/null 2>&1/);
  assert.match(replay, /schema-check/);
  assert.doesNotMatch(replay, /WRITES_AUTHORIZED=true|db:migrate/);
});

test("the holdings close and recovery use one dated price and ECB cycle on enabled main", () => {
  const workflow = read(".github/workflows/holdings-close.yml");
  assert.match(
    workflow,
    /push:\s+branches: \[main\]\s+paths:\s+- \.github\/workflows\/holdings-close\.yml\s+schedule:/,
  );
  assert.doesNotMatch(workflow, /pull_request/);
  assert.match(workflow, /"30 17 \* \* 1-5"\s+timezone: America\/New_York/);
  assert.match(workflow, /- cron: "17 8 \* \* 2-6"\s+permissions:/);
  assert.match(
    workflow,
    /github\.ref == 'refs\/heads\/main' && vars\.HOLDINGS_CLOSE_ENABLED == 'true'/,
  );
  assert.match(workflow, /scope: \[prices, fx\]/);
  assert.match(workflow, /actions\/runs\/\$GITHUB_RUN_ID" --jq \.created_at/);
  assert.match(
    workflow,
    /holdings_close_date\.py "\$created_at" "\$SCHEDULE" "\$REQUESTED_DATE"/,
  );
  assert.match(
    workflow,
    /--close-cycle "\$GITHUB_RUN_ID"\s+--close-date "\$CLOSE_DATE"/,
  );
  assert.match(
    workflow,
    /--refresh-slot "holdings-close-\$\{GITHUB_RUN_ID\}-\$\{GITHUB_RUN_ATTEMPT\}"/,
  );
  assert.match(
    workflow,
    /export FX_PROVIDER=ECB_REFERENCE\s+args\+=\(--holdings-fx-only\)/,
  );
});

test("scheduled and manual holdings recoveries select completed New York weekdays", () => {
  const primary = "30 17 * * 1-5";
  const recovery = "17 8 * * 2-6";
  function resolveDay(createdAt, schedule, requested = "") {
    return execFileSync(
      process.platform === "win32" ? "python" : "python3",
      [
        path.join(root, "scripts/holdings_close_date.py"),
        createdAt,
        schedule,
        requested,
      ],
      {
        env: { ...process.env, PYTHONPATH: path.join(root, "apps/api/src") },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    ).trim();
  }
  for (const [createdAt, schedule, expected] of [
    ["2026-03-09T21:30:00Z", primary, "2026-03-09"], // US already on DST
    ["2026-12-02T22:30:00Z", primary, "2026-12-02"],
    ["2026-12-03T11:00:00Z", primary, "2026-12-02"], // delayed primary
    ["2026-12-03T08:17:00Z", recovery, "2026-12-02"],
    ["2026-12-03T23:00:00Z", recovery, "2026-12-02"], // delayed past the next close
    ["2026-12-05T08:17:00Z", recovery, "2026-12-04"], // Friday catch-up
    ["2026-12-07T17:00:00Z", "", "2026-12-04"], // Monday push before US close
    ["2026-12-07T21:01:00Z", "", "2026-12-07"],
  ]) {
    assert.equal(resolveDay(createdAt, schedule), expected);
  }
  const dispatch = "2026-12-07T17:00:00Z";
  assert.equal(resolveDay(dispatch, "", "2026-12-02"), "2026-12-02");
  for (const invalid of ["2026-12-07", "2026-12-05", "20261202"]) {
    assert.throws(() => resolveDay(dispatch, "", invalid));
  }
});

test("the bespoke multi-environment release pipeline has been removed", () => {
  assert.equal(
    existsSync(path.join(root, ".github/workflows/production-release.yml")),
    false,
  );
  assert.equal(existsSync(path.join(root, "scripts/release")), false);
  assert.equal(
    existsSync(path.join(root, "docs/production-release-pipeline.md")),
    false,
  );
  assert.equal(
    "test:release" in JSON.parse(read("package.json")).scripts,
    false,
  );
});
