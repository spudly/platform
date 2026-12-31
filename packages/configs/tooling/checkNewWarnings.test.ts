import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  findNewWarnings,
  formatNewWarning,
  parseAddedLines,
  parseEslintResults,
} from './checkNewWarnings.ts';
import type {EslintFileResult} from './checkNewWarnings.ts';
import {test} from './test/nodeTest.ts';

// A two-hunk diff: line 3 is changed in the first hunk, line 12 is
// added in the second; lines 2, 4, 11 and 13 are untouched context.
const DIFF = [
  'diff --git a/src/widget.ts b/src/widget.ts',
  '--- a/src/widget.ts',
  '+++ b/src/widget.ts',
  '@@ -2,3 +2,3 @@',
  ' const before = 1;',
  '-const old = 2;',
  '+const changed = 2;',
  ' const after = 3;',
  '@@ -11,2 +11,3 @@',
  ' const context = 4;',
  '+const added = 5;',
  ' const tail = 6;',
  '',
].join('\n');

function results(messages: EslintFileResult['messages']): EslintFileResult[] {
  return [{filePath: '/repo/src/widget.ts', messages}];
}

function warning(line: number): EslintFileResult['messages'][number] {
  return {
    column: 1,
    line,
    message: 'A warning.',
    ruleId: 'some/rule',
    severity: 1,
  };
}

test('the diff parser collects exactly the added and changed lines', () => {
  assert.deepEqual(
    parseAddedLines(DIFF).get('src/widget.ts'),
    new Set([3, 12]),
  );
});

test('a warning on a changed line is reported', () => {
  const hits = findNewWarnings(
    results([warning(3)]),
    parseAddedLines(DIFF),
    '/repo',
  );
  assert.equal(hits.length, 1);
  const [hit] = hits;
  assert.ok(hit);
  assert.equal(hit.line, 3);
  assert.equal(
    formatNewWarning(hit),
    'src/widget.ts:3:1 warning A warning. (some/rule)',
  );
});

test('a warning on an added line is reported', () => {
  const hits = findNewWarnings(
    results([warning(12)]),
    parseAddedLines(DIFF),
    '/repo',
  );
  assert.equal(hits.length, 1);
});

test('a warning on an untouched line passes', () => {
  const hits = findNewWarnings(
    results([warning(2), warning(4), warning(11), warning(13)]),
    parseAddedLines(DIFF),
    '/repo',
  );
  assert.deepEqual(hits, []);
});

test('errors on changed lines are left to the plain lint step', () => {
  const error = {...warning(3), severity: 2};
  assert.deepEqual(
    findNewWarnings(results([error]), parseAddedLines(DIFF), '/repo'),
    [],
  );
});

test('warnings in files the diff does not touch are ignored', () => {
  const other: EslintFileResult[] = [
    {filePath: '/repo/src/other.ts', messages: [warning(3)]},
  ];
  assert.deepEqual(findNewWarnings(other, parseAddedLines(DIFF), '/repo'), []);
});

test('a deleted file contributes no added lines', () => {
  const deletion = [
    '--- a/src/gone.ts',
    '+++ /dev/null',
    '@@ -1,2 +0,0 @@',
    '-const a = 1;',
    '-const b = 2;',
    '',
  ].join('\n');
  assert.deepEqual(parseAddedLines(deletion).get('src/gone.ts'), undefined);
});

test('ESLint JSON output parses into file results', () => {
  const parsed = parseEslintResults(JSON.stringify(results([warning(3)])));
  assert.equal(parsed[0]?.messages[0]?.ruleId, 'some/rule');
});

test('the CLI matches warnings from a nested working directory', () => {
  // Regression: the CLI runs from an area subdirectory in the
  // monorepo, while git reports diff paths from the repository root
  // and ESLint reports absolute paths. Resolving changed lines
  // against the process cwd instead of the git toplevel made every
  // warning invisible (exit 0) from a nested directory.
  const repo = mkdtempSync(join(tmpdir(), 'check-new-warnings-'));
  try {
    // Isolate the fixture from the host's Git configuration: an
    // inherited commit.gpgSign=true with an unavailable signer (or a
    // stray global hooks path) would fail the fixture commits before
    // the CLI assertions run. The env pins an empty global config for
    // every git subprocess, and the local config disables signing
    // and hooks inside the temporary repository.
    const gitEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(repo, 'isolated-global.gitconfig'),
    };
    const git = (args: string[]) => {
      const result = spawnSync('git', args, {
        cwd: repo,
        encoding: 'utf8',
        env: gitEnv,
      });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    };
    git(['init', '-q']);
    git(['config', 'user.email', 'test@example.com']);
    git(['config', 'user.name', 'Test']);
    git(['config', 'commit.gpgSign', 'false']);
    git(['config', 'core.hooksPath', '/dev/null']);
    const widgetDir = join(repo, 'area', 'src');
    mkdirSync(widgetDir, {recursive: true});
    const widget = join(widgetDir, 'widget.ts');
    writeFileSync(widget, 'const a = 1;\n');
    git(['add', '.']);
    git(['commit', '-qm', 'base']);
    const base = git(['rev-parse', 'HEAD']).trim();
    writeFileSync(widget, 'const a = 2;\n');
    git(['commit', '-qam', 'change']);

    // A stub `npx` that answers the CLI's ESLint invocation with a
    // warning on the changed line, reported by absolute path.
    const binDir = join(repo, 'bin');
    mkdirSync(binDir);
    const eslintJson = JSON.stringify([
      {
        filePath: widget,
        messages: [
          {
            column: 1,
            line: 1,
            message: 'A warning.',
            ruleId: 'some/rule',
            severity: 1,
          },
        ],
      },
    ]);
    const stub = join(binDir, 'npx');
    writeFileSync(stub, `#!/bin/sh\nprintf '%s' '${eslintJson}'\n`);
    chmodSync(stub, 0o755);

    const require = createRequire(import.meta.url);
    const tsxCli = join(
      dirname(require.resolve('tsx/package.json')),
      'dist',
      'cli.mjs',
    );
    const cli = join(dirname(fileURLToPath(import.meta.url)), 'cli.ts');
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(repo, 'isolated-global.gitconfig'),
      PATH: `${binDir}:${process.env.PATH ?? ''}`,
    };
    delete env.GITHUB_BASE_REF;
    for (const cwd of [join(repo, 'area'), repo]) {
      const result = spawnSync(
        process.execPath,
        [tsxCli, cli, 'check-new-warnings', '--base', base],
        {cwd, encoding: 'utf8', env},
      );
      assert.equal(
        result.status,
        1,
        `cwd ${cwd}: ${result.stdout} ${result.stderr}`,
      );
      assert.match(result.stderr, /area\/src\/widget\.ts:1:1/);
    }
  } finally {
    rmSync(repo, {recursive: true, force: true});
  }
});
