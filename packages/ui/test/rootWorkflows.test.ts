/**
 * Regression tests for the ROOT workflows (platform issue #2).
 *
 * The merge-guard parser hardening and the blocked-label-gate
 * coverage originally landed against the per-package copies under
 * packages/ui/.github/workflows (see test/mergeGuardWorkflow.test.ts);
 * the monorepo's load-bearing copies are the root ones, so these
 * tests read ../../../.github/workflows instead:
 *
 * 6. blocked-label-gate.yml — asserted on its load-bearing
 *    properties: it triggers on pull_request_target (so a blocked PR
 *    cannot edit the gate away on its own branch), reads the labels
 *    live through the gh api labels endpoint (not the stale event
 *    payload), and fails with exit 1 / ::error:: while the `blocked`
 *    label is present.
 * 7. merge-guard.yml — the inline check-tasks script is extracted
 *    from the workflow and run against fixture PR bodies covering
 *    the hardened parser behaviors: fence-aware HTML-comment
 *    stripping, the anchored self-referential "CI is green"
 *    exemption, fence length/closing rules, ordered-list and
 *    blockquote items, and waives that require a closing `~~`
 *    (which may sit on a wrapped continuation line).
 *
 * The extraction fails loudly if the heredoc markers move, rather
 * than passing vacuously (same rationale as
 * test/mergeGuardWorkflow.test.ts).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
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
const gateWorkflow = readFileSync(
  join(rootWorkflowsDir, "blocked-label-gate.yml"),
  "utf8",
);
const guardWorkflow = readFileSync(join(rootWorkflowsDir, "merge-guard.yml"), "utf8");

test("blocked-label-gate triggers on pull_request_target", () => {
  assert.match(
    gateWorkflow,
    /on:\s*\n\s*pull_request_target:/,
    "gate must run from the base branch's workflow definition",
  );
});

test("blocked-label-gate reads labels live via the gh api labels endpoint", () => {
  const labelsEndpoint =
    "repos/${{ github.repository }}/issues/${{ github.event.pull_request.number }}/labels";
  assert.ok(
    gateWorkflow.includes(`gh api --paginate "${labelsEndpoint}"`),
    "gate must read the PR's labels live through the gh api labels endpoint",
  );
});

test("blocked-label-gate fails while the blocked label is present", () => {
  assert.ok(
    gateWorkflow.includes("grep -qx 'blocked'"),
    "gate must test for the exact 'blocked' label",
  );
  assert.match(
    gateWorkflow,
    /::error::This PR carries the 'blocked' label/,
    "gate must report an ::error:: when the blocked label is present",
  );
  assert.match(gateWorkflow, /exit 1/, "gate must exit 1 when the blocked label is present");
});

/** Extract the blocked-label-gate's `run: |` shell script, dedented
 * the way the YAML block scalar presents it to the shell. GitHub
 * expressions (${{ ... }}) are replaced with a stub token: bash
 * cannot parse them, and the stubbed `gh` below ignores its
 * arguments, so the value carries no behaviour. */
function gateScript() {
  const marker = "        run: |\n";
  const start = gateWorkflow.indexOf(marker);
  assert.notEqual(start, -1, "blocked-label-gate run block not found");
  const lines = gateWorkflow.slice(start + marker.length).split("\n");
  const body: string[] = [];
  for (const line of lines) {
    if (line.trim() === "") {
      body.push("");
      continue;
    }
    if (!line.startsWith("          ")) break;
    body.push(line.slice(10));
  }
  while (body.length > 0 && body[body.length - 1] === "") body.pop();
  return body.join("\n").replace(/\$\{\{[^}]*\}\}/g, "stub");
}

