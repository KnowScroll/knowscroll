import 'reflect-metadata';
import { call } from '@orpc/server';
import { describe, expect, it } from 'vitest';
import { AccountFeaturesSchema } from '@knowscroll/contracts';
import type { ApiConfig } from '@knowscroll/backend/infrastructure/config';
import { AccountController } from './account.controller.js';

/** The features route reads nothing: every dependency is out of reach. */
const controller = new AccountController(
  {} as ApiConfig,
  undefined as never,
  undefined as never,
  undefined as never,
  undefined as never,
  undefined as never,
  undefined as never,
  undefined as never,
  undefined as never,
);

describe('GET /v1/account/features (D-436, D-536)', () => {
  it('tells an older app that no Scroll is made to order, so that it shows no way in', async () => {
    const answer = await call(controller.featuresRoute(), undefined);
    expect(AccountFeaturesSchema.parse(answer)).toEqual({ version: 'account-features.v1', madeToOrder: false });
  });
});
