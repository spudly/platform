import {base, typescript} from './eslint-config/src/index.ts';

// Dogfood: this repo lints its own sources with the shared config —
// `typescript` first, then `base` (which already contains import-x,
// unicorn, the CommonJS overrides, and the coverage-ignore
// discipline) — and holds its own comments to that discipline. The
// repo consumes the side-by-side TS6/TS7 shape itself (issue #67):
// its resolvable `typescript` is TypeScript 6 (aliased to
// @typescript/typescript6) for the lint runtime, and TypeScript 7 is
// installed under the `typescript7` alias (see
// eslint-config/package.json; the consumer fixture in
// test/ts7Consumer.test.ts proves the TS7-by-path typecheck).
export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      // Real-file fixture materializations (issue #116): intentionally
      // bad code generated under eslint-config/.tmp-*/ by the
      // fixture harness and removed after the run — never lint it.
      '**/.tmp-*/**',
    ],
  },
  ...typescript,
  ...base,
  {
    // Own adoption of spudly/require-colocated-files (issue #140):
    // `base` already enables the rule at 'warn' with no options, so
    // this block re-declares it with this repo's adoption options —
    // stories off (no React components in this repo) and `ignore`
    // set to exactly the current gap list from the #140 inventory
    // (107 non-test source modules linted: 2 exempt as pure
    // re-export / pure type-only, 0 with a colocated test, 105
    // gaps below). The gate ratchets: any new module not on this
    // list reports until it gains a colocated test, and backfill
    // tranches delete entries as tests land.
    rules: {
      'spudly/require-colocated-files': [
        'warn',
        {
          stories: false,
          ignore: [
            'commitlint.config.cjs',
            'eslint.config.ts',
            'commitlint-config/index.ts',
            'commitlint-config/scripts/runTests.ts',
            'eslint-config/scripts/checkRules.ts',
            'eslint-config/scripts/checkRulesAudit.ts',
            'eslint-config/scripts/runTests.ts',
            'eslint-config/src/ast-node.ts',
            'eslint-config/src/base-core-design.ts',
            'eslint-config/src/base-core-practices.ts',
            'eslint-config/src/base-core-superseded.ts',
            'eslint-config/src/base.ts',
            'eslint-config/src/component-declaration-rule.ts',
            'eslint-config/src/component-declaration.ts',
            'eslint-config/src/component-props-tsdoc-checks.ts',
            'eslint-config/src/component-props-tsdoc-helpers.ts',
            'eslint-config/src/component-props-tsdoc-rule.ts',
            'eslint-config/src/component-props-tsdoc-visitors.ts',
            'eslint-config/src/component-props-tsdoc.ts',
            'eslint-config/src/coverage-ignore.ts',
            'eslint-config/src/exact-base-name-rule.ts',
            'eslint-config/src/import-x.ts',
            'eslint-config/src/jest.ts',
            'eslint-config/src/jsx-no-literals-ast.ts',
            'eslint-config/src/jsx-no-literals-checks.ts',
            'eslint-config/src/jsx-no-literals-config.ts',
            'eslint-config/src/jsx-no-literals-renamed.ts',
            'eslint-config/src/jsx-no-literals-report.ts',
            'eslint-config/src/jsx-no-literals-visitors.ts',
            'eslint-config/src/jsx-no-literals.ts',
            'eslint-config/src/max-comment-lines-rule.ts',
            'eslint-config/src/max-comment-lines.ts',
            'eslint-config/src/max-lines-per-function-helpers.ts',
            'eslint-config/src/max-lines-per-function-rule.ts',
            'eslint-config/src/max-lines-per-function-source.ts',
            'eslint-config/src/max-lines-per-function.ts',
            'eslint-config/src/max-ternary-depth-rule.ts',
            'eslint-config/src/max-ternary-depth.ts',
            'eslint-config/src/no-classname-outside-components-rule.ts',
            'eslint-config/src/no-classname-outside-components.ts',
            'eslint-config/src/no-create-element-bindings.ts',
            'eslint-config/src/no-create-element-collect.ts',
            'eslint-config/src/no-create-element-imports.ts',
            'eslint-config/src/no-create-element-rule.ts',
            'eslint-config/src/no-create-element-visitors.ts',
            'eslint-config/src/no-create-element.ts',
            'eslint-config/src/no-direct-stacks-rule.ts',
            'eslint-config/src/no-direct-stacks.ts',
            'eslint-config/src/no-literals-rule.ts',
            'eslint-config/src/no-margin-spacing-rule.ts',
            'eslint-config/src/no-margin-spacing.ts',
            'eslint-config/src/no-page-styling-rule.ts',
            'eslint-config/src/no-page-styling.ts',
            'eslint-config/src/no-source-reads-in-tests-fragments.ts',
            'eslint-config/src/no-source-reads-in-tests-helpers.ts',
            'eslint-config/src/no-source-reads-in-tests-rule.ts',
            'eslint-config/src/no-source-reads-in-tests-state.ts',
            'eslint-config/src/no-source-reads-in-tests-visitors.ts',
            'eslint-config/src/node.ts',
            'eslint-config/src/one-component-per-module-collect.ts',
            'eslint-config/src/one-component-per-module-detection.ts',
            'eslint-config/src/one-component-per-module-rule.ts',
            'eslint-config/src/one-component-per-module.ts',
            'eslint-config/src/react-component-detection.ts',
            'eslint-config/src/react-native-plugin/index.ts',
            'eslint-config/src/react-native-plugin/rules/no-color-literals.ts',
            'eslint-config/src/react-native-plugin/rules/no-inline-styles.ts',
            'eslint-config/src/react-native-plugin/rules/no-raw-text.ts',
            'eslint-config/src/react-native-plugin/rules/no-single-element-style-arrays.ts',
            'eslint-config/src/react-native-plugin/rules/no-unused-styles.ts',
            'eslint-config/src/react-native-plugin/rules/report-styles.ts',
            'eslint-config/src/react-native-plugin/rules/sort-styles-fix.ts',
            'eslint-config/src/react-native-plugin/rules/sort-styles-helpers.ts',
            'eslint-config/src/react-native-plugin/rules/sort-styles.ts',
            'eslint-config/src/react-native-plugin/rules/split-platform-components.ts',
            'eslint-config/src/react-native-plugin/util/Components.ts',
            'eslint-config/src/react-native-plugin/util/component-detection.ts',
            'eslint-config/src/react-native-plugin/util/component-related.ts',
            'eslint-config/src/react-native-plugin/util/component-utils.ts',
            'eslint-config/src/react-native-plugin/util/stylesheet-collection.ts',
            'eslint-config/src/react-native-plugin/util/stylesheet-context.ts',
            'eslint-config/src/react-native-plugin/util/stylesheet-declarations.ts',
            'eslint-config/src/react-native-plugin/util/stylesheet-expressions.ts',
            'eslint-config/src/react-native-plugin/util/stylesheet-references.ts',
            'eslint-config/src/react-native-plugin/util/stylesheet.ts',
            'eslint-config/src/react-native.ts',
            'eslint-config/src/react-pending.ts',
            'eslint-config/src/react.ts',
            'eslint-config/src/require-colocated-files-detection.ts',
            'eslint-config/src/require-colocated-files-rule.ts',
            'eslint-config/src/require-colocated-files.ts',
            'eslint-config/src/require-description-rule.ts',
            'eslint-config/src/spudly-plugin.ts',
            'eslint-config/src/tailwind.ts',
            'eslint-config/src/test-colocation-listing.ts',
            'eslint-config/src/test-colocation.ts',
            'eslint-config/src/typescript-prefer.ts',
            'eslint-config/src/typescript.ts',
            'eslint-config/src/unicorn-pending.ts',
            'eslint-config/src/unicorn-v73-prefer.ts',
            'eslint-config/src/unicorn-v73.ts',
            'eslint-config/src/unicorn.ts',
            'tooling/cli.ts',
            'tooling/index.ts',
            'tooling/scripts/runTests.ts',
          ],
        },
      ],
    },
  },
  {
    // Workspace package directories are named for their npm packages
    // (kebab-case: eslint-config, commitlint-config), which can never
    // satisfy unicorn/filename-case's camelCase directory check. The
    // directory names are fixed by the package names, so the rule is
    // off inside those two packages; everywhere else in the repo
    // (including packages/tooling, a single-word name) it still runs.
    files: ['eslint-config/**', 'commitlint-config/**'],
    rules: {'unicorn/filename-case': 'off'},
  },
  {
    // Config files are declarative rule tables — length is data,
    // not complexity — so max-lines is off for the eslint-config
    // package's config sources (Stephen's directive, 2026-12-12:
    // the unicorn rule table lives in a single unicorn.ts again).
    // Everywhere else in the repo max-lines still runs.
    files: ['eslint-config/src/**'],
    rules: {'max-lines': 'off'},
  },
  {
    // The tooling package is a Node CLI: `process` and console output
    // are its interface, so the browser-oriented globals and the
    // no-console rule do not apply to its executable file.
    files: ['tooling/cli.ts'],
    languageOptions: {globals: {console: 'readonly', process: 'readonly'}},
    rules: {'no-console': 'off'},
  },
];
