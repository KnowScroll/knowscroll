import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Rooms v6 retired the six public library rooms (#967): only engine rooms and private rooms exist. This file is the check that
 * they stay gone. No source under `apps/`, `packages/` or `tests/` may name the seed list, the stored join rule, the fixed cast
 * or the `library` room kind. Three kinds of file keep their history and are not scanned: the migrations (they are SQL), the
 * tests that migrate a database through the old shape on purpose (`*-migration.test.ts`) and the generated database types, which
 * follow the schema the migrations leave. Decision records and READMEs are prose, not source, and are not scanned either.
 */
const repository = fileURLToPath(new URL('../../../../../', import.meta.url));
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'dist-gallery', '.expo', 'test-results', 'coverage', '.git']);
const SOURCE = /\.(?:ts|tsx|mjs|cjs|js)$/;
const THIS_FILE = 'packages/backend/src/modules/rooms/no-library-rooms.test.ts';
/** Tests that build a database as an earlier migration left it, so they name what that migration knew. */
const MIGRATION_TEST = /(?:^|\/)[^/]*-migration\.test\.ts$/;
/** The types the database's own schema generates (`pnpm db:types`): they say what the migrations left, never more. */
const GENERATED_TYPES = 'packages/backend/src/infrastructure/postgres/database.generated.ts';

/** Names that only the public rooms used. */
const RETIRED_NAME = /\b(?:libraryRoomSeeds|LIBRARY_CAST|DEFAULT_CAST|join_rule|seedRooms|setRoomModerator)\b/;

/** A file that is about rooms: its path says so, or it names a room kind or the rooms table. */
const aboutRooms = (path: string, text: string): boolean =>
  /room/i.test(path) || /\bRoomKind\b|\brooms\.rooms\b|\bkindsWithResidents\b/.test(text);
/** The word `library` as a quoted value: the room kind, in any list, comparison or fixture of a file about rooms. */
const LIBRARY_KIND = /(['"`])library\1/;

/** Why a file fails, or none. */
const problemOf = (path: string, text: string): string | undefined => {
  if (RETIRED_NAME.test(text)) return 'names a retired seed, cast or join-rule name';
  if (aboutRooms(path, text) && LIBRARY_KIND.test(text)) return "names the room kind 'library'";
  return undefined;
};

function sourcesUnder(folder: string): string[] {
  return readdirSync(join(repository, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : sourcesUnder(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

describe('the public library rooms stay deleted', () => {
  const read = (path: string) => readFileSync(join(repository, path), 'utf8');
  const sources = ['apps', 'packages', 'tests']
    .flatMap(sourcesUnder)
    .filter((path) => path !== THIS_FILE && path !== GENERATED_TYPES && !MIGRATION_TEST.test(path));

  it('scans the whole tree', () => {
    expect(sources.length).toBeGreaterThan(1500);
    expect(existsSync(join(repository, 'migrations'))).toBe(true);
  });

  it("names no seed, fixed cast, join rule or room kind 'library' in any source", () => {
    const naming = sources.flatMap((path) => {
      const problem = problemOf(path, read(path));
      return problem === undefined ? [] : [`${path}: ${problem}`];
    });
    expect(naming).toEqual([]);
  });

  it('can fail: the scan finds each retired name and the quoted kind in a file about rooms, and spares other libraries', () => {
    const roomFile = 'packages/backend/src/modules/rooms/adapters/columns.ts';
    expect(problemOf(roomFile, 'const seeds = libraryRoomSeeds(catalogue);')).toBeDefined();
    expect(problemOf(roomFile, 'import { LIBRARY_CAST } from "./x";')).toBeDefined();
    expect(problemOf(roomFile, 'const DEFAULT_CAST = [];')).toBeDefined();
    expect(problemOf(roomFile, 'select join_rule from rooms.rooms')).toBeDefined();
    expect(problemOf(roomFile, "room.kind === 'library'")).toBeDefined();
    expect(problemOf('apps/client/e2e/rooms-fixture.ts', 'kind: "library",')).toBeDefined();
    expect(problemOf('packages/backend/src/modules/feedback/x.ts', "type Kind = RoomKind | 'library';")).toBeDefined();
    expect(
      problemOf('packages/backend/src/modules/content/production/subject.ts', "attribution: 'library'"),
    ).toBeUndefined();
    expect(problemOf(roomFile, "const kinds = ['engine', 'private'];")).toBeUndefined();
  });
});
