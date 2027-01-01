import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { READ_OWN_STANDING, READ_STANDING_NOW } from '@knowscroll/backend/modules/access';
import {
  FIND_OPENABLE_ASSET,
  LOCK_CURRENT_ENCOUNTERS,
  LOCK_REGION_ENCOUNTER_CANDIDATES,
  READ_DISCOVERY_CANDIDATES,
  READ_EXACT_ENCOUNTER,
  READ_LIBRARY_REELS,
  READ_OFFER_ENCOUNTER,
  READ_REEL_FOR_SCROLL,
  READ_REGION_ENCOUNTER_CANDIDATES,
} from '@knowscroll/backend/modules/content';
import { READ_SAVED_PAGE } from '@knowscroll/backend/modules/experience';
import { GEOGRAPHY_MATERIAL_CHANGE, MAY_BUILD_MAP } from '@knowscroll/backend/modules/geography';
import { MAY_OPEN } from '@knowscroll/backend/modules/operator';
import { AppModule, type ApiResources } from './app.module.js';

const resources = { config: { operatorAccounts: [], identity: {} } } as unknown as ApiResources;
const providers = AppModule.forRoot(resources).providers ?? [];

/** The reads that can hand out a Reel, written out: one that leaves the gate is missed here. */
const REEL_READS = [
  FIND_OPENABLE_ASSET,
  LOCK_CURRENT_ENCOUNTERS,
  LOCK_REGION_ENCOUNTER_CANDIDATES,
  READ_DISCOVERY_CANDIDATES,
  READ_EXACT_ENCOUNTER,
  READ_LIBRARY_REELS,
  READ_OFFER_ENCOUNTER,
  READ_REEL_FOR_SCROLL,
  READ_REGION_ENCOUNTER_CANDIDATES,
];

/** What the one provider of a token is built from. Two providers of it are an error: Nest would keep the last one in silence. */
function builtFrom(token: symbol): readonly unknown[] {
  const found = providers.filter((provider) => 'provide' in provider && provider.provide === token);
  const [only] = found;
  if (found.length !== 1 || only === undefined)
    throw new Error(`${String(token)} has ${String(found.length)} providers`);
  return ('inject' in only && only.inject) || [];
}

describe('what the API can only build with the features of the person (D-522)', () => {
  it.each(REEL_READS.map((read) => [String(read), read] as const))('%s asks for them', (_name, read) => {
    expect(builtFrom(read)).toEqual([READ_OWN_STANDING]);
  });

  it('a page of what is kept asks for them', () => {
    expect(builtFrom(READ_SAVED_PAGE)).toContain(READ_OWN_STANDING);
  });

  it('a map is only built for somebody with the Universe', () => {
    expect(builtFrom(GEOGRAPHY_MATERIAL_CHANGE)).toContain(MAY_BUILD_MAP);
    expect(builtFrom(MAY_BUILD_MAP)).toEqual([READ_OWN_STANDING]);
  });

  it('an admin’s door asks the tables and not what the process keeps', () => {
    expect(builtFrom(MAY_OPEN)).toContain(READ_STANDING_NOW);
  });
});
