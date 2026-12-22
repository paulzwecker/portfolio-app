import assert from "node:assert/strict";
import {
  existsSync,
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  commandExitCode,
  evaluateSchema,
  historyFingerprint,
  migrationGraph,
  validateVercelConfig,
} from "./schema-gate.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const marker = JSON.parse(
  readFileSync(new URL("./production-schema.json", import.meta.url), "utf8"),
);
function migration(revision, parents = "None") {
  return {
    name: `${revision}.py`,
    content: `revision: str = "${revision}"\ndown_revision: str | None = ${parents}\ndepends_on = None\n`,
  };
}
const files = [migration("base"), migration("next", '"base"')];
const outsideActions = { ...process.env, GITHUB_ACTIONS: "false" };

test("repository configuration cannot override the operator's Vercel release gate", () => {
  assert.doesNotThrow(() => validateVercelConfig({ framework: "nextjs" }));
  for (const invalid of [
    null,
    [],
    { ignoreCommand: "exit 1" },
    { ignoreCommand: null },
    { git: null },
    { git: "invalid" },
    { git: { deploymentEnabled: true } },
  ]) {
    assert.throws(() => validateVercelConfig(invalid));
  }
});
function attestation(revision = "base", source = files) {
  return {
    ...marker,
    revision,
    migration_history_sha256: historyFingerprint(
      migrationGraph(source),
      revision,
    ),
  };
}

test("pending migrations pass PR planning and block production deployment", () => {
  const result = evaluateSchema(files, attestation());
  assert.equal(result.status, "MIGRATION_REQUIRED");
  assert.deepEqual(result.pending_revisions, ["next"]);
  assert.equal(commandExitCode("review", result), 0);
  assert.equal(commandExitCode("deploy", result), 1);
});

test("exact owner attestation permits the matching release", () => {
  const result = evaluateSchema(files, attestation("next"));
  assert.equal(result.status, "SCHEMA_ATTESTATION_MATCHED");
  assert.deepEqual(result.pending_revisions, []);
  assert.equal(commandExitCode("deploy", result), 0);
});

test("missing verification never authorizes review or deployment", () => {
  assert.equal(commandExitCode("review", null), 1);
  assert.equal(commandExitCode("deploy", null), 1);
});

test("changed already-applied migration bytes invalidate both review and deploy", () => {
  const changed = [
    { ...files[0], content: files[0].content + "# changed\n" },
    files[1],
  ];
  assert.throws(
    () => evaluateSchema(changed, attestation()),
    /APPLIED_MIGRATION_HISTORY_CHANGED/,
  );
});

test("fingerprints are independent of checkout line endings and directory ordering", () => {
  const original = historyFingerprint(migrationGraph(files), "next");
  const windows = [...files]
    .reverse()
    .map((file) => ({ ...file, content: file.content.replace(/\n/g, "\r\n") }));
  assert.equal(historyFingerprint(migrationGraph(windows), "next"), original);
});

test("historical Alembic branches and merge revisions retain every ancestor", () => {
  const branched = [
    migration("base"),
    migration("left", '"base"'),
    migration("right", '"base"'),
    migration("merge", '("left", "right")'),
  ];
  const result = evaluateSchema(branched, attestation("base", branched));
  assert.deepEqual(result.pending_revisions, ["left", "right", "merge"]);
});

test("missing, malformed, wrong-target and unknown-revision attestations fail closed", () => {
  for (const invalid of [
    null,
    {},
    { ...attestation(), contract: "v2" },
    { ...attestation(), verified_at: "invalid" },
    { ...attestation(), target: { ...marker.target, branch: "other" } },
    { ...attestation(), revision: "unknown" },
    { ...attestation(), migration_history_sha256: "bad" },
  ]) {
    assert.throws(() => evaluateSchema(files, invalid));
  }
});

test("invalid migration graphs cannot pass planning or production", () => {
  const invalidGraphs = [
    [],
    [files[0], files[0]],
    [files[0], migration("orphan", '"missing"')],
    [files[0], migration("other")],
    [migration("a", '"b"'), migration("b", '"a"')],
    [files[0], migration("a", '"b"'), migration("b", '"a"')],
    [
      files[0],
      {
        ...files[1],
        content: files[1].content.replace('"base"', "get_parent()"),
      },
    ],
    [
      files[0],
      {
        ...files[1],
        content: files[1].content.replace(
          "depends_on = None",
          'depends_on = "base"',
        ),
      },
    ],
    [files[0], migration("next", '("base", "base")')],
  ];
  for (const invalid of invalidGraphs)
    assert.throws(() => migrationGraph(invalid));
});

