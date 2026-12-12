import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The SQL side of the wall round room play results (D-063, D-347). Who was marked Useful, which stars a person holds and who is a
 * member are the person's own acts in a room, a mark of the room and not evidence, so they never feed ranking, planning, Personal
 * Context, geography or formation, and nothing in those modules may read them.
 *
 * The import rule `only-listed-modules-import-rooms` already stops those modules importing Rooms at all. This file closes the other
 * door: no production file outside `modules/rooms/` may name those tables (or build a `rooms.` table name from a variable). The only
 * other place that knows the schema is the generated types file, which describes every table and runs no query.
 */
const repository = fileURLToPath(new URL('../../../../../', import.meta.url));
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'dist-gallery', '.expo', 'test-results', 'coverage', '.git']);
const SOURCE = /\.(?:ts|tsx|mjs|cjs|js)$/;
const PLAY_SOURCES = /\brooms\.(?:message_useful|stars\b|members\b|\$\{)/;
const ALLOWED = [
  /^packages\/backend\/src\/modules\/rooms\//,
  /^packages\/backend\/src\/infrastructure\/postgres\/database\.generated\.ts$/,
];

function sourcesUnder(folder: string): string[] {
  return readdirSync(join(repository, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : sourcesUnder(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

const mentioning = (paths: readonly string[], read: (path: string) => string): string[] =>
  paths.filter((path) => PLAY_SOURCES.test(read(path)));

describe('who can read the room play tables', () => {
  const read = (path: string) => readFileSync(join(repository, path), 'utf8');

  it('is Rooms alone: no other production file names those tables', () => {
    const production = [...sourcesUnder('packages'), ...sourcesUnder('apps')].filter(
      (path) => !ALLOWED.some((allowed) => allowed.test(path)),
    );
    expect(production.length).toBeGreaterThan(500);
    expect(mentioning(production, read)).toEqual([]);
  });

  it('can fail: the scan finds the queries of Rooms itself and any file that names the tables', () => {
    const found = mentioning([...sourcesUnder('packages'), ...sourcesUnder('apps')], read);
    expect(found).toContain('packages/backend/src/modules/rooms/adapters/postgres-sky.ts');
    expect(found).toContain('packages/backend/src/modules/rooms/adapters/erasure.ts');
    expect(mentioning(['x.ts'], () => 'select count(*) from rooms.stars where account_id = $1')).toEqual(['x.ts']);
    expect(mentioning(['x.ts'], () => 'select 1 from rooms.message_useful')).toEqual(['x.ts']);
    expect(mentioning(['x.ts'], () => 'select 1 from rooms.members')).toEqual(['x.ts']);
    expect(mentioning(['x.ts'], () => 'delete from ${sql.table(`rooms.${table}`)}')).toEqual(['x.ts']);
    expect(mentioning(['x.ts'], () => 'select 1 from rooms.stars_view')).toEqual([]);
    expect(mentioning(['x.ts'], () => 'select 1 from experience.play_counts')).toEqual([]);
  });
});
