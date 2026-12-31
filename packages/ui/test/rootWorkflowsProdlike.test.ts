/**
 * Regression guard for the standalone e2e-prodlike workflow
 * (platform PR #7, tranche 2b): unlike the folded suites it keeps
 * its own file because its triggers cannot be expressed in the
 * consolidated ci.yml. Assert its triggers, target wiring, and
 * working directory so a future edit cannot silently re-scope it.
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
const prodlike = readFileSync(join(rootWorkflowsDir, "e2e-prodlike.yml"), "utf8");

test("e2e-prodlike runs on master pushes scoped to web/server, dispatch, and a weekly schedule", () => {
  assert.ok(prodlike.includes("branches: [master]"));
  assert.ok(prodlike.includes("'packages/eciperay/web/**'"));
  assert.ok(prodlike.includes("'packages/eciperay/server/**'"));
  assert.ok(prodlike.includes("workflow_dispatch:"));
  assert.ok(prodlike.includes("schedule:"));
  assert.ok(prodlike.includes("cancel-in-progress: false"));
});

test("e2e-prodlike wires the base_url input through the repo variable to the run env", () => {
  assert.ok(prodlike.includes("base_url:"));
  // The needle is a GitHub Actions template expression; build the
  // leading "$" at runtime so this source file does not itself
  // contain a template placeholder (no-template-curly-in-string).
  const dollar = String.fromCodePoint(36);
  assert.ok(prodlike.includes(`${dollar}{{ inputs.base_url || vars.E2E_PRODLIKE_BASE_URL }}`));
  assert.ok(prodlike.includes("E2E_PRODLIKE_BASE_URL:"));
});

test("e2e-prodlike runs Playwright from packages/eciperay/web", () => {
  const occurrences = prodlike.match(/working-directory: packages\/eciperay\/web/g) ?? [];
  assert.ok(
    occurrences.length >= 2,
    "install and test steps must both run from packages/eciperay/web",
  );
  assert.ok(prodlike.includes("npm run test:e2e:prodlike"));
});
