import { describe, expect, it, vi } from 'vitest';
import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { makeRevisionFacts, type RevisionIdentity, type RevisionKey } from './revision-facts.js';

type Stored = RevisionIdentity & { readonly bytes: string };
const db = {} as Kysely<Database>;

const revision = (id: string, change: Partial<Stored> = {}): Stored => ({
  asset_id: id,
  asset_revision: 1,
  document_sha256: 'a'.repeat(64),
  admitted_at: new Date('2026-12-01T00:00:00Z'),
  bytes: `bytes of ${id}`,
  ...change,
});

/** Facts over `table`, a stand-in for the stored revisions, with a count of the reads and derivations made. */
function facts(table: Stored[], limit = 10) {
  const read = vi.fn((_db: unknown, keys: readonly RevisionKey[]) =>
    Promise.resolve(table.filter((row) => keys.some((key) => key.asset_id === row.asset_id))),
  );
  const derive = vi.fn((stored: Stored) => ({ said: stored.bytes }));
  return { read, derive, ...makeRevisionFacts(limit, read, derive) };
}

describe('facts remembered of immutable revisions', () => {
  it('reads and derives a revision once, and reads the unread ones in one statement', async () => {
    const [a, b, c] = [revision('a'), revision('b'), revision('c')];
    const f = facts([a, b, c]);
    expect((await f.ofRows(db, [a]))(a)).toEqual({ said: 'bytes of a' });
    const lookup = await f.ofRows(db, [a, b, c]);
    expect([a, b, c].map((row) => lookup(row)?.said)).toEqual(['bytes of a', 'bytes of b', 'bytes of c']);
    expect(f.read.mock.calls.map(([, keys]) => keys.map((key) => key.asset_id))).toEqual([['a'], ['b', 'c']]);
    await f.ofRows(db, [a, b, c]);
    expect(f.read).toHaveBeenCalledTimes(2);
    expect(f.ofStored(a)).toEqual({ said: 'bytes of a' });
    expect(f.derive).toHaveBeenCalledTimes(3);
  });

  it('takes another revision, hash or moment of admission for another document', async () => {
    const first = revision('a');
    const table = [first];
    const f = facts(table);
    await f.ofRows(db, [first]).then((lookup) => lookup(first));
    for (const change of [
      { asset_revision: 2 },
      { document_sha256: 'b'.repeat(64) },
      { admitted_at: new Date('2026-12-02T00:00:00Z') },
    ]) {
      const other = revision('a', { ...change, bytes: JSON.stringify(change) });
      table[0] = other;
      expect((await f.ofRows(db, [other]))(other)).toEqual({ said: JSON.stringify(change) });
    }
  });

  it('gives nothing for a revision removed or replaced after its row was read', async () => {
    const row = revision('a');
    const f = facts([]);
    expect((await f.ofRows(db, [row]))(row)).toBeUndefined();
    const replaced = facts([revision('a', { document_sha256: 'b'.repeat(64) })]);
    expect((await replaced.ofRows(db, [row]))(row)).toBeUndefined();
  });

  it('keeps at most its limit, and a lookup keeps what it was given when another read pushes it out', async () => {
    const rows = ['a', 'b', 'c'].map((id) => revision(id));
    const [a, b, c] = rows as [Stored, Stored, Stored];
    const f = facts(rows, 2);
    f.ofStored(a);
    const lookup = await f.ofRows(db, [a, b]);
    f.ofStored(b);
    f.ofStored(c);
    expect(lookup(a)).toEqual({ said: 'bytes of a' });
    f.read.mockClear();
    await f.ofRows(db, [a, b, c]);
    expect(f.read.mock.calls.map(([, keys]) => keys.map((key) => key.asset_id))).toEqual([['a']]);
  });

  it('fails only for the revision that cannot be derived, when it is asked for', async () => {
    const [good, bad] = [revision('good'), revision('bad')];
    const f = facts([good, bad]);
    f.derive.mockImplementation((stored) => {
      if (stored.asset_id === 'bad') throw new Error('CORRUPT');
      return { said: stored.bytes };
    });
    const lookup = await f.ofRows(db, [bad, good]);
    expect(lookup(good)).toEqual({ said: 'bytes of good' });
    expect(() => lookup(bad)).toThrow('CORRUPT');
  });
});
