/* eslint-disable test-colocation/exact-base-name -- this suite guards the typecheck scripts of every workspace package.json; there is no sibling source module named typecheckIncremental for it to colocate with (#858 tranche 51) */
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

const root = join(import.meta.dirname, '..');

type PackageJson = {scripts?: Record<string, string>};

const readPackageJson = (path: string): PackageJson =>
  JSON.parse(readFileSync(path, 'utf8')) as PackageJson;

describe('workspace typecheck scripts', () => {
  // Monorepo: the area's packages are direct children of the area root
  // (formerly <repo>/packages/*), so the area root is the packages dir.
  const packagesDir = root;
  const packageDirs = readdirSync(packagesDir, {withFileTypes: true})
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(name => ['app', 'client', 'mcp-server', 'server', 'types', 'web'].includes(name))
    .sort();

  it('covers all six workspace packages', () => {
    expect(packageDirs).toEqual([
      'app',
      'client',
      'mcp-server',
      'server',
      'types',
      'web',
    ]);
  });

  it.each(packageDirs)(
    '%s typecheck script retains --incremental',
    name => {
      const pkg = readPackageJson(join(packagesDir, name, 'package.json'));
      expect(pkg.scripts?.typecheck).toBeDefined();
      expect(pkg.scripts?.typecheck).toContain('--incremental');
    },
  );
});
