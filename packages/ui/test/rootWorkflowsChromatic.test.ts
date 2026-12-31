/**
 * Regression guard for the root Chromatic workflows (CI rewire
 * tranche 3): the six source workflows were ported to per-area
 * path-filtered files in the ROOT .github/workflows — GitHub only
 * reads that directory, so the root copies are load-bearing.
 * Assert each file's area scoping, trigger model, and per-area
 * secret names so a future edit cannot silently re-scope an
 * area's visual check. Per-package ui copies stay covered by
 * chromaticWorkflow.test.ts.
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

const readWorkflow = (name: string) => readFileSync(join(rootWorkflowsDir, name), "utf8");

const webWorkflows = [
  ["chromatic-eciperay.yml", "packages/eciperay/web/**", "ECIPERAY"],
  ["chromatic-emindray.yml", "packages/emindray/web/**", "EMINDRAY"],
  ["chromatic-ui.yml", "packages/ui/**", "UI"],
] as const;

const rnWorkflows = [
  ["chromatic-rn-eciperay.yml", "packages/eciperay/app/**", "ECIPERAY"],
  ["chromatic-rn-emindray.yml", "packages/emindray/app/**", "EMINDRAY"],
  ["chromatic-rn-ui.yml", "packages/ui/**", "UI"],
] as const;

for (const [name, areaPath] of [...webWorkflows, ...rnWorkflows]) {
  test(`${name} is path-filtered to its area and never runs on push`, () => {
    const workflow = readWorkflow(name);
    assert.ok(workflow.includes("pull_request:"), `${name}: PR trigger missing`);
    assert.ok(workflow.includes(`'${areaPath}'`), `${name}: area path filter ${areaPath} missing`);
    assert.ok(
      workflow.includes(`'.github/workflows/${name}'`),
      `${name}: self path filter missing`,
    );
    assert.doesNotMatch(
      workflow,
      /\n {2}push:/,
      `${name}: Chromatic workflows must not run on push`,
    );
  });
}

for (const [name, , area] of webWorkflows) {
  test(`${name} publishes with its per-area web secret name`, () => {
    const workflow = readWorkflow(name);
    assert.ok(workflow.includes(`secrets.CHROMATIC_PROJECT_TOKEN_${area}`));
    assert.ok(workflow.includes("exitOnceUploaded"));
    assert.ok(workflow.includes("onlyChanged: true"));
  });
}

for (const [name, , area] of rnWorkflows) {
  test(`${name} publishes with its per-area RN secret name and admits dispatch`, () => {
    const workflow = readWorkflow(name);
    assert.ok(workflow.includes("workflow_dispatch:"));
    assert.ok(workflow.includes(`secrets.CHROMATIC_RN_PROJECT_TOKEN_${area}`));
    assert.ok(workflow.includes("Publish RN Storybook to Chromatic"));
    assert.ok(workflow.includes("--exit-once-uploaded"));
  });
}

test("eciperay Chromatic workflows keep the discover-changed-area scope job", () => {
  for (const name of ["chromatic-eciperay.yml", "chromatic-rn-eciperay.yml"]) {
    const workflow = readWorkflow(name);
    assert.ok(
      workflow.includes("npx tsx scripts/discoverChangedArea.ts"),
      `${name}: scope job must invoke the monorepo-aware discover script`,
    );
    assert.ok(workflow.includes("run-visual-web"));
    assert.ok(workflow.includes("run-visual-rn"));
  }
});

test("ui web Chromatic points TurboSnap at the monorepo storybook-web root", () => {
  const workflow = readWorkflow("chromatic-ui.yml");
  assert.ok(workflow.includes("storybookBaseDir: packages/ui/apps/storybook-web"));
  assert.ok(workflow.includes("storybookConfigDir: packages/ui/apps/storybook-web/.storybook"));
});

test("emindray web Chromatic keeps its build script and working dir", () => {
  const workflow = readWorkflow("chromatic-emindray.yml");
  assert.ok(workflow.includes("workingDir: packages/emindray/web"));
  assert.ok(workflow.includes("buildScriptName: build-storybook"));
});
