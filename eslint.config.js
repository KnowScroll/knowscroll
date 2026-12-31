// @ts-check
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Network clients and provider SDKs, which only infrastructure/ and the reasoning adapters may import. */
const networkImportPaths = [
  'http',
  'https',
  'http2',
  'undici',
  'node-fetch',
  'axios',
  'got',
  'ws',
  'openai',
  '@anthropic-ai/sdk',
].flatMap((name) =>
  [name, `node:${name}`].map((path) => ({
    name: path,
    message:
      'Network clients live in infrastructure/ or reasoning/adapters/. Call a model through the reasoning harness (RECORDING_REASONING_HARNESS).',
  })),
);

/**
 * Admission proves every simulation over its whole grid, which costs tens to hundreds of
 * milliseconds per Scroll on a device without a JIT (S2.1, #254, M1). A client parses with
 * `parseDocument` / `parseBlock`. The admission entry itself is refused by dependency-cruiser
 * (`clients-never-import-scroll-admission`); these names are also still exported from the public
 * entry for compatibility, so they are refused by name here.
 */
const admissionImportPath = {
  name: '@knowscroll/scroll-model',
  importNames: ['admitDocument', 'admitBlock', 'validateDocument'],
  message:
    'Admission walks the whole grid of every simulation: not on a device. Parse with parseDocument or parseBlock.',
};

/**
 * One typed-lint engine for the whole workspace (blueprint §23): typescript-eslint with type
 * information from each package's tsconfig. Formatting rules are left to Prettier.
 */
export default defineConfig(
  globalIgnores([
    '**/dist/**',
    // The client's gallery export and the web smoke's output (generated, never committed).
    'apps/client/dist-gallery/**',
    'apps/client/test-results/**',
    'apps/client/playwright-report/**',
    '**/node_modules/**',
    '**/.expo/**',
    // The live code frame (#895): the prototype's pen, byte for byte, and its runner, plain browser script. Held to one another by
    // apps/client/platform/live-frame.test.ts, never linted or formatted.
    'apps/client/public/live-frame.js',
    // Vendored byte-for-byte from Cutroom (CF-61); integrity is checked by the `integrity` job.
    'packages/backend/src/modules/content/adapters/cutroom/wire-v1/**',
    // Owned and checked elsewhere.
    '.claude/**',
    '.githooks/**',
    'ops/**',
    'scripts/**',
    'docs/**',
    'content/**',
  ]),
  js.configs.recommended,
  comments.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['*.js', '*.cjs', 'apps/client/*.js', 'apps/client/e2e/*.mjs'] },
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.node },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: false },
      ],
      // `any` needs a written reason: an eslint-disable comment with a `--` justification.
      '@typescript-eslint/no-explicit-any': 'error',
      '@eslint-community/eslint-comments/require-description': ['error', { ignore: [] }],
      '@eslint-community/eslint-comments/disable-enable-pair': ['error', { allowWholeFile: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
    },
  },
  {
    files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Every database transaction is opened by infrastructure/postgres (withPersonalScope,
    // withTransaction), which marks it so network adapters refuse to run inside (blueprint §19).
    // This catches the direct forms of Kysely's transaction and connection APIs (dot or literal
    // bracket access, destructuring); aliasing through other variables is left to the runtime
    // network guard and review.
    files: ['apps/**/*.ts', 'packages/backend/src/**/*.ts'],
    ignores: ['packages/backend/src/infrastructure/postgres/**', '**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          'MemberExpression[property.name=/^(transaction|startTransaction|connection)$/]',
          'MemberExpression[computed=true][property.value=/^(transaction|startTransaction|connection)$/]',
          'ObjectPattern > Property[key.name=/^(transaction|startTransaction|connection)$/]',
          'ObjectPattern > Property[key.value=/^(transaction|startTransaction|connection)$/]',
        ].map((selector) => ({
          selector,
          message:
            'Open transactions and connections through infrastructure/postgres (withPersonalScope or withTransaction) so they are marked.',
        })),
      ],
    },
  },
  {
    // A model is called only through the reasoning harness (blueprint §15, §22): network clients
    // live in infrastructure/ and in the reasoning engine's provider adapters. Everything else (a
    // module's domain, application and adapters, the apps) has no global fetch, Node HTTP client
    // or provider SDK, so a role cannot reach a model API around the harness's admission, budgets,
    // attempt ledger and recording boundary. A module adapter for a non-model provider that really
    // needs the network says so with a justified `eslint-disable` (AgentMail's sender does).
    files: ['apps/**/*.ts', 'packages/backend/src/**/*.ts'],
    ignores: ['packages/backend/src/infrastructure/**', 'packages/backend/src/reasoning/adapters/**', '**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'].map((name) => ({
          name,
          message:
            'Network clients live in infrastructure/ or reasoning/adapters/. Call a model through the reasoning harness (RECORDING_REASONING_HARNESS).',
        })),
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: networkImportPaths,
        },
      ],
    },
  },
  {
    // Admission functions are not for a device (see `admissionImportPath`).
    files: ['apps/client/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}', 'packages/client-core/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { paths: [admissionImportPath] }] },
  },
  {
    // The block above replaces (not merges) the rule's options for the client app's .ts files,
    // which the network-client block also covers: they keep both lists.
    files: ['apps/client/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { paths: [admissionImportPath, ...networkImportPaths] }] },
  },
  {
    // It replaces the rule's options again, so it keeps both lists too.
    files: ['apps/client/e2e/**/*.ts'],
    ignores: ['apps/client/e2e/axe.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            admissionImportPath,
            ...networkImportPaths,
            {
              name: '@axe-core/playwright',
              message:
                "Take AxeBuilder from './axe': it waits for fades, or axe reads half-faded text as low contrast.",
            },
          ],
        },
      ],
    },
  },
  {
    // Command-line check scripts and the web smoke's static server report to the terminal.
    files: ['tests/integration/boundaries/*.mjs', 'apps/client/e2e/*.mjs'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['apps/client/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}', 'packages/client-core/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: [
      'apps/client/**/*.test.{ts,tsx}',
      'packages/ui/**/*.test.{ts,tsx}',
      '{apps/client,packages/ui}/jest.setup.js',
    ],
    languageOptions: { globals: { ...globals.jest } },
  },
  prettier,
);
