import {base} from '@spudly/eslint-config';

import type {Linter} from 'eslint';

// Root config for repo-level files only. Per-area configs live in
// packages/<group>/eslint.config.ts and are consolidated in Phase 2.
const config: Linter.Config[] = [...base];

export default config;
