/**
 * Regression guard for the root Fly workflows (monorepo CI rewire
 * tranche 4): eciperay's fly-deploy/fly-preview/fly-review/
 * fly-staging + prod-smoke and emindray's fly-deploy/
 * fly-review-apps/fly-staging were ported to per-area files in
 * the ROOT .github/workflows — GitHub only reads that directory,
 * so the root copies are the load-bearing ones. Assert each
 * file's area scoping, working directory (the moved fly.toml
 * files live in the area directories), and Fly app names/slots,
 * so a future edit cannot silently re-scope a deploy or rename
 * an app. App-name needles that contain a GitHub Actions
 * template expression build the leading "$" at runtime, the
 * rootWorkflowsProdlike pattern, so this file does not itself
 * contain a template placeholder.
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

// prod-smoke-eciperay.yml is in the Fly family (it moves with
// eciperay's deploy) but is not itself a deploy: its source never
// references FLY_API_TOKEN, so it is asserted separately below.
const flyWorkflows = [
  "fly-deploy-eciperay.yml",
  "fly-preview-eciperay.yml",
  "fly-review-eciperay.yml",
  "fly-staging-eciperay.yml",
  "fly-deploy-emindray.yml",
  "fly-review-apps-emindray.yml",
  "fly-staging-emindray.yml",
] as const;

for (const name of flyWorkflows) {
  void test(`${name} keeps the source FLY_API_TOKEN secret name`, () => {
    assert.ok(readWorkflow(name).includes("secrets.FLY_API_TOKEN"), `${name}: FLY_API_TOKEN missing`);
  });
}

test("fly-preview-eciperay deploys eciperay-next on master pushes scoped to the eciperay area", () => {
  const workflow = readWorkflow("fly-preview-eciperay.yml");
  assert.ok(workflow.includes("branches: [master]"));
  assert.ok(workflow.includes("'packages/eciperay/**'"));
  assert.ok(workflow.includes("'.github/workflows/fly-preview-eciperay.yml'"));
  assert.ok(workflow.includes("PREVIEW_APP: eciperay-next"));
  assert.ok(workflow.includes("--config fly.preview.toml"));
  assert.ok(workflow.includes("working-directory: packages/eciperay"));
});

test("fly-deploy workflows are callable/dispatched, area-scoped, and never serialize across areas", () => {
  const eciperay = readWorkflow("fly-deploy-eciperay.yml");
  const emindray = readWorkflow("fly-deploy-emindray.yml");
  for (const workflow of [eciperay, emindray]) {
    assert.ok(workflow.includes("workflow_call:"));
    assert.ok(workflow.includes("workflow_dispatch:"));
    assert.ok(workflow.includes("environment: production"));
  }
  assert.ok(eciperay.includes("group: fly-deploy-eciperay-production"));
  assert.ok(eciperay.includes("working-directory: packages/eciperay"));
  assert.ok(emindray.includes("group: fly-deploy-emindray-production"));
  assert.ok(emindray.includes("working-directory: packages/emindray"));
  assert.ok(emindray.includes("https://emindray.fly.dev"));
});

test("fly-review-eciperay pins the source app name and runs the action from the eciperay area", () => {
  const workflow = readWorkflow("fly-review-eciperay.yml");
  assert.ok(workflow.includes("'packages/eciperay/**'"));
  assert.ok(workflow.includes(`name: pr-${dollar}{{ github.event.number }}-spudly-eciperay`));
  assert.ok(workflow.includes("path: packages/eciperay"));
  assert.ok(workflow.includes("config: fly.review.toml"));
  assert.ok(workflow.includes("npx tsx scripts/discoverChangedArea.ts"));
  assert.ok(workflow.includes("working-directory: packages/eciperay"));
});

test("fly staging workflows keep their slots and deploy from their area directories", () => {
  const eciperay = readWorkflow("fly-staging-eciperay.yml");
  assert.ok(eciperay.includes("eciperay-stage-"));
  assert.ok(eciperay.includes("--config fly.review.toml"));
  assert.ok(eciperay.includes("working-directory: packages/eciperay"));
  const emindray = readWorkflow("fly-staging-emindray.yml");
  assert.ok(emindray.includes("emindray-staging-"));
  assert.ok(emindray.includes("--config fly.toml"));
  assert.ok(emindray.includes("working-directory: packages/emindray"));
  assert.ok(emindray.includes("default: master"));
});

test("fly-review-apps-emindray is path-filtered to emindray and keeps its app naming", () => {
  const workflow = readWorkflow("fly-review-apps-emindray.yml");
  assert.ok(workflow.includes("'packages/emindray/**'"));
  assert.ok(workflow.includes("-emindray"));
  assert.ok(workflow.includes("--config fly.toml"));
  assert.ok(workflow.includes("working-directory: packages/emindray"));
});

test("prod-smoke-eciperay runs from the eciperay area and reports failures through the ported action", () => {
  const workflow = readWorkflow("prod-smoke-eciperay.yml");
  assert.ok(workflow.includes("working-directory: packages/eciperay/web"));
  assert.ok(workflow.includes("working-directory: packages/eciperay/app/android"));
  assert.ok(workflow.includes("bash packages/eciperay/scripts/prod-smoke-android.sh"));
  const reports = workflow.match(/uses: \.\/.github\/actions\/report-prod-smoke-failure/g) ?? [];
  assert.equal(reports.length, 2, "both smoke jobs must report failures");
  assert.ok(workflow.includes("secrets.PACKAGES_READ_TOKEN"));
  assert.ok(!workflow.includes("FLY_API_TOKEN"), "the smoke suite is not a deploy and holds no Fly token");
});