const gateWorkdir = mkdtempSync(join(tmpdir(), "root-blocked-label-gate-"));
const gateScriptPath = join(gateWorkdir, "gate.sh");
writeFileSync(gateScriptPath, gateScript());
const gateBinDir = join(gateWorkdir, "bin");
const gateStubPath = join(gateBinDir, "gh");
// A stub `gh` that prints whatever label list the test supplies via
// STUB_GH_OUTPUT, so the gate's own shell decides the exit code.
mkdirSync(gateBinDir);
writeFileSync(gateStubPath, "#!/bin/sh\nprintf '%s' \"$STUB_GH_OUTPUT\"\n");
chmodSync(gateStubPath, 0o755);

/** Run the extracted gate script with the stubbed `gh` on PATH
 * printing `labels` (one per line). */
function runGate(labels: string) {
  return spawnSync("bash", [gateScriptPath], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${gateBinDir}:${process.env.PATH ?? ""}`,
      STUB_GH_OUTPUT: labels,
    },
  });
}

test("blocked-label-gate behaviourally fails on 'blocked' and passes without it", () => {
  const blocked = runGate("enhancement\nblocked\n");
  assert.equal(blocked.status, 1, blocked.stdout + blocked.stderr);
  assert.match(blocked.stdout + blocked.stderr, /blocked/);
  const unblocked = runGate("enhancement\ndocumentation\n");
  assert.equal(unblocked.status, 0, unblocked.stdout + unblocked.stderr);
  const noLabels = runGate("");
  assert.equal(noLabels.status, 0, noLabels.stdout + noLabels.stderr);
  // A label that merely contains the word must not trip the exact match.
  const similar = runGate("blocked-ish\n");
  assert.equal(similar.status, 0, similar.stdout + similar.stderr);
});

/** Extract the merge-guard's inline check-tasks script from the root
 * merge-guard.yml (the `<<'EOF'` heredoc), dedented the way the YAML
 * block scalar presents it to the shell. */
function guardScript() {
  const marker = "<<'EOF'";
  const start = guardWorkflow.indexOf(marker);
  assert.notEqual(start, -1, "merge-guard heredoc start not found in merge-guard.yml");
  const lines = guardWorkflow.slice(start + marker.length).split("\n");
  const end = lines.findIndex((line, idx) => idx > 0 && line.trim() === "EOF");
  assert.notEqual(end, -1, "merge-guard heredoc end not found in merge-guard.yml");
  const body = lines.slice(1, end);
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the heredoc body always has a non-blank line and /^\s*/ always matches
  const indent = /^\s*/.exec(body.find((line) => line.trim() !== "")!)![0];
  return body
    .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
    .join("\n");
}

const workdir = mkdtempSync(join(tmpdir(), "root-merge-guard-"));
const scriptPath = join(workdir, "check-tasks.mjs");
writeFileSync(scriptPath, guardScript());

/** Run the extracted guard against a fixture PR body. The script
 * takes the body file as its first argument. */
function runGuard(body: string) {
  const bodyPath = join(workdir, `body-${Math.random().toString(36).slice(2)}.md`);
  writeFileSync(bodyPath, body);
  return spawnSync(process.execPath, [scriptPath, bodyPath], { encoding: "utf8" });
}

const CHECKED = "- [x] Changeset added, or not required (docs/CI/test-only)";
const CI_GREEN_UNCHECKED = "- [ ] CI is green for the exact head commit";
const CHANGESET_UNCHECKED = "- [ ] Changeset added, or not required (docs/CI/test-only)";

test("checked items pass and ordinary unchecked items fail", () => {
  const passing = runGuard(`## Pre-merge checklist\n\n${CHECKED}\n`);
  assert.equal(passing.status, 0, passing.stderr);
  const failing = runGuard(`## Pre-merge checklist\n\n${CHANGESET_UNCHECKED}\n`);
  assert.equal(failing.status, 1);
  assert.match(failing.stderr, /Changeset added/);
});

test("an unchecked CI-green item alone passes: it is self-referential", () => {
  const result = runGuard(`## Pre-merge checklist\n\n${CI_GREEN_UNCHECKED}\n${CHECKED}\n`);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Exempt \(self-referential\)/);
});

