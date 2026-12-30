/**
 * Regression tests for the emindray area's relocated root-level
 * wiring (platform PR #5): the area tsconfig's project references,
 * the Jest projects and module stubs, the Playwright testDir, and
 * the web package's e2e config path all moved from the source
 * repo's packages/<pkg> layout to the area-root layout; assert the
 * referenced paths resolve so a stale packages/ segment fails here
 * instead of in a later CI round.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootWorkflowsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  ".github",
  "workflows",
);
const emindrayDir = join(rootWorkflowsDir, "..", "..", "packages", "emindray");

test("emindray tsconfig project references resolve to real packages", () => {
  // The area root tsconfig is not exercised by the workspace
  // typecheck (turbo runs each package's own script), so a stale
  // reference path would rot silently; assert every reference
  // resolves to a package tsconfig on disk.
  const areaTsconfig = JSON.parse(
    readFileSync(join(emindrayDir, "tsconfig.json"), "utf8"),
  ) as { references?: { path: string }[] };
  assert.ok(
    areaTsconfig.references && areaTsconfig.references.length > 0,
    "emindray root tsconfig must declare project references",
  );
  for (const reference of areaTsconfig.references) {
    assert.ok(
      existsSync(join(emindrayDir, reference.path, "tsconfig.json")),
      `tsconfig reference ${reference.path} must resolve to a package tsconfig`,
    );
  }
});

test("emindray relocated jest and playwright paths resolve on disk", async () => {
  const require = createRequire(import.meta.url);
  const jestConfig = require(join(emindrayDir, "jest.config.cjs")) as {
    projects: {
      rootDir: string;
      moduleNameMapper?: Record<string, string>;
    }[];
  };
  for (const project of jestConfig.projects) {
    const projectRoot = project.rootDir.replace("<rootDir>", () => emindrayDir);
    assert.ok(existsSync(projectRoot), `jest project rootDir must exist: ${project.rootDir}`);
    const stubPaths = Object.values(project.moduleNameMapper ?? {});
    for (const stubPath of stubPaths) {
      assert.ok(existsSync(stubPath), `jest module stub must exist: ${stubPath}`);
    }
  }
  // Import the Playwright config and read its resolved testDir
  // instead of scanning its source text: the value, not the
  // spelling, is the contract (design-system/no-source-reads-in-tests).
  const playwrightModule = (await import(
    pathToFileURL(join(emindrayDir, "playwright.config.ts")).href
  )) as { default: unknown };
  const exported = playwrightModule.default as {
    testDir?: string;
    default?: { testDir?: string };
  };
  const testDirValue = exported.testDir ?? exported.default?.testDir;
  assert.ok(testDirValue, "playwright config must declare a testDir");
  const testDir = testDirValue.replace(/^\.\//, "");
  assert.ok(
    existsSync(join(emindrayDir, testDir)),
    `playwright testDir must exist: ${testDir}`,
  );
  const webPkg = JSON.parse(
    readFileSync(join(emindrayDir, "web", "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  const e2eScript = webPkg.scripts?.["test:e2e"] ?? "";
  const configArg = /--config\s*(\S+)/.exec(e2eScript)?.[1];
  assert.ok(configArg, "web test:e2e must pass a playwright config path");
  assert.ok(
    existsSync(join(emindrayDir, "web", configArg)),
    `web test:e2e config must exist: ${configArg}`,
  );
});
