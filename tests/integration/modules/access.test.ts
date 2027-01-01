import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { ADMIN_GROUP_ID, byFeature, type AccessChange } from '@knowscroll/contracts';
import { accessCases, personOf } from '../support/access.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';

/** Feature control (#1132, D-522) against a real PostgreSQL 16 database: the release default, saves, history and the last admin. */
describe('feature control (real database)', () => {
  let database: TestDatabase<Database>;
  let access: ReturnType<typeof accessCases>;
  let asha: FixturePerson;
  let ravi: FixturePerson;
  let mina: FixturePerson;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('access');
    access = accessCases(database.db);
    [asha, ravi, mina] = [await seedPerson(database.db), await seedPerson(database.db), await seedPerson(database.db)];
  });
  afterAll(() => database.drop());

  const group = (groupId: string, to: string | null): AccessChange => ({ thing: 'group', groupId, to });
  const member = (groupId: string, person: FixturePerson, to = true): AccessChange => ({
    thing: 'member',
    groupId,
    accountId: person.accountId,
    to,
  });
  const everybody = (feature: 'talk' | 'reels' | 'threads' | 'rooms', to: boolean): AccessChange => ({
    thing: 'feature_everybody',
    feature,
    to,
  });
  const saved = async (...changes: AccessChange[]) => {
    const result = await access.change(asha.accountId, ...changes);
    if (result.status !== 'saved') throw new Error(JSON.stringify(result));
    return result;
  };

  it('gives the features of the first day to everybody, and has no admin', async () => {
    const firstDay = { reels: 'on', universe: 'on', talk: 'on', threads: 'on', rooms: 'on' };
    expect(await access.standing(asha.accountId)).toMatchObject({ admin: false, features: firstDay });
    expect(await access.standing(randomUUID())).toMatchObject({ admin: false, features: firstDay });
    expect(await access.report()).toMatchObject({ revision: 0, people: 3, admins: 0, removed: [] });
    expect(await access.change(asha.accountId, everybody('reels', false))).toEqual({ status: 'not_admin' });
    expect(await access.revision()).toBe(0);
  });

  it('makes the first admin from the server, once', async () => {
    expect(await access.grantAdmin(asha.accountId)).toBe('granted');
    expect(await access.grantAdmin(asha.accountId)).toBe('already_admin');
    expect(await access.grantAdmin(randomUUID())).toBe('person_missing');
    expect((await access.standing(asha.accountId)).admin).toBe(true);
    const { entries } = await access.read.history(asha.authority, { before: null, limit: 10 });
    expect(entries).toMatchObject([
      {
        revision: 1,
        by: { kind: 'server', name: 'cli:test' },
        items: [
          { thing: 'member', groupId: ADMIN_GROUP_ID, person: personOf(asha.accountId), before: false, after: true },
        ],
      },
    ]);
  });

  it('refuses to remove the last admin, also when their group is all that is left', async () => {
    expect(await access.change(asha.accountId, member(ADMIN_GROUP_ID, asha, false))).toEqual({
      status: 'refused',
      refusal: { reason: 'last_admin' },
    });
    expect((await access.standing(asha.accountId)).admin).toBe(true);
  });

  it('gives Talk to a group: the numbers, the answers, and the overview agree', async () => {
    const testers = randomUUID();
    const changes = [
      group(testers, 'Testers'),
      member(testers, ravi),
      everybody('rooms', false),
      everybody('threads', false),
      everybody('talk', false),
      { thing: 'feature_group', feature: 'talk', groupId: testers, to: true },
      { thing: 'feature_others', feature: 'rooms', to: 'hidden' },
    ] satisfies AccessChange[];
    const seenRevision = await access.revision();
    const look = await access.look(
      { kind: 'admin', accountId: asha.accountId, seenRevision },
      { kind: 'changes', changes },
    );
    const impact = [
      { feature: 'talk', gain: 0, lose: 1 },
      { feature: 'threads', gain: 0, lose: 2 },
      { feature: 'rooms', gain: 0, lose: 2 },
    ];
    expect(look).toEqual({ status: 'ready', impact, laterChanges: [] });
    expect(await access.revision()).toBe(seenRevision);
    expect(await saved(...changes)).toEqual({
      status: 'saved',
      revision: seenRevision + 1,
      impact,
      laterChanges: [],
    });
    expect((await access.standing(asha.accountId)).features).toEqual(byFeature(() => 'on'));
    expect((await access.standing(ravi.accountId)).features).toMatchObject({ talk: 'on', threads: 'coming' });
    expect((await access.standing(mina.accountId)).features).toMatchObject({ talk: 'coming', rooms: 'hidden' });

    const overview = await access.read.overview();
    expect(overview).toMatchObject({
      people: 3,
      groups: [
        { groupId: ADMIN_GROUP_ID, people: 1 },
        { groupId: testers, name: 'Testers', people: 1 },
      ],
    });
    expect(overview.features.find(({ feature }) => feature === 'talk')).toMatchObject({
      everybody: false,
      groupIds: [testers],
      people: 2,
    });
    expect(
      await access.read.groupPeople(asha.authority, { groupId: testers, words: '', after: null, limit: 10 }),
    ).toMatchObject({ total: 1, people: [{ person: personOf(ravi.accountId), otherGroupIds: [] }], next: null });
    expect(await access.report()).toMatchObject({
      features: expect.arrayContaining([
        expect.objectContaining({ feature: 'talk', goesTo: ['Testers'], people: 2, days: 0 }),
        expect.objectContaining({ feature: 'rooms', goesTo: 'nobody', people: 1 }),
      ]) as unknown,
    });
  });

  it('puts back one change and not what came after it, and says what later changes touched', async () => {
    const first = await saved(everybody('reels', false));
    const second = await saved({ thing: 'feature_others', feature: 'reels', to: 'hidden' });
    const back = await access.putBack(asha.accountId, first.revision);
    expect(back).toMatchObject({ status: 'saved', impact: [{ feature: 'reels', gain: 2, lose: 0 }], laterChanges: [] });
    const third = await saved(everybody('reels', false));
    const seenRevision = await access.revision();
    expect(
      await access.look(
        { kind: 'admin', accountId: asha.accountId, seenRevision },
        { kind: 'put_back', revision: first.revision },
      ),
    ).toMatchObject({ status: 'ready', laterChanges: [third.revision, third.revision - 1] });
    await access.putBack(asha.accountId, third.revision);
    const { features } = await access.standing(mina.accountId);
    expect(features.reels).toBe('on');
    const { entries } = await access.read.history(asha.authority, { before: null, limit: 1 });
    expect(entries).toMatchObject([
      { putsBack: third.revision, by: { kind: 'admin', person: personOf(asha.accountId) } },
    ]);
    expect(second.revision).toBe(first.revision + 1);
    expect(await access.putBack(asha.accountId, 9_999)).toEqual({
      status: 'refused',
      refusal: { reason: 'change_missing' },
    });
  });

  it('warns that putting back a new group takes away what was done with it since', async () => {
    const helpers = randomUUID();
    const made = await saved(group(helpers, 'Helpers'));
    const filled = await saved(member(helpers, ravi));
    const given = await saved({ thing: 'feature_group', feature: 'talk', groupId: helpers, to: true });
    await saved(group(randomUUID(), 'Another'));
    expect(await access.putBack(asha.accountId, made.revision)).toMatchObject({
      status: 'saved',
      laterChanges: [given.revision, filled.revision],
    });
    expect((await access.read.overview()).groups.map(({ groupId }) => groupId)).not.toContain(helpers);
  });

  it('brings a deleted group back with its people and features, without those whose account is closed', async () => {
    const family = randomUUID();
    await saved(group(family, 'Family'), member(family, ravi), member(family, mina), {
      thing: 'feature_group',
      feature: 'talk',
      groupId: family,
      to: true,
    });
    const gone = await saved(group(family, null));
    expect(gone.impact).toEqual([{ feature: 'talk', gain: 0, lose: 1 }]);
    await database.db
      .updateTable('identity.accounts')
      .set({ status: 'suspended' })
      .where('id', '=', mina.accountId)
      .execute();
    expect(await access.putBack(asha.accountId, gone.revision)).toMatchObject({ status: 'saved' });
    const overview = await access.read.overview();
    expect(overview.groups).toContainEqual({ groupId: family, name: 'Family', people: 1 });
    expect(await access.change(asha.accountId, member(family, mina))).toEqual({
      status: 'refused',
      refusal: { reason: 'person_missing' },
    });
    await database.db
      .updateTable('identity.accounts')
      .set({ status: 'active' })
      .where('id', '=', mina.accountId)
      .execute();
  });

  it('lets one of two admins who save at the same time through, and tells the other what changed', async () => {
    await saved(member(ADMIN_GROUP_ID, mina));
    const seenRevision = await access.revision();
    const results = await Promise.all(
      [asha, mina].map(({ accountId }, n) =>
        access.save(
          { kind: 'admin', accountId, seenRevision },
          { kind: 'changes', changes: [group(randomUUID(), `Group ${String(n)}`)] },
        ),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual(['saved', 'stale']);
    const stale = results.find(({ status }) => status === 'stale');
    expect(stale).toMatchObject({ revision: seenRevision + 1, changes: [{ revision: seenRevision + 1 }] });
    // Two admins who remove each other at the same time cannot leave nobody.
    const now = await access.revision();
    const both = await Promise.all([
      access.save(
        { kind: 'admin', accountId: asha.accountId, seenRevision: now },
        { kind: 'changes', changes: [member(ADMIN_GROUP_ID, mina, false)] },
      ),
      access.save(
        { kind: 'admin', accountId: mina.accountId, seenRevision: now },
        { kind: 'changes', changes: [member(ADMIN_GROUP_ID, asha, false)] },
      ),
    ]);
    expect(both.map(({ status }) => status)).toContain('saved');
    expect((await access.report()).admins).toBe(1);
    // Either of them may have won. The tests after this one start with Asha as the only admin.
    if (!(await access.standing(asha.accountId)).admin) {
      await access.grantAdmin(asha.accountId);
      await saved(member(ADMIN_GROUP_ID, mina, false));
    }
  });

  it('pages and searches the people of a group', async () => {
    const crowd = randomUUID();
    const people: FixturePerson[] = [];
    for (let n = 0; n < 5; n += 1) people.push(await seedPerson(database.db));
    await saved(group(crowd, 'Crowd'), ...people.map((person) => member(crowd, person)));
    const query = { groupId: crowd, words: '', limit: 2 };
    const found: string[] = [];
    let after: { readonly addedAt: string; readonly accountId: string } | null = null;
    do {
      const page = await access.read.groupPeople(asha.authority, { ...query, after });
      found.push(...(page?.people.map(({ person }) => person.accountId) ?? []));
      after = page?.next ?? null;
    } while (after !== null);
    expect(found.sort()).toEqual(people.map(({ accountId }) => accountId).sort());
    const words = `@${people[3]!.accountId.slice(0, 8).toUpperCase()}`;
    expect(await access.read.groupPeople(asha.authority, { ...query, words, after: null })).toMatchObject({
      total: 1,
      people: [{ person: { accountId: people[3]!.accountId } }],
    });
    expect(
      await access.read.groupPeople(asha.authority, { ...query, groupId: randomUUID(), after: null }),
    ).toBeUndefined();
  });

  it('keeps a history that can only grow', async () => {
    const { db } = database;
    await expect(sql`delete from access.change_items`.execute(db)).rejects.toThrow('ACCESS_HISTORY_ONLY_GROWS');
    await expect(sql`update access.changes set actor_name = 'cli:other'`.execute(db)).rejects.toThrow();
    await expect(sql`update access.change_items set after = 'x', account_id = null`.execute(db)).rejects.toThrow(
      'ACCESS_HISTORY_ONLY_GROWS',
    );
  });

  it('lets a release that does not know these tables delete an account, and keeps the history without the person', async () => {
    const gone = await seedPerson(database.db);
    await saved(member(ADMIN_GROUP_ID, gone));
    const own = await access.change(gone.accountId, group(randomUUID(), 'Theirs'));
    if (own.status !== 'saved') throw new Error(own.status);
    const { db } = database;
    await db.deleteFrom('identity.universes').where('account_id', '=', gone.accountId).execute();
    await db.deleteFrom('identity.accounts').where('id', '=', gone.accountId).execute();
    const { entries } = await access.read.history(asha.authority, { before: null, limit: 2 });
    expect(entries).toMatchObject([
      { revision: own.revision, by: { kind: 'admin', person: null }, items: [{ thing: 'group', after: 'Theirs' }] },
      { items: [{ thing: 'member', person: null, before: false, after: true }] },
    ]);
    expect((await access.report()).admins).toBe(1);
  });

  it('shows a stored feature that the code no longer has as removed', async () => {
    await sql`insert into access.features (feature, everybody, others, mark) values ('old_feature', true, 'hidden', 'remove')`.execute(
      database.db,
    );
    expect((await access.read.overview()).removed).toEqual(['old_feature']);
    expect(Object.keys((await access.standing(asha.accountId)).features)).not.toContain('old_feature');
  });
});