test("a longer item starting with 'CI is green' is not exempt", () => {
  const result = runGuard(
    `## Pre-merge checklist\n\n- [ ] CI is green but the docs still need updating\n${CHECKED}\n`,
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CI is green but the docs/);
});

test("a comment marker inside a fence does not strip a genuine item after the fence", () => {
  // The `<!--` sits inside the fence and the fence closes before
  // the genuine item; a real comment follows the item. A global
  // `<!--...-->` strip would swallow everything from the fenced
  // marker through the real comment's `-->`, including the
  // genuine item — the fence-aware stripper must retain it.
  const result = runGuard(
    "```md\n<!--\n```\n- [ ] Real unchecked item\n<!-- a real comment -->\n" +
      `${CHECKED}\n`,
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Real unchecked item/);
});

test("commented-out items outside a fence are ignored, including multi-line comments", () => {
  const singleLine = runGuard(`<!-- - [ ] Commented-out item -->\n${CHECKED}\n`);
  assert.equal(singleLine.status, 0, singleLine.stderr);
  const multiLine = runGuard(
    `<!--\n- [ ] Hidden in a multi-line comment\n-->\n${CHECKED}\n`,
  );
  assert.equal(multiLine.status, 0, multiLine.stderr);
});

test("a shorter inner fence does not close a longer outer fence", () => {
  const result = runGuard(
    "````\n```\n- [ ] Still inside the outer fence\n````\n" + `${CHECKED}\n`,
  );
  assert.equal(result.status, 0, result.stderr);
});

test("unchecked items in ordered lists and blockquotes fail", () => {
  const dotOrdered = runGuard("1. [ ] Ordered item\n");
  assert.equal(dotOrdered.status, 1);
  assert.match(dotOrdered.stderr, /Ordered item/);
  const parenOrdered = runGuard("1) [ ] Paren ordered item\n");
  assert.equal(parenOrdered.status, 1);
  assert.match(parenOrdered.stderr, /Paren ordered item/);
  const quoted = runGuard("> - [ ] Quoted item\n");
  assert.equal(quoted.status, 1);
  assert.match(quoted.stderr, /Quoted item/);
});

test("a waive without a closing ~~ counts as open", () => {
  const result = runGuard(
    `- [ ] ~~Waived thing with no closing strike\n${CHECKED}\n`,
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Waived thing/);
});

test("a waive with a closing ~~ passes, including one wrapped onto a continuation line", () => {
  const sameLine = runGuard(
    `- [ ] ~~Waived thing~~ — not applicable\n${CHECKED}\n`,
  );
  assert.equal(sameLine.status, 0, sameLine.stderr);
  const wrapped = runGuard(
    `- [ ] ~~Waived thing that wraps\n  onto a continuation line~~ — not applicable\n${CHECKED}\n`,
  );
  assert.equal(wrapped.status, 0, wrapped.stderr);
});

test("a fence line with an info string does not close an open fence", () => {
  const result = runGuard(
    "```\n```js\n- [ ] Example inside the fence\n```\n- [ ] Real task\n",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Real task/);
  assert.doesNotMatch(result.stderr, /Example inside/);
});

test("a blockquoted fenced example is ignored, while a genuine quoted task still fails", () => {
  const quotedExample = runGuard(
    "> ```md\n> - [ ] Example only\n> ```\n" + `${CHECKED}\n`,
  );
  assert.equal(quotedExample.status, 0, quotedExample.stderr);
  const quotedTask = runGuard("> - [ ] Quoted item\n");
  assert.equal(quotedTask.status, 1);
  assert.match(quotedTask.stderr, /Quoted item/);
});

test("a wrapped CI-green item is still self-referential exempt", () => {
  const result = runGuard(
    `- [ ] CI is green for the exact\n  head commit.\n${CHECKED}\n`,
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Exempt \(self-referential\)/);
  const longerWrapped = runGuard(
    `- [ ] CI is green for the exact\n  head commit and screenshots attached\n${CHECKED}\n`,
  );
  assert.equal(longerWrapped.status, 1);
  assert.match(longerWrapped.stderr, /CI is green/);
});

