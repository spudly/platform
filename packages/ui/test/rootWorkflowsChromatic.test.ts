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

import { load } from "js-yaml";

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

type WorkflowStep = {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
};

type WorkflowJob = {
  name?: string;
  if?: string;
  concurrency?: { group?: string; "cancel-in-progress"?: unknown };
  steps?: WorkflowStep[];
};

// Secret references are read from the PARSED publish configuration,
// never whole-file text: workflow headers legitimately quote the
// secret names in comments, so a text match cannot tell whether the
// publish step itself uses the right area's secret.
const parseWorkflow = (name: string) =>
  load(readWorkflow(name)) as { jobs?: Record<string, WorkflowJob> };

const jobById = (name: string, jobId: string): WorkflowJob => {
  const job = parseWorkflow(name).jobs?.[jobId];
  assert.ok(job, `${name}: job ${jobId} missing`);
  return job;
};

const chromaticSteps = (name: string): WorkflowStep[] =>
  Object.values(parseWorkflow(name).jobs ?? {})
    .flatMap((job) => job.steps ?? [])
    .filter((step) => typeof step.uses === "string" && step.uses.startsWith("chromaui/action"));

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
    const steps = chromaticSteps(name);
    assert.equal(steps.length, 1, `${name}: expected exactly one Chromatic action step`);
    const step = steps[0];
    assert.ok(step.with, `${name}: publish step must carry its publish configuration`);
    assert.equal(
      step.with.projectToken,
      `\${{ secrets.CHROMATIC_PROJECT_TOKEN_${area} }}`,
      `${name}: publish step must use its own area's web secret`,
    );
    assert.equal(step.with.onlyChanged, true);
    assert.equal(typeof step.with.exitOnceUploaded, "string");
  });
}

