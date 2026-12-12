import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The wall around what matching reads of a person (Rooms v6 PR 7, Review Focus 1). `matchmaker.inputs` is a copy of the library
 * topics of a person's planets and stars, and it is the reason two strangers were put in a room. Nobody may learn that reason: no
 * module may read the copy, no answer may carry it, and the room is about its own topic only.
 *
 * The import rule `cross-module-through-public` already stops another module importing Matchmaker's adapters. This file closes the
 * other door: no production file outside `modules/matchmaker/` may name the table (or build a `matchmaker.` table name from a
 * variable), and no migration but Matchmaker's own may. The generated types file describes every table and runs no query.
 */
const repository = fileURLToPath(new URL('../../../../../', import.meta.url));
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'dist-gallery', '.expo', 'test-results', 'coverage', '.git']);
const SOURCE = /\.(?:ts|tsx|mjs|cjs|js)$/;
const SQL = /\.sql$/;
const INPUTS_TABLE = /\bmatchmaker\.(?:inputs\b|\$\{)/;

const ALLOWED = [
  /^packages\/backend\/src\/modules\/matchmaker\//,
  /^packages\/backend\/src\/infrastructure\/postgres\/database\.generated\.ts$/,
];
/** Matchmaker's own migrations, found by name so that renumbering one does not break this test. */
const MATCHMAKER_MIGRATIONS = [/^migrations\/\d{4}_matchmaker\.sql$/];

function filesUnder(folder: string, wanted: RegExp): string[] {
  return readdirSync(join(repository, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : filesUnder(path, wanted);
    return wanted.test(entry.name) ? [path] : [];
  });
}

/** The files, by repository-relative path, whose text names the table. */
const mentioning = (paths: readonly string[], read: (path: string) => string, table = INPUTS_TABLE): string[] =>
  paths.filter((path) => table.test(read(path)));

describe('who can read what matching reads of a person', { timeout: 30_000 }, () => {
  const read = (path: string) => readFileSync(join(repository, path), 'utf8');

  it('is Matchmaker alone: no other production file names matchmaker.inputs', () => {
    const production = [...filesUnder('packages', SOURCE), ...filesUnder('apps', SOURCE)].filter(
      (path) => !ALLOWED.some((allowed) => allowed.test(path)),
    );
    expect(production.length).toBeGreaterThan(500);
    expect(mentioning(production, read)).toEqual([]);
  });

  it('is Matchmaker alone in SQL: no migration but its own, and no operations script, names matchmaker.inputs', () => {
    const scripts = [
      ...filesUnder('migrations', SQL),
      ...filesUnder('ops', SQL),
      ...filesUnder('packages', SQL),
      ...filesUnder('apps', SQL),
    ].filter((path) => !MATCHMAKER_MIGRATIONS.some((allowed) => allowed.test(path)));
    expect(scripts.length).toBeGreaterThan(50);
    expect(mentioning(scripts, read)).toEqual([]);
  });

  it('can fail: the scan finds Matchmaker’s own queries and any file that names the table', () => {
    const own = filesUnder('packages/backend/src/modules/matchmaker', SOURCE).filter(
      (path) => !path.endsWith('.test.ts'),
    );
    expect(mentioning(own, read)).toContain('packages/backend/src/modules/matchmaker/adapters/postgres-store.ts');
    expect(mentioning(['x.ts'], () => 'select 1 from matchmaker.inputs')).toEqual(['x.ts']);
    expect(mentioning(['x.ts'], () => 'delete from ${sql.table(`matchmaker.${table}`)}')).toEqual(['x.ts']);
    expect(mentioning(['x.ts'], () => 'select 1 from matchmaker.opt_ins')).toEqual([]);
  });

  it('puts no list of planets or stars on the module’s public surface', () => {
    const surface = ['public.ts', 'events.ts'].map((name) => read(`packages/backend/src/modules/matchmaker/${name}`));
    for (const text of surface) expect(text).not.toMatch(/\b(?:planetKeys|systemKeys|planet_keys|system_keys)\b/);
  });
});
