// Run with `node --test scripts/build-memory.test.mjs`. CI runs it in the `integrity` job.
//
// `tsc` remembers a build in a file, and writes nothing when nothing changed. That file must stand inside `dist`: outside, it
// outlives a deleted `dist`, and the next build leaves `dist` empty. And no release may carry it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const builds = execFileSync('git', ['ls-files', '-z', '*tsconfig.build.json'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

test('every build keeps its memory inside dist and out of the release, or keeps none', () => {
  assert.ok(builds.length > 0);
  for (const path of builds) {
    const { incremental, outDir, tsBuildInfoFile } = readJson(path).compilerOptions;
    if (incremental === false) continue;
    assert.deepEqual({ outDir, tsBuildInfoFile }, { outDir: 'dist', tsBuildInfoFile: 'dist/.tsbuildinfo' }, path);
    const manifest = join(dirname(path), 'package.json');
    assert.ok(readJson(manifest).files.includes('!dist/.tsbuildinfo'), `${manifest}: add "!dist/.tsbuildinfo" to "files"`);
  }
});

test('the web export notices a new Babel plugin and a changed app.json', () => {
  const metro = readFileSync(join(root, 'apps/client/metro.config.js'), 'utf8');
  assert.match(metro, /config\.cacheVersion = /, 'without it, or `--clear` in the build scripts, the export can be an old one');
});
