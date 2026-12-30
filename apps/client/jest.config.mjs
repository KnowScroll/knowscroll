import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import expoPreset from 'jest-expo/jest-preset.js';

/** three.js is ES modules; its CommonJS entry is a deprecated shim, so tests load the module build. */
const threeModule = join(dirname(createRequire(import.meta.url).resolve('three')), 'three.module.js');

/*
 * jest-expo with three additions for workspace code:
 * - `@knowscroll/contracts`, `@knowscroll/scroll-model` and `@knowscroll/scene-core` resolve to
 *   their TypeScript sources (tests never need a build; their `.js` import specifiers name `.ts`
 *   files), like Vitest and tsc do through `@knowscroll/source`;
 * - oRPC and three.js ship ES modules only, so they go through jest-expo's own Babel transform;
 * - Reanimated's worklets resolve to their JavaScript form (`packages/ui/jest.resolver.cjs`), so it runs for real.
 *
 * And one for speed: the built-ins that number-heavy code reads in its loops are handed to every module as local names
 * (`sandboxInjectedGlobals`). A test runs inside a `vm` context, where each look-up of a global costs a microsecond or
 * more, so a pixel loop calling `Math.max` took hundreds of times as long as it does anywhere else. They are the same
 * objects, so nothing behaves differently. Do not add one that a test replaces (`Date`, `performance`, timers).
 *
 * Writing a test: spy on a method of one of these (`jest.spyOn(Math, 'random')`) and do not replace the object
 * (`global.Math = ...`): a module that is already loaded keeps the first one.
 */
const babelTransform = expoPreset.transform['\\.[jt]sx?$'];
/** jest-expo turns an asset file into a module id; its list of asset types has no `.woff2` (the web app's fonts). */
const assetTransform = createRequire(import.meta.url).resolve('jest-expo/src/preset/assetFileTransformer.js');
const [nodeModulesPattern, ...otherIgnorePatterns] = expoPreset.transformIgnorePatterns;

/** The built-ins the number-heavy code reads in its loops (see the top of this file). */
const hotBuiltIns = [
  'Array',
  'Float32Array',
  'Float64Array',
  'Infinity',
  'Int32Array',
  'Math',
  'Number',
  'Uint16Array',
  'Uint32Array',
  'Uint8Array',
];

const shared = {
  rootDir: '.',
  sandboxInjectedGlobals: hotBuiltIns,
  resolver: '<rootDir>/../../packages/ui/jest.resolver.cjs',
  moduleNameMapper: {
    '^@knowscroll/contracts$': '<rootDir>/../../packages/contracts/src/index.ts',
    '^@knowscroll/scroll-model$': '<rootDir>/../../packages/scroll-model/src/index.ts',
    '^@knowscroll/scroll-model/stage$': '<rootDir>/../../packages/scroll-model/src/stage/index.ts',
    '^@knowscroll/scroll-stage$': '<rootDir>/../../packages/scroll-stage/src/index.ts',
    '^@knowscroll/scroll-stage/svg$': '<rootDir>/../../packages/scroll-stage/src/pen/svg-pen.ts',
    '^@knowscroll/scroll-stage/more-names$': '<rootDir>/../../packages/scroll-stage/src/things/more-names.ts',
    '^@knowscroll/scroll-stage/more-things$': '<rootDir>/../../packages/scroll-stage/src/things/more.ts',
    '^@knowscroll/scene-core$': '<rootDir>/../../packages/scene-core/src/index.ts',
    '^three$': threeModule,
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: { '\\.mjs$': babelTransform, '\\.woff2$': assetTransform },
  transformIgnorePatterns: [nodeModulesPattern.replace('(?!(.pnpm|', '(?!(.pnpm|@orpc|three|'), ...otherIgnorePatterns],
};

/**
 * Two projects: the native preset for the screens and the route tree, and the web preset (jsdom,
 * `.web.ts` platform files) for the web-only modules. The browser itself is covered by the
 * Playwright smoke over the production export (`e2e/`).
 */
export default {
  projects: [
    {
      ...shared,
      displayName: 'native',
      preset: 'jest-expo',
      // Babel's array destructuring reads `Symbol` twice each time. Not on the web: react-native-svg's web build
      // declares a `class Symbol`, which would clash with the local name.
      sandboxInjectedGlobals: [...hotBuiltIns, 'Symbol'],
      testMatch: [
        '<rootDir>/features/**/*.test.{ts,tsx}',
        '<rootDir>/platform/**/*.test.{ts,tsx}',
        '<rootDir>/providers/**/*.test.{ts,tsx}',
        '<rootDir>/theme/**/*.test.ts',
        '<rootDir>/e2e/*.test.ts',
      ],
      testPathIgnorePatterns: ['/node_modules/', '\\.web\\.test\\.tsx?$'],
      setupFiles: ['<rootDir>/jest.setup.js'],
    },
    {
      ...shared,
      displayName: 'web',
      preset: 'jest-expo/web',
      setupFiles: ['<rootDir>/../../packages/ui/jest.setup.web.js'],
      testMatch: ['<rootDir>/platform/**/*.web.test.{ts,tsx}'],
    },
  ],
};
