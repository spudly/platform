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
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

void test("blocked-label-gate triggers on pull_request_target", () => {
  assert.match(
    gateWorkflow,
    /on:\s*\n\s*pull_request_target:/,
    "gate must run from the base branch's workflow definition",
  );
});

void test("blocked-label-gate reads labels live via the gh api labels endpoint", () => {
  const labelsEndpoint =
    "repos/${{ github.repository }}/issues/${{ github.event.pull_request.number }}/labels";
  assert.ok(
    gateWorkflow.includes(`gh api --paginate "${labelsEndpoint}"`),
    "gate must read the PR's labels live through the gh api labels endpoint",
  );
});

void test("blocked-label-gate fails while the blocked label is present", () => {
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

void test("checked items pass and ordinary unchecked items fail", () => {
  const passing = runGuard(`## Pre-merge checklist\n\n${CHECKED}\n`);
  assert.equal(passing.status, 0, passing.stderr);
  const failing = runGuard(`## Pre-merge checklist\n\n${CHANGESET_UNCHECKED}\n`);
  assert.equal(failing.status, 1);
  assert.match(failing.stderr, /Changeset added/);
});

void test("an unchecked CI-green item alone passes: it is self-referential", () => {
  const result = runGuard(`## Pre-merge checklist\n\n${CI_GREEN_UNCHECKED}\n${CHECKED}\n`);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Exempt \(self-referential\)/);
});

void test("a longer item starting with 'CI is green' is not exempt", () => {
  const result = runGuard(
    `## Pre-merge checklist\n\n- [ ] CI is green but the docs still need updating\n${CHECKED}\n`,
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CI is green but the docs/);
});

void test("a comment marker inside a fence does not strip the fenced checklist", () => {
  const result = runGuard(
    "```md\n<!--\n- [ ] Example item inside the fence\n-->\n```\n- [ ] Real unchecked item\n",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Real unchecked item/);
  assert.doesNotMatch(result.stderr, /Example item/);
});

void test("commented-out items outside a fence are ignored, including multi-line comments", () => {
  const singleLine = runGuard(`<!-- - [ ] Commented-out item -->\n${CHECKED}\n`);
  assert.equal(singleLine.status, 0, singleLine.stderr);
  const multiLine = runGuard(
    `<!--\n- [ ] Hidden in a multi-line comment\n-->\n${CHECKED}\n`,
  );
  assert.equal(multiLine.status, 0, multiLine.stderr);
});

void test("a shorter inner fence does not close a longer outer fence", () => {
  const result = runGuard(
    "````\n```\n- [ ] Still inside the outer fence\n````\n" + `${CHECKED}\n`,
  );
  assert.equal(result.status, 0, result.stderr);
});

void test("unchecked items in ordered lists and blockquotes fail", () => {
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

void test("a waive without a closing ~~ counts as open", () => {
  const result = runGuard(
    `- [ ] ~~Waived thing with no closing strike\n${CHECKED}\n`,
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Waived thing/);
});

void test("a waive with a closing ~~ passes, including one wrapped onto a continuation line", () => {
  const sameLine = runGuard(
    `- [ ] ~~Waived thing~~ — not applicable\n${CHECKED}\n`,
  );
  assert.equal(sameLine.status, 0, sameLine.stderr);
  const wrapped = runGuard(
    `- [ ] ~~Waived thing that wraps\n  onto a continuation line~~ — not applicable\n${CHECKED}\n`,
  );
  assert.equal(wrapped.status, 0, wrapped.stderr);
});
