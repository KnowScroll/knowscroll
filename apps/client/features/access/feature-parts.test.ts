/// <reference types="node" />
// The test reads the route files from disk; Node types are scoped to this file, not the app.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { FEATURE_PARTS, featureOfScreen, screenAddress } from './feature-parts';

const app = join(__dirname, '..', '..', 'app');
const addresses = [
  ...new Set(
    readdirSync(app, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .map((file) => screenAddress(file.replace(/\.tsx$/, ''))),
  ),
].sort();

/** The screens every person has, whatever is switched on. A new screen goes here or to a feature in `feature-parts.ts`. */
const EVERYBODYS = [
  '/',
  '/+not-found',
  '/account',
  '/account/accessibility',
  '/account/appearance',
  '/account/notifications',
  '/account/privacy',
  '/account/privacy/clear',
  '/account/privacy/delete',
  '/account/privacy/export',
  '/account/privacy/shared-links',
  '/account/privacy/visibility',
  '/account/requests',
  '/explore',
  '/friends',
  '/friends/invite',
  '/gallery',
  '/gallery-folio',
  '/gallery-scroll',
  '/gallery-space',
  '/gallery-talk',
  '/operator',
  '/operator/access',
  '/operator/reels',
  '/operator/review',
  '/operator/review/[assetId]/[revision]',
  '/recover',
  '/redeem',
  '/saved',
  '/scroll/[assetId]',
  '/signin',
  '/signin/link',
  '/welcome',
];

describe('what goes with each feature', () => {
  it('knows for every screen whose it is', () => {
    expect(addresses.filter((address) => featureOfScreen(address) === undefined)).toEqual(EVERYBODYS);
  });

  it('names only screens that exist', () => {
    const named = Object.values(FEATURE_PARTS).flatMap(({ screens }) => screens);
    expect(named.filter((own) => !addresses.some((at) => at === own || at.startsWith(`${own}/`)))).toEqual([]);
  });

  it('gives each part to one feature', () => {
    const parts = Object.values(FEATURE_PARTS).flatMap((owned) => owned.parts);
    expect(parts.filter((part, place) => parts.indexOf(part) !== place)).toEqual([]);
  });
});