for (const [name, , area] of rnWorkflows) {
  test(`${name} publishes with its per-area RN secret name and admits dispatch`, () => {
    const workflow = readWorkflow(name);
    assert.ok(workflow.includes("workflow_dispatch:"));
    const publishJob = Object.entries(parseWorkflow(name).jobs ?? {}).find(([jobId]) =>
      jobId.startsWith("publish-"),
    );
    assert.ok(publishJob, `${name}: publish job missing`);
    assert.ok(
      publishJob[1].name?.includes("Publish RN Storybook to Chromatic"),
      `${name}: publish job name missing`,
    );
    const publishSteps = publishJob[1].steps ?? [];
    const envValues = publishSteps.flatMap((step) => Object.values(step.env ?? {}));
    assert.ok(
      envValues.includes(`\${{ secrets.CHROMATIC_RN_PROJECT_TOKEN_${area} }}`),
      `${name}: publish step env must reference its own area's RN secret`,
    );
    assert.ok(
      publishSteps.some((step) => step.run?.includes("--exit-once-uploaded")),
      `${name}: publish step must pass --exit-once-uploaded`,
    );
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
  const steps = chromaticSteps("chromatic-ui.yml");
  assert.equal(steps.length, 1);
  // The action runs from the ui workspace (the root package.json has
  // no build-storybook script); storybookConfigDir is relative to
  // that workingDir, storybookBaseDir stays repository-relative.
  const step = steps[0];
  assert.ok(step.with, "chromatic-ui: publish step must carry its publish configuration");
  assert.equal(step.with.workingDir, "packages/ui");
  assert.equal(step.with.storybookBaseDir, "packages/ui/apps/storybook-web");
  assert.equal(step.with.storybookConfigDir, "apps/storybook-web/.storybook");
});

test("emindray web Chromatic keeps its build script and working dir", () => {
  const workflow = readWorkflow("chromatic-emindray.yml");
  assert.ok(workflow.includes("workingDir: packages/emindray/web"));
  assert.ok(workflow.includes("buildScriptName: build-storybook"));
});

test("eciperay web Chromatic builds @spudly/ui before publishing", () => {
  const steps = jobById("chromatic-eciperay.yml", "chromatic-eciperay").steps ?? [];
  const buildIndex = steps.findIndex((step) =>
    step.run?.includes("npx turbo run build --filter=@spudly/ui"),
  );
  const publishIndex = steps.findIndex((step) => step.uses?.startsWith("chromaui/action"));
  assert.ok(buildIndex !== -1, "chromatic-eciperay: @spudly/ui build step missing");
  assert.ok(
    publishIndex > buildIndex,
    "chromatic-eciperay: @spudly/ui build must precede the publish step",
  );
});

test("emindray Chromatic workflows trigger on the runtime types workspace", () => {
  for (const name of ["chromatic-emindray.yml", "chromatic-rn-emindray.yml"]) {
    assert.ok(
      readWorkflow(name).includes("'packages/emindray/types/**'"),
      `${name}: types path filter missing`,
    );
  }
});

test("eciperay RN Chromatic builds @spudly/ui in both native jobs and loads .xcode.env", () => {
  for (const jobId of ["chromatic-rn-eciperay", "chromatic-rn-eciperay-ios"]) {
    const steps = jobById("chromatic-rn-eciperay.yml", jobId).steps ?? [];
    assert.ok(
      steps.some((step) => step.run?.includes("npx turbo run build --filter=@spudly/ui")),
      `chromatic-rn-eciperay: ${jobId} must build @spudly/ui after setup`,
    );
  }
  const iosSteps = jobById("chromatic-rn-eciperay.yml", "chromatic-rn-eciperay-ios").steps ?? [];
  const buildStep = iosSteps.find((step) => step.run?.includes("xcodebuild build"));
  assert.ok(buildStep?.run, "chromatic-rn-eciperay: iOS xcodebuild step missing");
  const sourceIndex = buildStep.run.indexOf(". ./.xcode.env");
  assert.ok(
    sourceIndex !== -1 && sourceIndex < buildStep.run.indexOf("xcodebuild build"),
    "chromatic-rn-eciperay: iOS build must source .xcode.env before xcodebuild",
  );
});

test("eciperay RN publish job runs when both builds succeed, even after a scope failure", () => {
  const publishJob = jobById("chromatic-rn-eciperay.yml", "publish-chromatic-rn-eciperay");
  assert.equal(
    publishJob.if,
    `${dollar}{{ !cancelled() && needs.chromatic-rn-eciperay.result == 'success' && needs.chromatic-rn-eciperay-ios.result == 'success' }}`,
  );
});

test("eciperay and emindray RN workflows trigger on patch-only PRs", () => {
  for (const name of ["chromatic-rn-eciperay.yml", "chromatic-rn-emindray.yml"]) {
    assert.ok(
      readWorkflow(name).includes("'patches/**'"),
      `${name}: patches path filter missing — patch-package patches rewrite the native dependencies both RN apps build against`,
    );
  }
});

test("eciperay and emindray RN publish jobs have their own concurrency groups, PR-cancel only", () => {
  for (const [name, jobId, area] of [
    ["chromatic-rn-eciperay.yml", "publish-chromatic-rn-eciperay", "eciperay"],
    ["chromatic-rn-emindray.yml", "publish-chromatic-rn-emindray", "emindray"],
  ] as const) {
    const publishJob = jobById(name, jobId);
    assert.ok(
      publishJob.concurrency?.group?.includes(`chromatic-rn-${area}-publish-`),
      `${name}: publish concurrency group missing`,
    );
    assert.ok(
      publishJob.concurrency?.group?.includes("github.event.pull_request.number"),
      `${name}: publish concurrency group must key by PR number or ref`,
    );
    assert.equal(
      publishJob.concurrency?.["cancel-in-progress"],
      `${dollar}{{ github.event_name == 'pull_request' }}`,
    );
  }
});

test("eciperay iOS job stubs both PostHog upload paths as executable no-ops", () => {
  const iosSteps = jobById("chromatic-rn-eciperay.yml", "chromatic-rn-eciperay-ios").steps ?? [];
  const podStep = iosSteps.find((step) => step.run?.includes("pod install"));
  assert.ok(podStep?.run, "chromatic-rn-eciperay: iOS pod install step missing");
  assert.ok(
    podStep.run.includes('upload_script="Pods/PostHog/build-tools/upload-symbols.sh"') &&
      podStep.run.includes(String.raw`printf '#!/bin/sh\nexit 0\n' > "$upload_script"`) &&
      podStep.run.includes('chmod +x "$upload_script"'),
    "chromatic-rn-eciperay: iOS job must stub the dSYM upload script unconditionally (the pod may ship it, and it shells out to the missing hog CLI)",
  );
  assert.ok(
    podStep.run.includes(String.raw`printf '#!/bin/sh\nexit 0\n' > "$HOME/.posthog/hog"`) &&
      podStep.run.includes('chmod +x "$HOME/.posthog/hog"'),
    "chromatic-rn-eciperay: iOS job must stub the hog CLI itself — posthog-xcode.sh wraps the bundle phase and exits 1 when no hog is found",
  );
});

test("ui RN publish job has its own concurrency group, PR-cancel only", () => {
  const publishJob = jobById("chromatic-rn-ui.yml", "publish-chromatic-rn-ui");
  assert.ok(
    publishJob.concurrency?.group?.includes("chromatic-rn-ui-publish-"),
    "chromatic-rn-ui: publish concurrency group missing",
  );
  assert.ok(
    publishJob.concurrency?.group?.includes("github.event.pull_request.number"),
    "chromatic-rn-ui: publish concurrency group must key by PR number or ref",
  );
  assert.equal(
    publishJob.concurrency?.["cancel-in-progress"],
    `${dollar}{{ github.event_name == 'pull_request' }}`,
  );
});
