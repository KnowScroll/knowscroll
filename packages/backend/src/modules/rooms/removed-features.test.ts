import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Rooms v6 deleted these features: Today and Spot the flaw, Launch and its replay, scouts, flair, polls and quizzes, kit approval
 * and backdrop painting, memory replace, resident introductions and the Ask bar (#959), then the public library rooms, their seeds and
 * the moderators' reports (#967). This file is the check that they stay gone.
 * No file under `apps/`, `packages/` or `tests/` may import a module that was deleted, and no source outside `migrations/` may
 * name a table or a column that migration 0139 dropped. Migrations keep their history: they are SQL, and they are not scanned.
 */
const repository = fileURLToPath(new URL('../../../../../', import.meta.url));
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'dist-gallery', '.expo', 'test-results', 'coverage', '.git']);
const SOURCE = /\.(?:ts|tsx|mjs|cjs|js)$/;
const THIS_FILE = 'packages/backend/src/modules/rooms/removed-features.test.ts';
/** The one test that builds rows in the dropped tables on purpose, to prove the migration that drops them. */
const MIGRATION_TEST = 'tests/integration/modules/rooms-v6-delete-extras-migration.test.ts';

/** Every importable module the v6 deletions removed, as a path from the repository root without its extension. */
const REMOVED_MODULES: readonly string[] = [
  'apps/api/src/http/room-backdrop.controller',
  'apps/client/features/rooms/activities-screen',
  'apps/client/features/rooms/activities-section',
  'apps/client/features/rooms/activity-header',
  'apps/client/features/rooms/activity-screen',
  'apps/client/features/rooms/flair-card',
  'apps/client/features/rooms/flair-chip',
  'apps/client/features/rooms/inhabitant-bar',
  'apps/client/features/rooms/launch-podium',
  'apps/client/features/rooms/launch-stage',
  'apps/client/features/rooms/launch-start-sheet',
  'apps/client/features/rooms/poll-card',
  'apps/client/features/rooms/quiz-flow',
  'apps/client/features/rooms/reported-messages',
  'apps/client/features/rooms/replay-sheet',
  'apps/client/features/rooms/scout-mark',
  'apps/client/features/rooms/scout-sheet',
  'apps/client/features/rooms/start-activity-sheet',
  'apps/client/features/rooms/today-cards',
  'apps/client/features/rooms/today-screen',
  'apps/client/features/rooms/today-words',
  'apps/client/features/rooms/use-launch',
  'apps/client/features/rooms/use-replay',
  'apps/client/e2e/rooms-launch-fixture',
  'apps/worker/src/rooms-face-operator',
  'apps/worker/src/rooms-ritual-operator',
  'packages/backend/src/modules/rooms/adapters/backdrop-media',
  'packages/backend/src/modules/rooms/adapters/postgres-activities',
  'packages/backend/src/modules/rooms/adapters/postgres-face',
  'packages/backend/src/modules/rooms/adapters/postgres-flair',
  'packages/backend/src/modules/rooms/adapters/postgres-launch',
  'packages/backend/src/modules/rooms/adapters/postgres-rituals',
  'packages/backend/src/modules/rooms/adapters/postgres-scouts',
  'packages/backend/src/modules/rooms/adapters/seed',
  'packages/backend/src/modules/rooms/adapters/ritual-providers',
  'packages/backend/src/modules/rooms/application/activities',
  'packages/backend/src/modules/rooms/application/backdrop-prompt',
  'packages/backend/src/modules/rooms/application/face-backdrop',
  'packages/backend/src/modules/rooms/application/face-kit',
  'packages/backend/src/modules/rooms/application/face-ports',
  'packages/backend/src/modules/rooms/application/flair',
  'packages/backend/src/modules/rooms/application/flair-ports',
  'packages/backend/src/modules/rooms/application/introduction-commands',
  'packages/backend/src/modules/rooms/application/kit-role',
  'packages/backend/src/modules/rooms/application/launch',
  'packages/backend/src/modules/rooms/application/launch-ports',
  'packages/backend/src/modules/rooms/application/launch-settle',
  'packages/backend/src/modules/rooms/application/launch-view',
  'packages/backend/src/modules/rooms/application/library-rooms',
  'packages/backend/src/modules/rooms/application/replay',
  'packages/backend/src/modules/rooms/application/ritual-batch',
  'packages/backend/src/modules/rooms/application/ritual-ports',
  'packages/backend/src/modules/rooms/application/ritual-role',
  'packages/backend/src/modules/rooms/application/scout-commands',
  'packages/backend/src/modules/rooms/application/scout-heartbeat',
  'packages/backend/src/modules/rooms/application/seeds',
  'packages/backend/src/modules/rooms/application/today',
  'packages/backend/src/modules/rooms/domain/activities',
  'packages/backend/src/modules/rooms/domain/backdrop-spend',
  'packages/backend/src/modules/rooms/domain/flair',
  'packages/backend/src/modules/rooms/domain/flaw',
  'packages/backend/src/modules/rooms/domain/launch',
  'packages/backend/src/modules/rooms/domain/launch-deck',
  'packages/backend/src/modules/rooms/domain/replay',
  'packages/backend/src/modules/rooms/domain/reports',
  'packages/backend/src/modules/rooms/domain/ritual-question',
  'packages/backend/src/modules/rooms/domain/rituals',
  'packages/backend/src/modules/rooms/domain/scout',
  'packages/client-core/src/room-activity',
  'packages/client-core/src/room-launch',
  'packages/client-core/src/room-replay',
  'packages/contracts/src/room-flair',
  'packages/contracts/src/room-launch',
];

