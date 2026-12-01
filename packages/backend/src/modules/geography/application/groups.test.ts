import { describe, expect, it } from 'vitest';
import type { PersonalScopeTx } from '../../identity/public.js';
import { catalogueOf } from '../domain/catalogue.js';
import type { GroupNaming } from '../domain/groups.js';
import type { GeographyPorts, StoredGroup, StoredMember, StoredSystem } from './ports.js';
import { settleGroups } from './groups.js';

/** CI fixture: three systems with authored closeness; nothing here is a person's reading or a model's output. */
const catalogue = catalogueOf([], {
  closeness: (a, b) =>
    ({ 'earth|space': 0.6, 'earth|history': 0.1, 'history|space': 0.1 })[[a, b].sort().join('|')] ?? 0,
});
const system = (n: number, systemId: string, label: string): StoredSystem => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  key: `system:${systemId}:factual`,
  systemId,
  label,
});
const EARTH = system(1, 'earth', 'Earth');
const SPACE = system(2, 'space', 'Space');
const HISTORY = system(3, 'history', 'History');

/** An in-memory store holding what `settleGroups` reads and writes. */
function storeOf(systems: StoredSystem[]) {
  const groups: StoredGroup[] = [];
  const members: StoredMember[] = [];
  const store = {
    systems: () => Promise.resolve(systems),
    grouping: () => Promise.resolve({ groups: [...groups], members: [...members] }),
    placeSecret: () => Promise.resolve('ci-secret'),
    saveGroups: (_scope: PersonalScopeTx, writes: Parameters<GeographyPorts['store']['saveGroups']>[1]) => {
      groups.push(...writes.formed);
      for (const rename of writes.renamed) {
        const index = groups.findIndex((group) => group.id === rename.id);
        groups[index] = { ...groups[index]!, ...rename };
      }
      members.push(...writes.members);
      return Promise.resolve();
    },
  };
  const ports = { store, mac: (secret: string, message: string) => `${secret}:${message}`.padEnd(64, '0') };
  return { ports: ports as unknown as Pick<GeographyPorts, 'store' | 'mac'>, groups, members };
}
const scope = {} as PersonalScopeTx;
const names = (groups: readonly StoredGroup[]) =>
  Object.fromEntries(groups.map((group) => [group.key, [group.name, group.nameSource]]));

describe('settleGroups', () => {
  it('uses a model name only for the very group the run asked about, with the stars it asked about', async () => {
    const { ports, groups } = storeOf([EARTH, SPACE]);
    // The run asked to name Earth's cluster as Earth alone; at settle Space has formed too and joined it.
    const naming: GroupNaming = {
      groups: [
        { key: 'cluster:earth', level: 'cluster', stars: ['earth'], starNames: ['Earth'], planetNames: [] },
        { key: 'supercluster:earth', level: 'supercluster', stars: ['earth', 'space'], starNames: [], planetNames: [] },
      ],
    };
    await settleGroups(ports, scope, catalogue, naming, [
      { key: 'cluster:earth', name: 'The blue planet' },
      { key: 'supercluster:earth', name: 'The natural world' },
    ]);
    expect(names(groups)).toEqual({
      'supercluster:earth': ['The natural world', 'model'],
      'cluster:earth': ['Earth', 'first_star'],
    });
  });

  it('gives each new group its first star’s name when no model named it, and stars join in the order they formed', async () => {
    const { ports, groups, members } = storeOf([EARTH, HISTORY]);
    await settleGroups(ports, scope, catalogue, undefined, undefined);
    expect(names(groups)).toEqual({
      'supercluster:earth': ['Earth', 'first_star'],
      'supercluster:history': ['History', 'first_star'],
      'cluster:earth': ['Earth', 'first_star'],
      'cluster:history': ['History', 'first_star'],
    });
    expect(members.map((member) => member.joinedOrder)).toEqual([1, 2]);
  });

  it('groups nothing twice and writes nothing when every star has its groups', async () => {
    const { ports, groups, members } = storeOf([EARTH]);
    await settleGroups(ports, scope, catalogue, undefined, undefined);
    const before = { groups: [...groups], members: [...members] };
    await settleGroups(ports, scope, catalogue, undefined, [{ key: 'cluster:earth', name: 'Renamed' }]);
    expect({ groups, members }).toEqual(before);
  });

  it('renames a group that gains a star when the model’s name passes, and refuses a clash with another group', async () => {
    const { ports, groups } = storeOf([EARTH, HISTORY]);
    await settleGroups(ports, scope, catalogue, undefined, undefined);
    const store = storeOf([EARTH, HISTORY, SPACE]);
    store.groups.push(...groups);
    store.members.push(
      { systemObjectId: EARTH.id, clusterId: groups.find((g) => g.key === 'cluster:earth')!.id, joinedOrder: 1 },
      { systemObjectId: HISTORY.id, clusterId: groups.find((g) => g.key === 'cluster:history')!.id, joinedOrder: 2 },
    );
    const naming: GroupNaming = {
      groups: [
        { key: 'supercluster:earth', level: 'supercluster', stars: ['earth', 'space'], starNames: [], planetNames: [] },
        { key: 'cluster:earth', level: 'cluster', stars: ['earth', 'space'], starNames: [], planetNames: [] },
      ],
    };
    await settleGroups(store.ports, scope, catalogue, naming, [
      { key: 'supercluster:earth', name: 'Worlds and skies' },
      // History's groups are named History: a clash, so Earth's cluster keeps its name.
      { key: 'cluster:earth', name: 'history' },
    ]);
    expect(names(store.groups)).toMatchObject({
      'supercluster:earth': ['Worlds and skies', 'model'],
      'cluster:earth': ['Earth', 'first_star'],
    });
    expect(store.members.at(-1)).toMatchObject({ systemObjectId: SPACE.id, joinedOrder: 3 });
  });
});
