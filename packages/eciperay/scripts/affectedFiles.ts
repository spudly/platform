/* eslint-disable test-colocation/exact-base-name -- this file is the directory's first source file, so the rule reports the i18nCatalogs.test.cjs, releaseVersionScript.test.ts, toolingStandards.test.ts, and typecheckIncremental.test.ts companions here; each is a repo-level guard with no sibling source module to colocate with (#858 tranche 53) */
import {execSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';

export type ExecDeps = {execSync: typeof execSync};

export const createDefaultExecDeps = (): ExecDeps => ({execSync});

// Changed-file paths are monorepo-root-relative: the root manifests and
// shared configs stay at the root, while this area's own configs now live
// under packages/eciperay/.
const ROOT_ALL_AFFECTING = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.base.json',
  'turbo.json',
  'eslint.config.ts',
  'knip.ts',
  '.nvmrc',
  '.npmrc',
  'packages/eciperay/tsconfig.json',
  'packages/eciperay/eslint.config.ts',
  'packages/eciperay/knip.ts',
]);

// An array, not a Set: the module-scope `new Set(...)` trips
// unicorn/no-top-level-side-effects on this changed line, and the
// two-entry lookup does not need Set semantics.
const SCRIPTS_AFFECTING = [
  'packages/eciperay/jest.config.cjs',
  'packages/eciperay/commitlint.config.cjs',
];

const IGNORED_DIRS = ['docs/', '.github/', '.husky/', 'coverage/'];

const IGNORED_FILES = new Set(['Dockerfile', 'fly.toml', 'CONTRIBUTING.md']);

export const isAllAffectingFile = (relPath: string): boolean => {
  if (ROOT_ALL_AFFECTING.has(relPath)) {
    return true;
  }
  // Shared workspace inputs: every eciperay package builds/lints/tests
  // against the shared UI and configs sources, so a change confined to
  // them must still select the full eciperay matrix (the root ci.yml
  // change filter already treats them as eciperay-affecting).
  return (
    relPath.startsWith('patches/') ||
    relPath.startsWith('packages/eciperay/test/') ||
    relPath.startsWith('packages/ui/') ||
    relPath.startsWith('packages/configs/')
  );
};

export const isScriptsAffectingFile = (relPath: string): boolean => {
  if (SCRIPTS_AFFECTING.includes(relPath)) {
    return true;
  }
  return (
    relPath.startsWith('packages/eciperay/scripts/') ||
    relPath.startsWith('packages/eciperay/eslint-rules/') ||
    // The scripts suite reads the root workflow and the shared
    // ci-setup action, so changes to them must run it even though
    // .github/ paths are otherwise ignored for workspace mapping.
    relPath.startsWith('.github/workflows/') ||
    relPath.startsWith('.github/actions/ci-setup/')
  );
};

export const isIgnoredFile = (relPath: string): boolean => {
  if (IGNORED_FILES.has(relPath) || relPath.endsWith('.md')) {
    return true;
  }
  return IGNORED_DIRS.some(dir => relPath.startsWith(dir));
};

// Workspaces sit two segments under packages/ in the monorepo
// (packages/eciperay/<name>), not one as in the standalone repo.
const WORKSPACE_FILE = /^packages\/eciperay\/([^/]+)\//u;

export const workspaceForFile = (relPath: string): string | undefined => {
  const match = WORKSPACE_FILE.exec(relPath);
  const name = match?.[1];
  return name ? `packages/eciperay/${name}` : undefined;
};

export const parseArgs = (
  argv: string[] = process.argv,
): {base?: string; all: boolean} => {
  const args = argv.slice(2);
  if (args.includes('--all')) {
    return {all: true};
  }
  const baseIndex = args.indexOf('--base');
  if (baseIndex === -1 || baseIndex + 1 >= args.length) {
    return {base: undefined, all: false};
  }
  return {base: args[baseIndex + 1], all: false};
};

/**
 * Explicit flags win, then GitHub PR env vars (origin/<base-ref>), otherwise
 * fall back to the full matrix (master pushes and local runs).
 */
export const resolveBase = (
  argv: string[] = process.argv,
  env: NodeJS.ProcessEnv = process.env,
): {base?: string; all: boolean} => {
  const flags = parseArgs(argv);
  if (flags.all || flags.base) {
    return flags;
  }
  const baseRef = env['GITHUB_BASE_REF'];
  if (env['GITHUB_EVENT_NAME'] === 'pull_request' && baseRef) {
    return {base: `origin/${baseRef}`, all: false};
  }
  return {all: true};
};

export const getChangedFiles = (
  root: string,
  baseRef: string,
  exec: typeof execSync,
): string[] => {
  // Two-dot tree diff: needs only the two trees, so it works with shallow
  // clones. Never under-includes: any changed file differs between the
  // trees (unless master already has it, when master CI ran the full
  // matrix). --no-renames reports a rename as deletion + addition, so
  // path-mapping consumers (package discovery, e2e selector) see the
  // source too. -z: NUL-delimited, never C-quoted — newline output lets
  // git quote non-ASCII paths (core.quotePath), which match no prefix
  // or glob in consumers and would silently escape coverage.
  const output = exec(`git diff --no-renames --name-only -z ${baseRef}..HEAD`, {
    encoding: 'utf8',
    cwd: root,
  });
  return output.split('\0').filter(Boolean);
};

export const writeOutput = (body: string): void => {
  const outputPath = process.env['GITHUB_OUTPUT'];
  if (outputPath) {
    appendFileSync(outputPath, body);
    return;
  }
  process.stdout.write(body);
};
