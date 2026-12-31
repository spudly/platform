import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { resolveReactNativeWebEntry } from "./main.ts";

/**
 * Regression guard for the react-native-web alias fallback
 * (platform PR #7): Storybook runs from packages/emindray/web,
 * where react-native-web may be installed locally or hoisted to
 * the platform root three levels up. The resolver must prefer the
 * local entry and fall back to the root entry.
 */

const rnwEntry = join("node_modules", "react-native-web", "dist", "index.js");

function makeEntry(root: string) {
  const dir = join(root, "node_modules", "react-native-web", "dist");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.js"), "");
}

test("resolver prefers the local react-native-web entry when present", () => {
  const cwd = mkdtempSync(join(tmpdir(), "rnw-local-"));
  makeEntry(cwd);
  assert.equal(resolveReactNativeWebEntry(cwd), join(cwd, rnwEntry));
});

test("resolver falls back to the hoisted root entry when local is absent", () => {
  const root = mkdtempSync(join(tmpdir(), "rnw-root-"));
  makeEntry(root);
  const cwd = join(root, "packages", "emindray", "web");
  mkdirSync(cwd, { recursive: true });
  assert.equal(resolveReactNativeWebEntry(cwd), join(root, rnwEntry));
});
