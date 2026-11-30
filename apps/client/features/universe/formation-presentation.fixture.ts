/**
 * An authored account whose scene holds one system (`CI system 0`) with its star and planets, and a formation story
 * served over HTTP: read, claim and acknowledge, each call recorded. Shared by the card's tests and the sky's.
 */
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import { createUniverseViewSession } from './universe-session';
import { COLLECTION_READS, fixtureAccount, fixtureId as id, sceneFixture } from './universe.fixture';

export interface FormationFixtureOptions {
  readonly reducedMotion?: boolean;
  readonly available?: boolean;
  /** The story is a new star with its first planet (`sequence.newSystem`), not a planet alone. */
  readonly newSystem?: boolean;
  /** Another device claimed the story first. */
  readonly claimedElsewhere?: boolean;
}

export function formationFixture(scopes: AccountScope[], options: FormationFixtureOptions = {}) {
  const { reducedMotion = true, available = true, newSystem = false, claimedElsewhere = false } = options;
  const world = sceneFixture(),
    recordedAt = new Date().toISOString();
  const calls: { path: string; body: Record<string, unknown>; at: number }[] = [];
  let next = 1000,
    failClaim = false;
  let sceneGate: Promise<void> | undefined;
  const fact = {
    transitionId: id(9000),
    recordedAt,
    geography: { revision: 1, structureRevision: 1, activityRevision: 0 },
    targets: [
      ...(newSystem
        ? [
            {
              objectId: id(10),
              parentId: fixtureAccount.universeId,
              kind: 'system',
              objectRevision: 1,
              label: 'CI system 0',
              truthStatus: 'factual',
            },
            {
              objectId: id(11),
              parentId: id(10),
              kind: 'star',
              objectRevision: 1,
              label: 'CI star 1',
              truthStatus: 'factual',
            },
          ]
        : []),
      {
        objectId: id(12),
        parentId: id(10),
        kind: 'planet',
        objectRevision: 1,
        label: 'CI planet 2',
        truthStatus: 'factual',
      },
    ],
    sequence: {
      kind: 'planet',
      planetId: id(12),
      ...(newSystem ? { newSystem: { systemId: id(10), starId: id(11) } } : {}),
      durationMs: 2400,
    },
  };
  let watermark = 40;
  const scope = createAccountScope({
    account: fixtureAccount,
    store: memoryStore(),
    authorization: () => undefined,
    baseUrl: 'https://formation-ui.fixture.test',
    fetch: async (request) => {
      const path = new URL(request.url).pathname,
        body = (await request.json()) as Record<string, unknown>;
      calls.push({ path, body, at: performance.now() });
      let value: unknown;
      if (path.endsWith('/formation/read'))
        value = {
          ...body,
          scope: { universeId: fixtureAccount.universeId, privacyEpoch: 1, personalWatermark: watermark },
          recordedAt: new Date().toISOString(),
          currentGeography: { revision: 3, structureRevision: 3, activityRevision: 0 },
          sceneRevision: 7,
          ...(available
            ? {
                status: 'available',
                fact,
                eligibility: { status: 'claimable', until: new Date(Date.parse(recordedAt) + 300000).toISOString() },
              }
            : { status: 'unavailable', reason: 'temporarily_unavailable' }),
        };
      else if (path.endsWith('/formation/claim')) {
        if (failClaim) throw new TypeError('Authored lost claim acknowledgement');
        const claimedAt = new Date().toISOString(),
          expiresAt = new Date(Date.parse(claimedAt) + 30000).toISOString();
        value = {
          version: body.version,
          scope: { universeId: fixtureAccount.universeId, privacyEpoch: 1, personalWatermark: (watermark = 41) },
          receipt: {
            commandId: body.commandId,
            transitionId: body.transitionId,
            attemptNonce: body.attemptNonce,
            recordedAt: claimedAt,
            ...(claimedElsewhere
              ? { outcome: 'not_claimed', reason: 'already_claimed' }
              : { outcome: 'claimed', claim: { claimId: id(950), claimedAt, expiresAt } }),
          },
          replayed: false,
          current: claimedElsewhere
            ? { status: 'final', observedAt: claimedAt, reason: 'not_claimed' }
            : { status: 'active', observedAt: claimedAt, claimId: id(950), expiresAt },
        };
      } else if (path.endsWith('/formation/acknowledge'))
        value = {
          ...body,
          scope: { universeId: fixtureAccount.universeId, privacyEpoch: 1, personalWatermark: (watermark = 42) },
          recordedAt: new Date().toISOString(),
          replayed: false,
          requestedDisposition: body.disposition,
          outcome: 'recorded',
        };
      else {
        await sceneGate;
        const reply = world.reply(path, body) as Record<string, unknown>;
        value = {
          ...reply,
          ...('personalWatermark' in reply ? { personalWatermark: watermark } : {}),
          ...(reply.scope
            ? { scope: { ...(reply.scope as Record<string, unknown>), personalWatermark: watermark } }
            : {}),
        };
      }
      return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
    },
  });
  scopes.push(scope);
  const session = createUniverseViewSession(scope, () => id(next++));
  session.configure({ detail: 'full', reducedMotion });
  return {
    scope,
    session,
    calls,
    failClaim: (value: boolean) => {
      failClaim = value;
    },
    gateScene: (value: Promise<void>) => {
      sceneGate = value;
    },
  };
}
export const pathCalls = (h: ReturnType<typeof formationFixture>, suffix: string) =>
  h.calls.filter((c) => c.path.endsWith(suffix));
