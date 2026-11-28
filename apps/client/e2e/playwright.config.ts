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

export default defineConfig({
  testDir: '.',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  outputDir: process.env.KS_E2E_OUTPUT_DIR ?? '../test-results',
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  projects: [
    {
      name: 'production',
      testMatch: [
        'web-smoke.spec.ts',
        'auth-smoke.spec.ts',
        'account-smoke.spec.ts',
        'security-smoke.spec.ts',
        'encounter-smoke.spec.ts',
        'recording-smoke.spec.ts',
        'keep-smoke.spec.ts',
        'friends-smoke.spec.ts',
        'visit-smoke.spec.ts',
        'universe-smoke.spec.ts',
        'universe-space-smoke.spec.ts',
        'universe-planet-smoke.spec.ts',
        'universe-animations-smoke.spec.ts',
        'universe-collection-smoke.spec.ts',
        'universe-system-finds-smoke.spec.ts',
        'universe-voyage-smoke.spec.ts',
        'universe-empty-sky-smoke.spec.ts',
        'universe-outer-smoke.spec.ts',
        'universe-rail-smoke.spec.ts',
        'universe-maps-smoke.spec.ts',
        'a11y-smoke.spec.ts',
        'talk-smoke.spec.ts',
        'talk-reply-react-smoke.spec.ts',
        'talk-seen-smoke.spec.ts',
        'appearance-smoke.spec.ts',
        'thread-phone-smoke.spec.ts',
        'thread-party-smoke.spec.ts',
        'thread-whatif-smoke.spec.ts',
        'thread-calls-smoke.spec.ts',
        'thread-scroll-smoke.spec.ts',
        'share-open-smoke.spec.ts',
        'reflow-smoke.spec.ts',
        'keyboard-smoke.spec.ts',
        'privacy-smoke.spec.ts',
        'desktop-smoke.spec.ts',
        'feedback-smoke.spec.ts',
        'rooms-smoke.spec.ts',
        'rooms-sky-smoke.spec.ts',
        'rooms-launch-smoke.spec.ts',
        'rooms-watch-smoke.spec.ts',
        'rooms-feed-smoke.spec.ts',
        'rooms-tabs-smoke.spec.ts',
        'rooms-posts-smoke.spec.ts',
        'rooms-people-smoke.spec.ts',
        'rooms-scouts-smoke.spec.ts',
        'rooms-quiet-smoke.spec.ts',
        'scroll-reader-smoke.spec.ts',
        'blocks-smoke.spec.ts',
        'payoff-smoke.spec.ts',
        'reader-nav-smoke.spec.ts',
        'scroll-keep-smoke.spec.ts',
        'ask-smoke.spec.ts',
        'challenge-smoke.spec.ts',
        'simpler-smoke.spec.ts',
        'quick-answer-smoke.spec.ts',
        'reader-back-smoke.spec.ts',
        'share-moment-smoke.spec.ts',
        'scroll-fidelity-smoke.spec.ts',
        'scroll-motion-smoke.spec.ts',
        'scroll-ending-smoke.spec.ts',
        'folio-reader-smoke.spec.ts',
        'covers-smoke.spec.ts',
        'document-v3-serving-smoke.spec.ts',
        'operator-review-smoke.spec.ts',
        'made-to-order-off-smoke.spec.ts',
      ],
      use: { baseURL: `http://127.0.0.1:${production}` },
    },
    {
      name: 'gallery',
      testMatch: [
        'gallery-smoke.spec.ts',
        'scroll-gallery.spec.ts',
        'scroll-blocks.spec.ts',
        'space-gallery.spec.ts',
        'folio-gallery.spec.ts',
        'folio-v3-smoke.spec.ts',
      ],
      use: { baseURL: `http://127.0.0.1:${gallery}` },
    },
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
