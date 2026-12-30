/**
 * Regression tests for the consolidated root ci.yml (platform PR #5):
 * rename-safe change detection, the shared-input filter, gate
 * dependency edges, the ci-setup cache key and shared-package build,
 * the ui eslint-config pin, and the changeset content check are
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

test("all four ci gates directly need changes and root-static", () => {
  for (const gate of ["configs-ci-gate", "emindray-ci-gate", "ui-ci-gate", "eciperay-ci-gate"]) {
    const start = ciWorkflow.indexOf(`  ${gate}:`);
    assert.ok(start !== -1, `gate job ${gate} must exist`);
    // Parse the gate's own needs list and compare whole entries: a
    // substring search for "changes" also matches ui-changeset-check
    // and would pass a gate that had lost its real changes edge.
    // Gates spell needs either as a flow list ([...]) or a block
    // list (- entry), depending on the list's length.
    const jobSlice = ciWorkflow.slice(start);
    const bracket = /needs:\s*\[([^\]]*)\]/.exec(jobSlice);
    let needs: string[];
    if (bracket) {
      needs = (bracket[1] ?? "")
        .split(",")
        .map(entry => entry.trim())
        .filter(Boolean);
    } else {
      const block = /needs:\n((?:[ \t]+- .*\n)+)/.exec(jobSlice);
      assert.ok(block, `${gate} must declare a needs list`);
      needs = (block[1] ?? "")
        .split("\n")
        .map(line => line.replace(/^[ \t]+- /, "").trim())
        .filter(Boolean);
    }
    assert.ok(needs.includes("changes"), `${gate} must need the changes job`);
    assert.ok(needs.includes("root-static"), `${gate} must need the root-static job`);
  }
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

test("ui lint jobs pin @spudly/eslint-config to the published 1.0.2", () => {
  // Stephen's decision (2026-12-30, PR #5): packages/ui lints against
  // the published config line its source lockfile resolves (1.0.2 /
  // unicorn 65), not the workspace 1.4.0 — both ui lint surfaces
  // (the ui-ci lint step and ui-new-warnings) carry the pin step.
  const pinInstall =
    "npm install --ignore-scripts --no-audit --no-fund @spudly/eslint-config@1.0.2";
  const occurrences = ciWorkflow.split(pinInstall).length - 1;
  assert.ok(occurrences >= 2, "ui-ci and ui-new-warnings must both pin the published eslint-config");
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
