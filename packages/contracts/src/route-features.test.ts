import { isContractProcedure } from '@orpc/contract';
import { describe, expect, it } from 'vitest';
import { FEATURE_NAMES } from './access.js';
import { featuresOfPath, routeFeatures, routesOf } from './route-features.js';
import { apiContract } from './router.js';

/** Every path of the contract, found without the table. */
function pathsOf(contract: unknown): string[] {
  if (isContractProcedure(contract)) return [contract['~orpc'].route.path ?? 'no path'];
  return Object.values(contract as object).flatMap(pathsOf);
}

describe('which feature a route belongs to', () => {
  it('has an entry for every route of the contract', () => {
    const paths = pathsOf(apiContract);
    expect(paths.length).toBeGreaterThan(150);
    expect(
      routesOf(apiContract, routeFeatures)
        .map(({ path }) => path)
        .sort(),
    ).toEqual(paths.sort());
    for (const path of paths) expect(featuresOfPath(path.replace(/\{[^}]+\}/g, 'x')), path).toBeDefined();
    for (const feature of FEATURE_NAMES)
      expect(
        paths.flatMap((path) => featuresOfPath(path) ?? []),
        feature,
      ).toContain(feature);
  });

  it('fails for a route or a group without an entry', () => {
    const { rooms: _rooms, ...without } = routeFeatures as Record<string, unknown>;
    expect(() => routesOf(apiContract, without)).toThrow('apiContract.rooms.');
    const account = { ...(routeFeatures as { account: object }).account, access: undefined };
    expect(() => routesOf(apiContract, { ...(routeFeatures as object), account })).toThrow(
      'apiContract.account.access',
    );
  });

  it('follows the contract and not the controller', () => {
    expect(featuresOfPath('/v1/social/conversations/send')).toEqual(['talk']);
    expect(featuresOfPath('/v1/social/content-shares/create')).toEqual([]);
    expect(featuresOfPath('/v1/experience/navigate')).toEqual([]);
    expect(featuresOfPath('/v1/experience/region/open')).toEqual(['universe']);
    expect(featuresOfPath('/v1/social/visits/read')).toEqual(['universe']);
    expect(featuresOfPath('/v1/social/threads/send')).toEqual(['threads']);
    expect(featuresOfPath('/v1/rooms/watch/join')).toEqual(['rooms', 'reels']);
    expect(featuresOfPath('/v1/matchmaker/opt-in')).toEqual(['rooms']);
    expect(featuresOfPath('/v1/media/grants')).toEqual(['reels']);
    expect(featuresOfPath('/v1/account/access')).toEqual([]);
    expect(featuresOfPath('/v1/operator/access/save')).toEqual([]);
  });

  it('reads a path as Express does', () => {
    expect(featuresOfPath('/V1/Rooms/List/')).toEqual(['rooms']);
    expect(featuresOfPath('/v1/rooms/list/more')).toBeUndefined();
    expect(featuresOfPath('/v1/experience/exposures/0199/document')).toEqual([]);
    expect(featuresOfPath('/')).toBeUndefined();
  });
});
