/* global __dirname -- CJS test file: __dirname is a Node runtime global that the jest eslint env does not declare */
const path = require('node:path');

// Mocked dependencies: the point is the config's own path wiring,
// not Metro's defaults. mergeConfig is a plain spread merge here —
// enough for the fields the config itself sets.
jest.mock('@react-native/metro-config', () => ({
  getDefaultConfig: () => ({
    transformer: {},
    resolver: {sourceExts: ['js', 'json']},
    serializer: {},
  }),
  mergeConfig: (base, custom) => ({
    ...base,
    ...custom,
    transformer: {...base.transformer, ...custom.transformer},
    resolver: {...base.resolver, ...custom.resolver},
    serializer: {...base.serializer, ...custom.serializer},
  }),
}));

jest.mock('@expo/metro-config/build/serializer/withExpoSerializers', () => ({
  withExpoSerializers: config => config,
}));

jest.mock('posthog-react-native/metro', () => ({
  unstableBeforeAssetSerializationDebugIdPlugin: () => {},
}));

jest.mock('./scripts/envShim.cjs', () => ({writeEnvShim: jest.fn()}));

const {writeEnvShim} = require('./scripts/envShim.cjs');
const config = require('./metro.config.cjs');
const {resolveRequest} = require('./metroResolveRequest.cjs');

const appRoot = __dirname; // packages/eciperay/app/
const areaRoot = path.resolve(appRoot, '..'); // packages/eciperay/
const platformRoot = path.resolve(appRoot, '../../..'); // monorepo root

// Regression test for the monorepo root split in metro.config.cjs:
// the env shim reads .env from the AREA root (packages/eciperay,
// beside its .env.example), while Metro's dependency lookup roots
// at the PLATFORM root, where npm hoists node_modules. The source
// layout had both in one directory; reverting to a single root
// breaks one side or the other. metroResolveRequest.test.js and
// envShim.test.js construct their own paths, so only loading the
// real config with mocked dependencies can see these choices.
describe('metro.config.cjs root split', () => {
  it('writes the env shim from the area root', () => {
    expect(writeEnvShim).toHaveBeenCalledTimes(1);
    expect(writeEnvShim).toHaveBeenCalledWith({
      monorepoRoot: areaRoot,
      outputPath: path.join(appRoot, 'env-shim.js'),
    });
  });

  it('roots Metro dependency lookup at the platform root', () => {
    expect(config.watchFolders).toEqual([platformRoot]);
    expect(config.resolver.nodeModulesPaths).toEqual([
      path.join(appRoot, 'node_modules'),
      path.join(platformRoot, 'node_modules'),
    ]);
    expect(config.resolver.extraNodeModules.react).toBe(
      path.join(platformRoot, 'node_modules', 'react'),
    );
  });

  it('points @env at the app env shim and keeps the custom resolver', () => {
    expect(config.resolver.extraNodeModules['@env']).toBe(
      path.join(appRoot, 'env-shim.js'),
    );
    expect(config.resolver.disableHierarchicalLookup).toBe(true);
    expect(config.resolver.resolveRequest).toBe(resolveRequest);
  });
});
