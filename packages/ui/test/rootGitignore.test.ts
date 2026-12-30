/**
 * Regression test for the root .gitignore entries added for the
 * eciperay app's sensitive/generated files (platform PR #5): the
 * upload keystore, the env shim, and the temp deploy script must
 * stay ignored at their monorepo paths (packages/eciperay/app/...),
 * not the source repo's packages/app/... paths.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

const IGNORED_PATHS = [
  "packages/eciperay/app/android/app/upload-keystore.jks",
  "packages/eciperay/app/env-shim.js",
  "packages/eciperay/app/android/temp-deploy.sh",
];

test("root .gitignore ignores the eciperay app's sensitive files", () => {
  // --no-index: check the ignore rules themselves, whether or not
  // a path happens to be tracked. No -v: verbose output also lists
  // negated matches, which would let the assertions pass on paths
  // a negation pattern re-included.
  const result = spawnSync(
    "git",
    ["check-ignore", "--no-index", ...IGNORED_PATHS],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  for (const path of IGNORED_PATHS) {
    assert.ok(
      result.stdout.includes(path),
      `git check-ignore must report ${path} as ignored`,
    );
  }
});