test("the repository graph and owner marker identify the pending migrations", () => {
  const directory = new URL(
    "../../apps/api/migrations/versions/",
    import.meta.url,
  );
  const actual = readdirSync(directory)
    .filter((name) => name.endsWith(".py") && name !== "__init__.py")
    .map((name) => ({
      name,
      content: readFileSync(new URL(name, directory), "utf8"),
    }));
  const result = evaluateSchema(actual, marker);
  // A future owner-reviewed schema promotion may legitimately empty this range.
  assert.ok(
    ["MIGRATION_REQUIRED", "SCHEMA_ATTESTATION_MATCHED"].includes(
      result.status,
    ),
  );
  const releaseHistory = [
    "c82d7a410f36",
    "7d390bce2851",
    "63ad18f0e52b",
    "29c47aaa5d71",
    "34d73bf611a8",
    "b19d372ad8f4",
    "c68d17e2a9f3",
    "e1ab374c2d61",
    "f31b9056e7a4",
    "4c9adf7e1632",
    "f8194e6c2ad0",
    "aa72d8c31e50",
    "e723f4c18b90",
    "f091ba712c63",
    "b6392c0f1a74",
    "2a7f4e91c6d3",
    "cb219bd7a6e4",
    "59a2c6e7d840",
    "72f08a4d39cb",
    "8313a0c6d9e2",
    "a152c9d74e60",
  ];
  assert.equal(result.repository_head, releaseHistory.at(-1));
  const attested = releaseHistory.indexOf(marker.revision);
  assert.ok(attested >= 0);
  assert.deepEqual(
    result.pending_revisions,
    releaseHistory.slice(attested + 1),
  );
});

test("CLI review and deploy use standard exit semantics without cloud access", () => {
  const run = (mode) =>
    spawnSync(process.execPath, ["scripts/deployment/schema-gate.mjs", mode], {
      cwd: root,
      encoding: "utf8",
      env: outsideActions,
    });
  const review = run("review");
  assert.equal(review.status, 0);
  const result = JSON.parse(review.stdout);
  assert.equal(run("deploy").status, commandExitCode("deploy", result));
  assert.equal(run("unknown").status, 1);
});

