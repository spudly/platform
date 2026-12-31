/**
 * Regression guard for the root Release workflows (monorepo CI rewire
 * tranche 5): the four source repos' release.yml files were replaced
 * by one root release.yml (the eciperay changesets -> resolve ->
 * deploy -> prod-smoke chain as the main flow) plus the standalone
 * callable android-deploy-eciperay.yml that the source release
 * workflow called. GitHub only reads the ROOT .github/workflows, so
 * the root copies are the load-bearing ones. Assert the trigger,
 * the monorepo script paths, the per-area called workflows, and
 * the prod-smoke-after-deploy wiring, so a future edit cannot
 * silently re-scope the release or drop the smoke gate. Needles
 * that contain a GitHub Actions template expression build the
 * leading "$" at runtime, the rootWorkflowsProdlike pattern, so
 * this file does not itself contain a template placeholder.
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

const dollar = String.fromCodePoint(36);

test("release runs the changesets flow on master pushes with the root version script", () => {
  const workflow = readWorkflow("release.yml");
  assert.ok(workflow.includes("branches: [master]"));
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("group: release-production"));
  assert.ok(workflow.includes("uses: changesets/action@v2"));
  assert.ok(workflow.includes("version-script: npm run release:version"));
  assert.ok(
    workflow.includes("publish-script: npx tsx packages/eciperay/scripts/changesetRelease.ts"),
  );
  assert.ok(workflow.includes("secrets.PACKAGES_READ_TOKEN"));
});

test("release determines the published tag from the eciperay app package", () => {
  const workflow = readWorkflow("release.yml");
  assert.ok(workflow.includes("require('./packages/eciperay/app/package.json').version"));
  assert.ok(workflow.includes("steps.changesets.outputs.has-changesets == 'false'"));
});

test("release resolves deploy targets with the monorepo resolve script", () => {
  const workflow = readWorkflow("release.yml");
  assert.ok(
    workflow.includes("npx tsx packages/eciperay/scripts/resolveDeployTargetsCli.ts"),
  );
  assert.ok(workflow.includes("deploy_fly:"));
  assert.ok(workflow.includes("deploy_android:"));
});

test("release deploys through the per-area called workflows off the release tag", () => {
  const workflow = readWorkflow("release.yml");
  assert.ok(workflow.includes("uses: ./.github/workflows/fly-deploy-eciperay.yml"));
  assert.ok(workflow.includes("uses: ./.github/workflows/android-deploy-eciperay.yml"));
  assert.ok(workflow.includes("play_track: internal"));
  assert.ok(workflow.includes(`ref: ${dollar}{{ needs.release.outputs.tag }}`));
});

test("release wires prod-smoke after the deploy jobs, as the source did", () => {
  const workflow = readWorkflow("release.yml");
  assert.ok(workflow.includes("uses: ./.github/workflows/prod-smoke-eciperay.yml"));
  assert.ok(workflow.includes("needs: [release, deploy-fly, deploy-android]"));
  assert.ok(workflow.includes("needs.deploy-fly.result == 'success'"));
  assert.ok(workflow.includes("needs.deploy-android.result == 'success'"));
});

test("release header flags the unported flows as open decisions for Stephen", () => {
  const workflow = readWorkflow("release.yml");
  for (const decision of ["OPEN DECISION 1", "OPEN DECISION 2", "OPEN DECISION 3", "OPEN DECISION 4"]) {
    assert.ok(workflow.includes(decision), `release.yml: ${decision} flag missing`);
  }
  assert.ok(workflow.includes("changeset publish"));
  assert.ok(workflow.includes("production` branch"));
});

test("android-deploy-eciperay is callable, area-scoped, and keeps the Play package name", () => {
  const workflow = readWorkflow("android-deploy-eciperay.yml");
  assert.ok(workflow.includes("workflow_call:"));
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("working-directory: packages/eciperay/app/android"));
  assert.ok(
    workflow.includes("packages/eciperay/app/android/app/upload-keystore.jks"),
  );
  assert.ok(
    workflow.includes(
      "packages/eciperay/app/android/app/build/outputs/bundle/release/app-release.aab",
    ),
  );
  assert.ok(workflow.includes("packageName: com.eciperay"));
  assert.ok(workflow.includes("secrets.ANDROID_KEYSTORE_BASE64"));
  assert.ok(workflow.includes("secrets.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"));
  assert.ok(workflow.includes(`-PVERSION_CODE=${dollar}{{`));
  assert.ok(workflow.includes("group: android-deploy-eciperay-"));
});