/** The tables migration 0139 dropped, and the view over some of them. Nothing outside the migrations may name one. */
const DROPPED_TABLE =
  /\b(?:rooms\.(?:activities|poll_votes|rituals|ritual_solves|launches|launch_players|launch_answers|scouts|backdrop_attempts|room_backdrops|memory_edits)|ops\.room_faces)\b/;

/** The columns migration 0139 dropped. Each name is used by no other table. */
const DROPPED_COLUMN = /\b(?:flair_choice|agent_owner_account_id|intro_inhabitant)\b/;

/** What a source file imports: `from '...'`, `import('...')`, `import '...'`, `require('...')` and `vi.mock('...')`. */
const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|\bvi\.mock\s*\(\s*)(['"])([^'"\n]+)\1/g;

const normalised = (path: string): string => path.replace(/\.(?:[cm]?[jt]sx?)$/, '').replace(/\/index$/, '');

/** Where an import points, from the repository root without an extension, or undefined for a package that is not ours. */
function resolved(importer: string, specifier: string): string | undefined {
  if (specifier.startsWith('.')) return normalised(posix.join(posix.dirname(importer), specifier));
  const own = /^@knowscroll\/([a-z-]+)\/(.+)$/.exec(specifier);
  return own === null ? undefined : normalised(`packages/${own[1]}/src/${own[2]}`);
}

const importedRemoved = (path: string, text: string, removed: ReadonlySet<string>): string[] =>
  [...text.matchAll(SPECIFIER)].flatMap((match) => {
    const target = resolved(path, match[2]!);
    return target !== undefined && removed.has(target) ? [target] : [];
  });

function sourcesUnder(folder: string): string[] {
  return readdirSync(join(repository, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : sourcesUnder(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

describe('the deleted room features stay deleted', () => {
  const read = (path: string) => readFileSync(join(repository, path), 'utf8');
  const sources = ['apps', 'packages', 'tests'].flatMap(sourcesUnder).filter((path) => path !== THIS_FILE);
  const removed = new Set(REMOVED_MODULES);

  it('keeps the list honest: no listed module exists any more', () => {
    for (const module of REMOVED_MODULES) {
      const present = ['.ts', '.tsx', '.js', '.mjs'].filter((extension) =>
        existsSync(join(repository, module + extension)),
      );
      expect({ module, present }).toEqual({ module, present: [] });
    }
  });

  it('has no import of a deleted module in apps/, packages/ or tests/', () => {
    expect(sources.length).toBeGreaterThan(1500);
    const imports = sources.flatMap((path) =>
      importedRemoved(path, read(path), removed).map((target) => `${path} -> ${target}`),
    );
    expect(imports).toEqual([]);
  });

  it('names no dropped table or column outside the migrations and their test', () => {
    const naming = sources
      .filter((path) => path !== MIGRATION_TEST)
      .filter((path) => DROPPED_TABLE.test(read(path)) || DROPPED_COLUMN.test(read(path)));
    expect(naming).toEqual([]);
  });

  it('can see the migration test, which does name them', () => {
    expect(DROPPED_TABLE.test(read(MIGRATION_TEST))).toBe(true);
    expect(DROPPED_COLUMN.test(read(MIGRATION_TEST))).toBe(true);
  });

  it('can fail: the scans find a relative import, a package import, a dropped table and a dropped column', () => {
    const importer = 'packages/backend/src/modules/rooms/adapters/postgres-sky.ts';
    expect(importedRemoved(importer, `import { x } from './postgres-scouts.js';`, removed)).toEqual([
      'packages/backend/src/modules/rooms/adapters/postgres-scouts',
    ]);
    expect(importedRemoved(importer, `import type { Y } from '../domain/launch.js';`, removed)).toEqual([
      'packages/backend/src/modules/rooms/domain/launch',
    ]);
    expect(importedRemoved(importer, `const m = await import('../application/today.js');`, removed)).toEqual([
      'packages/backend/src/modules/rooms/application/today',
    ]);
    expect(
      importedRemoved('tests/integration/x.test.ts', `import { z } from '@knowscroll/contracts/room-flair';`, removed),
    ).toEqual(['packages/contracts/src/room-flair']);
    expect(importedRemoved(importer, `import { a } from './postgres-feed.js';`, removed)).toEqual([]);
    expect(importedRemoved(importer, `import { b } from 'kysely';`, removed)).toEqual([]);
    expect(DROPPED_TABLE.test('select 1 from rooms.rituals')).toBe(true);
    expect(DROPPED_TABLE.test('.selectFrom("rooms.launch_answers")')).toBe(true);
    expect(DROPPED_TABLE.test('select * from ops.room_faces')).toBe(true);
    expect(DROPPED_TABLE.test('select 1 from rooms.rooms')).toBe(false);
    expect(DROPPED_TABLE.test('select 1 from rooms.room_memory')).toBe(false);
    expect(DROPPED_TABLE.test('select 1 from rooms.stars')).toBe(false);
    expect(DROPPED_COLUMN.test('member.flair_choice')).toBe(true);
    expect(DROPPED_COLUMN.test('message.agent_owner_account_id')).toBe(true);
    expect(DROPPED_COLUMN.test('discussion.kind')).toBe(false);
  });
});
