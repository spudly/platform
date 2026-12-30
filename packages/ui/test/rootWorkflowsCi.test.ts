/**
 * Regression tests for the consolidated root ci.yml (platform PR #5):
 * rename-safe change detection, the shared-input filter, gate
 * dependency edges, the ci-setup cache key and shared-package build,
 * the per-area eslint-config pins, the job-scoped step regressions
 * (configs Prettier, emindray area scripts, the @spudly/ui build
 * before eciperay lint), and the changeset content check are
 * asserted against the workflow text so a future edit cannot
 * silently drop them.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const rootWorkflowsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  ".github",
  "workflows",
);
const ciWorkflow = readFileSync(join(rootWorkflowsDir, "ci.yml"), "utf8");
const ciSetupAction = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "actions", "ci-setup", "action.yml"),
  "utf8",
);

test("ci.yml change detection disables rename detection in both diffs", () => {
  const diffs = ciWorkflow.match(/git diff --name-only[^\n]*/g) ?? [];
  assert.ok(diffs.length >= 2, "expected at least two --name-only diffs in ci.yml");
  for (const diff of diffs) {
    assert.ok(diff.includes("--no-renames"), `diff must disable rename detection: ${diff}`);
  }
});

test("ci.yml shared-input filter covers patches and root config files", () => {
  // The filter is a grep -E pattern, so the dotted names appear in
  // the workflow text with their dots escaped.
  for (const token of ["patches/", String.raw`\.npmrc`, String.raw`tsconfig\.json`, String.raw`\.prettierrc\.json`, String.raw`\.prettierignore`, String.raw`\.nvmrc`]) {
    assert.ok(ciWorkflow.includes(token), `shared-input filter must include ${token}`);
  }
});

/** Extract one job's own text from a workflow: from its
 * two-space-indented job key to the next job key (or end of file).
 * Slicing to end-of-file instead would let a gate with no needs of
 * its own borrow the next gate's list. */
function jobSlice(workflow: string, gate: string): string {
  const start = workflow.indexOf(`  ${gate}:`);
  assert.ok(start !== -1, `gate job ${gate} must exist`);
  const afterKey = workflow.slice(start + gate.length + 3);
  const boundary = /\n {2}(?=[a-z][a-z0-9-]*:)/.exec(afterKey);
  return boundary ? afterKey.slice(0, boundary.index) : afterKey;
}

/** Parse a gate job's own needs list. Gates spell needs either as
 * a flow list ([...]) or a block list (- entry), depending on the
 * list's length. Throws when the job declares no needs at all. */
function gateNeeds(workflow: string, gate: string): string[] {
  const slice = jobSlice(workflow, gate);
  const bracket = /needs:\s*\[([^\]]*)\]/.exec(slice);
  if (bracket) {
    return (bracket[1] ?? "")
      .split(",")
      .map(entry => entry.trim())
      .filter(Boolean);
  }
  const block = /needs:\n((?:[ \t]+- .*\n)+)/.exec(slice);
  assert.ok(block, `${gate} must declare a needs list`);
  return (block[1] ?? "")
    .split("\n")
    .map(line => line.replace(/^[ \t]+- /, "").trim())
    .filter(Boolean);
}

test("all four ci gates directly need changes and root-static", () => {
  for (const gate of ["configs-ci-gate", "emindray-ci-gate", "ui-ci-gate", "eciperay-ci-gate"]) {
    // Parse the gate's own needs list and compare whole entries: a
    // substring search for "changes" also matches ui-changeset-check
    // and would pass a gate that had lost its real changes edge.
    const needs = gateNeeds(ciWorkflow, gate);
    assert.ok(needs.includes("changes"), `${gate} must need the changes job`);
    assert.ok(needs.includes("root-static"), `${gate} must need the root-static job`);
  }
});

test("a gate with no needs declaration does not borrow the next gate's list", () => {
  const synthetic = [
    "jobs:",
    "  configs-ci-gate:",
    "    name: configs ci-gate",
    "    runs-on: ubuntu-latest",
    "  emindray-ci-gate:",
    "    needs: [changes, root-static]",
    "",
  ].join("\n");
  assert.throws(
    () => gateNeeds(synthetic, "configs-ci-gate"),
    /must declare a needs list/,
  );
  assert.deepEqual(gateNeeds(synthetic, "emindray-ci-gate"), [
    "changes",
    "root-static",
  ]);
});

test("ci-setup cache key includes nested app patches and setup builds shared packages", () => {
  assert.ok(
    ciSetupAction.includes("packages/*/*/patches/**"),
    "cache key must hash app-local patches so a patch-only change misses the cache",
  );
  assert.ok(
    ciSetupAction.includes("npm run build --workspace=@spudly/tooling"),
    "ci-setup must build @spudly/tooling before returning",
  );
  assert.ok(
    ciSetupAction.includes("npm run build --workspace=@spudly/eslint-config"),
    "ci-setup must build @spudly/eslint-config before returning",
  );
});

