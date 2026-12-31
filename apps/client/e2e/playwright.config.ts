import { defineConfig, devices } from '@playwright/test';

/**
 * The web smoke (#227 review M2): Chromium over the static exports, served like the edge serves
 * them (with its headers, the Content-Security-Policy included: S1.3 review m7). `production` runs against `dist/` (the export that ships); `gallery` against
 * `dist-gallery/` (built with EXPO_PUBLIC_KS_GALLERY=1, never shipped). CI builds both first
 * (`pnpm --filter @knowscroll/client build` and `build:gallery`); browsers are installed in CI
 * only (`playwright install --with-deps chromium`).
 */
// Two local runs can share a machine by giving each its own ports and results folder; CI sets neither.
const production = Number(process.env.KS_E2E_PRODUCTION_PORT ?? 4310);
const gallery = Number(process.env.KS_E2E_GALLERY_PORT ?? 4311);

// The specs of the gallery export. Every other `*.spec.ts` here runs against the production export,
// so a new spec runs without being named.
const gallerySpecs = [
  'gallery-smoke.spec.ts',
  'scroll-gallery.spec.ts',
  'scroll-blocks.spec.ts',
  'space-gallery.spec.ts',
  'talk-gallery.spec.ts',
  'folio-gallery.spec.ts',
  'folio-v3-smoke.spec.ts',
  'picture-styles.spec.ts',
  'picture-styles-fit.spec.ts',
  'picture-styles-perf.spec.ts',
];

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // Two tests side by side, those of one file too: a CI machine has four cores, and a page that draws the Universe in
  // software keeps more than one busy. `split.mjs` reads the number here and plans each machine for it.
  workers: 2,
  fullyParallel: true,
  reporter: [['list']],
  outputDir: process.env.KS_E2E_OUTPUT_DIR ?? '../test-results',
  // Recording a trace of every test takes about a quarter of the time of the whole run. CI records none: it keeps the error
  // and the page of each failed test (`e2e-failures-…`, an artifact of the run).
  use: { ...devices['Desktop Chrome'], trace: process.env.CI ? 'off' : 'retain-on-failure' },
  projects: [
    { name: 'production', testIgnore: gallerySpecs, use: { baseURL: `http://127.0.0.1:${production}` } },
    { name: 'gallery', testMatch: gallerySpecs, use: { baseURL: `http://127.0.0.1:${gallery}` } },
  ],
  webServer: [
    {
      command: `node serve-export.mjs ../dist ${production}`,
      url: `http://127.0.0.1:${production}/index.html`,
      reuseExistingServer: false,
    },
    {
      command: `node serve-export.mjs ../dist-gallery ${gallery}`,
      url: `http://127.0.0.1:${gallery}/index.html`,
      reuseExistingServer: false,
    },
  ],
});