test("documented Vercel shell hook skips production even if Node crashes or the script is missing", (context) => {
  const shell =
    process.platform === "win32"
      ? path.join(
          process.env.ProgramFiles ?? "C:/Program Files",
          "Git/bin/bash.exe",
        )
      : "/bin/sh";
  if (!existsSync(shell))
    return context.skip(
      "POSIX shell unavailable; execute this provider-hook check on Linux",
    );
  const runbook = readFileSync(
    new URL("../../docs/deployment-and-migrations.md", import.meta.url),
    "utf8",
  );
  const command = runbook
    .split(/\r?\n/)
    .find((line) => line.startsWith('if [ "$VERCEL_ENV" = "preview" ]'));
  assert.ok(command, "the exact operator command must remain tested");
  const temporaryRoot = mkdtempSync(
    path.join(os.tmpdir(), "portfolio-schema-gate-"),
  );
  const workingDirectory = path.join(temporaryRoot, "apps/web");
  const script = path.join(temporaryRoot, "scripts/deployment/schema-gate.mjs");
  mkdirSync(workingDirectory, { recursive: true });
  mkdirSync(path.dirname(script), { recursive: true });
  const run = (environment) => {
    const result = spawnSync(shell, ["-c", command], {
      cwd: workingDirectory,
      encoding: "utf8",
      env: { ...process.env, VERCEL_ENV: environment },
    });
    assert.equal(result.error, undefined);
    return result.status;
  };
  try {
    assert.equal(run("production"), 0, "missing script must skip");
    assert.equal(run("preview"), 1, "preview must still build");
    assert.equal(run(""), 0, "unknown environment must skip");
    writeFileSync(script, "process.exit(0);\n");
    assert.equal(run("production"), 1, "matching attestation builds");
    writeFileSync(script, "process.exit(1);\n");
    assert.equal(run("production"), 0, "pending or invalid attestation skips");
    writeFileSync(script, "this is invalid JavaScript;\n");
    assert.equal(run("production"), 0, "syntax failure must skip");
  } finally {
    assert.equal(
      path.dirname(path.resolve(temporaryRoot)),
      path.resolve(os.tmpdir()),
    );
    assert.ok(
      path.basename(temporaryRoot).startsWith("portfolio-schema-gate-"),
    );
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("the actual Vercel hook and CI gate agree on missing, pending and promoted schemas", (context) => {
  const shell =
    process.platform === "win32"
      ? path.join(
          process.env.ProgramFiles ?? "C:/Program Files",
          "Git/bin/bash.exe",
        )
      : "/bin/sh";
  if (!existsSync(shell)) return context.skip("POSIX shell unavailable");
  const runbook = readFileSync(
    new URL("../../docs/deployment-and-migrations.md", import.meta.url),
    "utf8",
  );
  const command = runbook
    .split(/\r?\n/)
    .find((line) => line.startsWith('if [ "$VERCEL_ENV" = "preview" ]'));
  assert.ok(command);
  const temp = mkdtempSync(path.join(os.tmpdir(), "portfolio-release-gate-"));
  const scriptDir = path.join(temp, "scripts/deployment");
  const migrations = path.join(temp, "apps/api/migrations/versions");
  const web = path.join(temp, "apps/web");
  try {
    for (const dir of [scriptDir, migrations, web])
      mkdirSync(dir, { recursive: true });
    copyFileSync(
      new URL("./schema-gate.mjs", import.meta.url),
      path.join(scriptDir, "schema-gate.mjs"),
    );
    for (const file of files)
      writeFileSync(path.join(migrations, file.name), file.content);
    const manifest = path.join(scriptDir, "production-schema.json");
    const config = path.join(web, "vercel.json");
    writeFileSync(config, JSON.stringify({ framework: "nextjs" }));
    const summary = path.join(temp, "actions-summary.md");
    const runCI = (mode) =>
      spawnSync(
        process.execPath,
        [path.join(scriptDir, "schema-gate.mjs"), mode],
        {
          cwd: temp,
          encoding: "utf8",
          env: {
            ...process.env,
            GITHUB_ACTIONS: "true",
            GITHUB_STEP_SUMMARY: summary,
          },
        },
      );
    const ci = (mode) => runCI(mode).status;
    const hook = (environment) =>
      spawnSync(shell, ["-c", command], {
        cwd: web,
        env: { ...outsideActions, VERCEL_ENV: environment },
      }).status;
    assert.equal(ci("review"), 1);
    assert.equal(ci("deploy"), 1);
    assert.equal(hook("production"), 0);
    assert.equal(hook("preview"), 1);
    assert.equal(existsSync(summary), false);
    writeFileSync(manifest, JSON.stringify(attestation()));
    for (const [mode, annotation, status] of [
      ["review", "warning", 0],
      ["deploy", "error", 1],
    ]) {
      writeFileSync(summary, "Previous summary\n");
      const observed = runCI(mode);
      assert.equal(observed.status, status);
      assert.equal(JSON.parse(observed.stdout).status, "MIGRATION_REQUIRED");
      assert.match(observed.stderr, new RegExp(`::${annotation} title=`));
      const report = readFileSync(summary, "utf8");
      assert.match(report, /^Previous summary\n/);
      assert.match(report, /Attested: base\. Required: next\./);
      assert.match(report, /Pending revisions: `next`/);
      assert.match(report, /docs\/deployment-and-migrations\.md/);
    }
    assert.equal(hook("production"), 0);
    writeFileSync(manifest, JSON.stringify(attestation("next")));
    writeFileSync(summary, "");
    const promoted = runCI("deploy");
    assert.equal(promoted.status, 0);
    assert.doesNotMatch(promoted.stderr, /::(warning|error)/);
    assert.equal(readFileSync(summary, "utf8"), "");
    assert.equal(hook("production"), 1);
    writeFileSync(config, JSON.stringify({ ignoreCommand: "exit 1" }));
    assert.equal(ci("review"), 1);
    assert.equal(ci("deploy"), 1);
    // This simulates the dashboard command itself. Vercel's override precedence
    // requires the independent provider Deployment Checks described in the runbook.
    assert.equal(hook("production"), 0);
  } finally {
    assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temp).startsWith("portfolio-release-gate-"));
    rmSync(temp, { recursive: true, force: true });
  }
});
