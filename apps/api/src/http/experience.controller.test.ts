import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { Caller } from './callers.js';
import { ExperienceController } from './experience.controller.js';
import { scopeGuard } from './scope-guard.js';

const id = '0199a000-0000-7000-8000-000000000001';
const caller: Caller = { accountId: id, universeId: id, privacyEpoch: 1, sessionId: id, credential: 'cookie' };

async function admittedRequest(): Promise<Request> {
  const request = { path: '/v1/experience/open', headers: { 'x-ks-scope': `${id}:1` } } as unknown as Request;
  const next = vi.fn();
  await scopeGuard({
    callers: { resolve: () => Promise.resolve(caller), sessionValid: () => Promise.resolve(true) },
    logEvent: () => undefined,
  })(request, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return request;
}

function wiredController() {
  const effects = vi.fn(() => Promise.reject(new Error('No legacy effect may run for a new command')));
  const navigation = vi.fn(() => Promise.resolve({ kind: 'refused' as const, code: 'OFFER_UNAVAILABLE' as const }));
  const context = vi.fn(() => Promise.resolve({ kind: 'refused' as const, code: 'NOT_FOUND' as const }));
  const actions = vi.fn(() => Promise.resolve({ kind: 'refused' as const, code: 'ASSET_NOT_FOUND' as const }));
  return {
    controller: new ExperienceController(
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      navigation,
      navigation,
      context,
      actions,
      effects,
      effects,
    ),
    effects,
    navigation,
    context,
    actions,
  };
}

describe('The resume read', () => {
  it('answers the own next Part of the caller and maps a refusal to the shared problem', async () => {
    const effects = vi.fn(() => Promise.reject(new Error('Not for a read')));
    const resume = { assetId: id, title: 'Why the hemispheres take turns', part: 2, total: 3 };
    const read = vi.fn(() => Promise.resolve({ kind: 'read' as const, resume }));
    const controller = new ExperienceController(
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      read,
      effects,
    );
    const request = await admittedRequest();
    expect(await call(controller.resumeRoute(request), {})).toEqual({ resume });
    expect(read).toHaveBeenCalledExactlyOnceWith({
      universeId: id,
      privacyEpoch: 1,
      actor: { kind: 'account', accountId: id },
    });
    const refused = new ExperienceController(
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
      () => Promise.resolve({ kind: 'refused' as const, code: 'UNIVERSE_UNAVAILABLE' as const }),
      effects,
    );
    await expect(call(refused.resumeRoute(request), {})).rejects.toMatchObject({ code: 'UNIVERSE_UNAVAILABLE' });
    await expect(call(controller.resumeRoute({} as unknown as Request), {})).rejects.toThrow('without the scope guard');
  });
});

describe('The document read of an exposure', () => {
  const document = JSON.parse(
    readFileSync(
      new URL('../../../../packages/scroll-model/fixtures/documents/seasons-v3-ci.json', import.meta.url),
      'utf8',
    ),
  ) as never;
  const served = {
    kind: 'document' as const,
    exposureId: id,
    assetId: id,
    assetRevision: 1,
    document,
    degradedEssential: [],
  };

  function controllerReading(read: () => Promise<unknown>) {
    const effects = vi.fn(() => Promise.reject(new Error('Not for a read')));
    return new ExperienceController(
      effects,
      effects,
      effects,
      effects,
      effects,
      read as never,
      effects,
      effects,
      effects,
      effects,
      effects,
      effects,
    );
  }

  it('sends the picture style of the Scroll with its document, and none when the Scroll has none', async () => {
    const request = await admittedRequest();
    const styled = controllerReading(() => Promise.resolve({ ...served, pictureStyle: 'notebook' as const }));
    expect(await call(styled.exposureDocumentRoute(request), { exposureId: id })).toMatchObject({
      exposureId: id,
      pictureStyle: 'notebook',
    });
    const plain = controllerReading(() => Promise.resolve(served));
    const body = await call(plain.exposureDocumentRoute(request), { exposureId: id });
    expect(body).not.toHaveProperty('pictureStyle');
  });

  it('sends the live code programs the use case found, and nothing when it found none (#895)', async () => {
    const request = await admittedRequest();
    const program = { pictureId: 'orbit', program: 'kit.finish(300);', kitVersion: 'ink-sketch-r6.1' };
    const live = controllerReading(() => Promise.resolve({ ...served, livePictures: [program] }));
    expect(await call(live.exposureDocumentRoute(request), { exposureId: id })).toMatchObject({
      livePictures: [program],
    });
    const plain = controllerReading(() => Promise.resolve(served));
    expect(await call(plain.exposureDocumentRoute(request), { exposureId: id })).not.toHaveProperty('livePictures');
  });
});

describe('Explore wire dispatch and legacy compatibility', () => {
  it('routes discovery, exact return and navigation to the navigation consumer without legacy effects', async () => {
    const { controller, effects, navigation } = wiredController();
    const request = await admittedRequest();
    const unavailable = { code: 'OFFER_UNAVAILABLE' };
    await expect(
      call(controller.openExposureRoute(request), {
        commandId: id,
        target: { kind: 'discover' },
        capabilities: { documentSchemas: ['scroll-document.v1'], blocks: { fallback: [1] } },
      }),
    ).rejects.toMatchObject(unavailable);
    await expect(
      call(controller.openExposureRoute(request), {
        commandId: id,
        target: { kind: 'return', assetId: id, assetRevision: 2 },
        capabilities: { documentSchemas: ['scroll-document.v1'], blocks: { fallback: [1] } },
      }),
    ).rejects.toMatchObject(unavailable);
    await expect(
      call(controller.navigateExperienceRoute(request), {
        commandId: id,
        sessionId: id,
        expectedIntentRevision: 0,
        from: { offerId: id, exposureId: id },
        intent: { mode: 'variant', to: 'scroll' },
      }),
    ).rejects.toMatchObject(unavailable);
    expect(navigation).toHaveBeenCalledTimes(3);
    expect(effects).not.toHaveBeenCalled();
  });

  it('routes offer activation and explicit actions to their actual consumers', async () => {
    const { controller, effects } = wiredController();
    const request = await admittedRequest();
    await expect(
      call(controller.activateExposureRoute(request), {
        commandId: id,
        target: { kind: 'offer', sessionId: id, offerId: id, expectedIntentRevision: 0 },
      }),
    ).rejects.toMatchObject({ code: 'OFFER_UNAVAILABLE' });
    for (const kind of ['like', 'unlike', 'hide'] as const)
      await expect(
        call(controller.applyActionRoute(request), {
          commandId: id,
          kind,
          target: { assetId: id, assetRevision: 1 },
        }),
      ).rejects.toMatchObject({ code: 'ASSET_NOT_FOUND' });
    expect(effects).not.toHaveBeenCalled();
  });

  it('rejects a mixed activation target at validation instead of downgrading into direct effects', async () => {
    const { controller, effects } = wiredController();
    const mixed = {
      commandId: id,
      exposureId: id,
      target: { kind: 'offer' as const, sessionId: id, offerId: id, expectedIntentRevision: 0 },
    };
    await expect(call(controller.activateExposureRoute(await admittedRequest()), mixed)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(effects).not.toHaveBeenCalled();
  });

  it('routes current context and exposure-linked actions, including Save/Unsave, while rejecting malformed IDs', async () => {
    const { controller, effects } = wiredController();
    const request = await admittedRequest();
    await expect(call(controller.exposureContextRoute(request), { exposureId: id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    for (const kind of ['save', 'unsave', 'like', 'unlike', 'hide'] as const)
      await expect(
        call(controller.applyActionRoute(request), {
          commandId: id,
          kind,
          target: { assetId: id, assetRevision: 1 },
          exposureId: id,
        }),
      ).rejects.toMatchObject({ code: 'ASSET_NOT_FOUND' });
    await expect(
      call(controller.applyActionRoute(request), {
        commandId: id,
        kind: 'save',
        target: { assetId: id, assetRevision: 1 },
        exposureId: 'malformed',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(call(controller.exposureContextRoute(request), { exposureId: 'malformed' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(effects).not.toHaveBeenCalled();
  });
});

describe('versioned Saved page dispatch', () => {
  const input = { pagination: 'saved-page.v1' as const, filter: 'all' as const, limit: '20' };
  const page = {
    pagination: 'saved-page.v1' as const,
    consistency: 'live' as const,
    scope: { accountId: id, privacyEpoch: 1 },
    filter: 'all' as const,
    limit: 20,
    revision: 1,
    items: [],
    continuation: { status: 'end' as const },
  };
  function controller(reply: unknown) {
    const effects = vi.fn(() => Promise.reject(new Error('Unexpected legacy use')));
    const read = vi.fn(() => Promise.resolve({ kind: 'ok' as const, value: reply as typeof page }));
    return {
      read,
      effects,
      controller: new ExperienceController(
        effects,
        effects,
        read,
        effects,
        effects,
        effects,
        effects,
        effects,
        effects,
        effects,
        effects,
        effects,
      ),
    };
  }
  it('routes explicit paging to its read and leaves the legacy bounded use case untouched', async () => {
    const f = controller(page),
      request = await admittedRequest();
    expect(await call(f.controller.listSavedRoute(request), input)).toEqual(page);
    expect(f.read).toHaveBeenCalledOnce();
    expect(f.effects).not.toHaveBeenCalled();
  });
  it('refuses wrong scope, selection, limit, initiating cursor and legacy-shaped page replies', async () => {
    for (const reply of [
      { ...page, scope: { accountId: id, privacyEpoch: 2 } },
      { ...page, filter: 'reel' },
      { ...page, limit: 10 },
      { ...page, requestCursor: `ksp1_${'a'.repeat(70)}` },
      { revision: 1, items: [] },
    ]) {
      const f = controller(reply);
      await expect(call(f.controller.listSavedRoute(await admittedRequest()), input)).rejects.toMatchObject({
        code: 'INTERNAL',
      });
    }
  });
});