test("each area lint job pins @spudly/eslint-config to its published line", () => {
  // Stephen's decisions (2026-12-30, PR #5): every area lints
  // against the published config line its own source lockfile
  // resolves, not the workspace 1.4.0 — ui 1.0.2, emindray 1.1.0,
  // eciperay 0.10.0. Assert per job, on the job's own text: a
  // whole-file count still passes when one job's pin is commented
  // out or dropped, as long as another job keeps its copy.
  const pins: [string, string][] = [
    ["ui-ci", "1.0.2"],
    ["ui-new-warnings", "1.0.2"],
    ["emindray-ci", "1.1.0"],
    ["emindray-new-warnings", "1.1.0"],
    ["eciperay-lint", "0.10.0"],
    ["eciperay-new-warnings", "0.10.0"],
  ];
  for (const [job, version] of pins) {
    const slice = jobSlice(ciWorkflow, job);
    const installLine = new RegExp(
      String.raw`^ *npm install --ignore-scripts --no-audit --no-fund @spudly/eslint-config@${version.replaceAll(".", String.raw`\.`)}$`,
      "m",
    );
    assert.ok(
      installLine.test(slice),
      `${job} must run the executable pin install for @spudly/eslint-config@${version}`,
    );
    // The pin repoints the workspace link into runner.temp; the job
    // must restore the real link before it ends, or the
    // node_modules cache it saves hands a dangling link to the
    // next job.
    assert.ok(
      slice.includes("Restore the workspace @spudly/eslint-config link"),
      `${job} must restore the workspace eslint-config link after pinning`,
    );
    assert.ok(
      slice.includes("ln -s ../../packages/configs/eslint-config"),
      `${job} restore step must repoint the link at the workspace package`,
    );
  }
});

test("configs prettier step runs from the area root with a directory target", () => {
  // A root-relative glob expands to explicit files and prettier
  // errors on parser-less ones (LICENSE, NOTICE, .gitignore); the
  // source repo ran the check from packages/configs against the
  // directory. Job-scoped: the same strings elsewhere in the
  // workflow must not satisfy this.
  const slice = jobSlice(ciWorkflow, "configs-ci");
  const prettierStep = slice.indexOf("Prettier check (configs)");
  assert.ok(prettierStep !== -1, "configs-ci must carry the Prettier check step");
  const stepText = slice.slice(prettierStep);
  assert.ok(
    stepText.includes("working-directory: packages/configs"),
    "the configs Prettier step must run from packages/configs",
  );
  assert.ok(
    stepText.includes("npx prettier --check ."),
    "the configs Prettier step must check the directory, not a glob",
  );
});

test("emindray-ci runs the area-scripts test step", () => {
  // The per-package turbo test filter does not select the area
  // root's own suites (lockfile sync, coverage ratchet); dropping
  // this step silently un-runs them.
  const slice = jobSlice(ciWorkflow, "emindray-ci");
  assert.ok(
    slice.includes("Test emindray area scripts (coverage ratchet)"),
    "emindray-ci must carry the area-scripts test step",
  );
});

test("eciperay-lint builds @spudly/ui before linting", () => {
  // Without the workspace dist, the type-aware rules resolve every
  // @spudly/ui import as an unresolved any (hundreds of
  // no-unsafe-* errors). The build must precede the lint step in
  // the same job.
  const slice = jobSlice(ciWorkflow, "eciperay-lint");
  const buildStep = slice.indexOf("Build @spudly/ui (workspace dist for consumers)");
  const lintStep = slice.indexOf("Lint affected packages");
  assert.ok(buildStep !== -1, "eciperay-lint must build @spudly/ui");
  assert.ok(lintStep !== -1, "eciperay-lint must carry the lint step");
  assert.ok(buildStep < lintStep, "the @spudly/ui build must come before the lint step");
});

test("ui changeset check requires a @spudly/ui entry in changeset contents", () => {
  assert.ok(
    ciWorkflow.includes("n==1"),
    "changeset check must read only the frontmatter block (between the first two --- lines), not the prose body",
  );
  assert.ok(
    ciWorkflow.includes(String.raw`@spudly/ui['\"]?[[:space:]]*:[[:space:]]*(major|minor|patch)`),
    "changeset check must require an exact @spudly/ui frontmatter entry with a valid release type",
  );
  assert.ok(
    ciWorkflow.includes(String.raw`grep -v '^\.changeset/README\.md$'`),
    "changeset check must exclude the changeset README (the workflow escapes the dots in its grep pattern)",
  );
});