test("a blank line ends continuation: a following paragraph does not join the item", () => {
  const result = runGuard(
    `- [ ] CI is green for the exact head commit\n\nThanks for reviewing.\n`,
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Exempt \(self-referential\)/);
});

test("contiguous wrapped lines still join the pending item", () => {
  const wrappedExempt = runGuard(
    `- [ ] CI is green for the exact\n  head commit.\n${CHECKED}\n`,
  );
  assert.equal(wrappedExempt.status, 0, wrappedExempt.stderr);
  const wrappedWaive = runGuard(
    `- [ ] ~~Waived thing that wraps\n  onto a continuation line~~ — not applicable\n${CHECKED}\n`,
  );
  assert.equal(wrappedWaive.status, 0, wrappedWaive.stderr);
});

// ---------------------------------------------------------------------------
// ci.yml regression coverage (platform PR #5 fix round): the consolidated
// workflow's load-bearing behaviors — rename-safe change detection, the
// shared-input filter, gate dependency edges, the ci-setup cache key and
// shared-package build, and the changeset content check — are asserted
// against the workflow text so a future edit cannot silently drop them.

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
  for (const token of ["patches/", "\\.npmrc", "tsconfig\\.json", "\\.prettierrc\\.json", "\\.prettierignore", "\\.nvmrc"]) {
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

test("emindray tsconfig project references resolve to real packages", () => {
  // The area root tsconfig is not exercised by the workspace
  // typecheck (turbo runs each package's own script), so a stale
  // reference path would rot silently; assert every reference
  // resolves to a package tsconfig on disk.
  const emindrayDir = join(rootWorkflowsDir, "..", "..", "packages", "emindray");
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

test("emindray relocated jest and playwright paths resolve on disk", () => {
  // The area's Jest projects, module stubs, Playwright testDir and
  // the web package's e2e config path were relocated from the source
  // repo's packages/<pkg> layout to the area-root layout; assert the
  // referenced paths exist so a stale packages/ segment fails here
  // instead of in a later CI round.
  const emindrayDir = join(rootWorkflowsDir, "..", "..", "packages", "emindray");
  const require = createRequire(import.meta.url);
  const jestConfig = require(join(emindrayDir, "jest.config.cjs")) as {
    projects: {
      rootDir: string;
      moduleNameMapper?: Record<string, string>;
    }[];
  };
  for (const project of jestConfig.projects) {
    const projectRoot = project.rootDir.replace("<rootDir>", emindrayDir);
    assert.ok(existsSync(projectRoot), `jest project rootDir must exist: ${project.rootDir}`);
    for (const stubPath of Object.values(project.moduleNameMapper ?? {})) {
      assert.ok(existsSync(stubPath), `jest module stub must exist: ${stubPath}`);
    }
  }
  const playwrightConfig = readFileSync(join(emindrayDir, "playwright.config.ts"), "utf8");
  const testDir = /testDir:\s*"\.\/([^"]+)"/.exec(playwrightConfig)?.[1];
  assert.ok(testDir, "playwright config must declare a testDir");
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

test("ui changeset check requires a @spudly/ui entry in changeset contents", () => {
  assert.ok(
    ciWorkflow.includes("n==1"),
    "changeset check must read only the frontmatter block (between the first two --- lines), not the prose body",
  );
  assert.ok(
    ciWorkflow.includes("@spudly/ui['\\\"]?[[:space:]]*:[[:space:]]*(major|minor|patch)"),
    "changeset check must require an exact @spudly/ui frontmatter entry with a valid release type",
  );
  assert.ok(
    ciWorkflow.includes("grep -v '^\\.changeset/README\\.md$'"),
    "changeset check must exclude the changeset README (the workflow escapes the dots in its grep pattern)",
  );
});
