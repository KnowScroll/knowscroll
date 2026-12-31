// Run with `node --test scripts/checks/plan.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { AREAS, EVERY_SCREEN, FOLDERS, SCREENS } from './browser-areas.mjs';
import { decide, packageSides, sideOf, TEXT_READ_BY_TESTS } from './decide.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const real = {
  // With the files that are not committed yet, so a test here sees what CI will see after the push.
  tracked: execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((path) => path && existsSync(join(root, path))),
  read: (path) => readFileSync(join(root, path), 'utf8'),
};

// A small repository with the shape of this one, so the rules are tested apart from today's files.
const manifest = (name, ...needs) =>
  JSON.stringify({ name, dependencies: Object.fromEntries(needs.map((need) => [need, 'workspace:*'])) });
const source = {
  'apps/client/package.json': manifest('client', 'ui', 'contracts'),
  'apps/api/package.json': manifest('api', 'backend'),
  'packages/backend/package.json': manifest('backend', 'contracts'),
  'packages/contracts/package.json': manifest('contracts'),
  'packages/ui/package.json': manifest('ui'),
  'packages/ui/src/button.tsx': '',
  'packages/backend/src/modules/composer/rank.ts': '',
  'packages/backend/src/modules/rooms/room.ts': '',
  'packages/backend/src/modules/rooms/wall.test.ts': "readdirSync(join(repository, 'apps'))",
  'apps/client/app/_layout.tsx': "import '../features/notices/banner';",
  'apps/client/features/notices/banner.tsx': '',
  'apps/client/features/rooms/list.tsx': '',
  'apps/client/features/rooms/mark.tsx': '',
  'apps/client/features/rooms/list.test.tsx': '',
  'apps/client/features/universe/sky.tsx': "import { Mark } from '../rooms/mark';",
  'apps/client/features/universe/sky.fixture.ts': '',
  'apps/client/features/shell/route-map.test.ts': "readdirSync('app')",
  'apps/client/features/gallery/talk.tsx': "import '../threads/bubble';",
  'apps/client/features/threads/bubble.tsx': '',
  'apps/client/platform/http.ts': '',
  'apps/client/e2e/rooms-feed-smoke.spec.ts': "import './rooms-fixture';",
  'apps/client/e2e/rooms-fixture.ts': '',
  'apps/client/e2e/universe-smoke.spec.ts': "import '../features/universe/sky.fixture';",
  'apps/client/e2e/talk-smoke.spec.ts': '',
  'apps/client/e2e/gallery-story-fit.spec.ts': '',
  'apps/client/e2e/web-smoke.spec.ts': '',
  'apps/client/e2e/lonely.ts': '',
};
const small = { tracked: Object.keys(source), read: (path) => source[path] };
const choose = (...files) => decide({ files, ...small });
const specsOf = (...files) => choose(...files).outputs.e2e_specs?.split(' ');

test('text alone needs the format check and nothing else', () => {
  const { level, outputs } = choose('docs/v2/plan.html', 'apps/client/README.md', 'AGENTS.md');
  assert.equal(level, 'text');
  assert.deepEqual(outputs, {
    static: 'format',
    backend: 'skip',
    simulation: 'skip',
    build: 'skip',
    release: 'skip',
    client: 'skip',
    e2e: 'skip',
  });
});

test('deploy files that no check reads count as text, the policy files that tests read do not', () => {
  assert.equal(choose('ops/vps/ansible/group_vars/all.yml').level, 'text');
  assert.equal(choose('ops/vps/ansible/roles/caddy/files/policy.txt').level, 'everything');
  const reading = real.tracked.filter(
    (path) =>
      /^(apps|packages|tests|migrations|scripts)\/.*\.(tsx?|mjs|js)$/.test(path) &&
      !path.startsWith('scripts/checks/') &&
      /ops\/vps\/ansible\/(?!roles\/caddy\/files\/)[\w$]/.test(real.read(path)),
  );
  assert.deepEqual(reading, [], 'a check reads a deploy file: take it out of READ_BY_NO_CHECK');
});

test('a text file that a test reads counts for that side', () => {
  assert.equal(choose('docs/v2/operations/cutroom-and-spend.md').level, 'backend');
});

test('the backend side runs no client job', () => {
  assert.deepEqual(choose('packages/backend/src/modules/composer/rank.ts').outputs, { client: 'skip', e2e: 'skip' });
});

test('the client side runs no backend job but the tests that read the whole repository', () => {
  const { level, outputs } = choose('apps/client/features/rooms/list.tsx');
  assert.equal(level, 'client');
  assert.equal(outputs.backend, 'scans');
  assert.equal(outputs.scans, 'src/modules/rooms/wall.test.ts');
  assert.deepEqual(
    [outputs.simulation, outputs.build, outputs.release, outputs.client],
    ['skip', 'skip', 'skip', undefined],
  );
  assert.equal(outputs.component_files, 'features/rooms/list.tsx features/shell/route-map.test.ts');
  assert.deepEqual(JSON.parse(outputs.client_matrix), [{ part: 'components, related', shard: '1/1' }]);
  assert.deepEqual(specsOf('apps/client/features/rooms/list.tsx'), ['rooms-feed-smoke.spec.ts', 'web-smoke.spec.ts']);
});

test('a changed file brings the areas of the folders that import it, and not the gallery', () => {
  assert.deepEqual(specsOf('apps/client/features/rooms/mark.tsx'), [
    'rooms-feed-smoke.spec.ts',
    'universe-smoke.spec.ts',
    'web-smoke.spec.ts',
  ]);
  assert.deepEqual(specsOf('apps/client/features/threads/bubble.tsx'), ['talk-smoke.spec.ts', 'web-smoke.spec.ts']);
});

test('what every screen loads, or no folder of the map holds, runs every browser test', () => {
  for (const file of ['apps/client/features/notices/banner.tsx', 'apps/client/platform/http.ts']) {
    const { outputs } = choose(file);
    assert.equal(outputs.e2e, undefined, file);
    assert.equal(outputs.e2e_specs, undefined, file);
  }
  assert.equal(JSON.parse(choose('apps/client/platform/http.ts').outputs.client_matrix).length, 3);
});

test('a spec runs itself, a fixture its users, and a component test no browser', () => {
  assert.deepEqual(specsOf('apps/client/e2e/talk-smoke.spec.ts'), ['talk-smoke.spec.ts']);
  assert.deepEqual(specsOf('apps/client/e2e/rooms-fixture.ts'), ['rooms-feed-smoke.spec.ts']);
  assert.equal(specsOf('apps/client/e2e/lonely.ts'), undefined);
  assert.equal(choose('apps/client/features/rooms/list.test.tsx').outputs.e2e, 'skip');
  assert.equal(choose('apps/client/maestro/flow.yaml').outputs.e2e, 'skip');
});

test('a shared package or a deleted file is beyond jest’s graph: every component test runs', () => {
  for (const file of ['packages/ui/src/button.tsx', 'apps/client/features/rooms/gone.tsx']) {
    const { outputs } = choose(file);
    assert.equal(outputs.client_matrix, undefined, file);
    assert.equal(outputs.component_files, undefined, file);
  }
});

test('both sides together run both', () => {
  const { level, outputs } = choose(
    'apps/client/features/rooms/list.tsx',
    'packages/backend/src/modules/composer/rank.ts',
  );
  assert.equal(level, 'backend and client');
  assert.deepEqual(
    ['backend', 'simulation', 'build', 'release', 'client', 'e2e'].map((job) => outputs[job]),
    Array(6).fill(undefined),
  );
});

test('shared, configuration, unknown and odd files run everything, whatever else changed', () => {
  const unclear = [
    'packages/contracts/src/experience.ts',
    'packages/ui/package.json',
    'apps/client/jest.config.mjs',
    'apps/client/e2e/split.mjs',
    'pnpm-lock.yaml',
    '.github/workflows/checks.yml',
    'scripts/checks/decide.mjs',
    'ops/vps/tool/plan.ts',
    'content/reel-scripts/a.json',
    'something-new/file.ts',
    'docs/a\nbackend=skip',
  ];
  for (const file of unclear) {
    assert.deepEqual(choose('docs/a.md', file).outputs, {}, file);
  }
  assert.equal(decide({ files: [], ...small }).level, 'everything');
});

// The map, against this repository.
const specs = real.tracked
  .filter((path) => /^apps\/client\/e2e\/[^/]+\.spec\.ts$/.test(path))
  .map((path) => path.split('/').pop());
const prefixes = [...Object.values(AREAS).flat(), ...EVERY_SCREEN];

test('every browser spec is in an area, and every prefix, folder and area of the map exists', () => {
  assert.deepEqual(
    specs.filter((spec) => !prefixes.some((prefix) => spec.startsWith(prefix))),
    [],
    'add these specs to scripts/checks/browser-areas.mjs',
  );
  assert.deepEqual(
    prefixes.filter((prefix) => !specs.some((spec) => spec.startsWith(prefix))),
    [],
  );
  for (const [folder, areas] of Object.entries(FOLDERS)) {
    assert.ok(
      real.tracked.some((path) => path.startsWith(`apps/client/${folder}/`)),
      `${folder} is gone`,
    );
    for (const area of areas) assert.ok(AREAS[area], `${folder} names an unknown area ${area}`);
  }
});

test('every spec of the gallery export is in the gallery area', () => {
  const config = real.read('apps/client/e2e/playwright.config.ts');
  const gallery = [...config.matchAll(/'([\w-]+\.spec\.ts)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(gallery)].sort(), [
    'gallery-smoke.spec.ts',
    'gallery-story-fit.spec.ts',
    'space-gallery.spec.ts',
    'talk-gallery.spec.ts',
  ]);
  assert.deepEqual(
    gallery.filter((spec) => !AREAS.gallery.some((prefix) => spec.startsWith(prefix))),
    [],
  );
});

const tests = real.tracked.filter(
  (path) => /\.test\.(tsx?|mjs)$/.test(path) && /^(apps|packages|tests|migrations)\//.test(path),
);

test('every document a test reads is listed with its side', () => {
  const found = tests.flatMap((path) => [...real.read(path).matchAll(/['"`](?:\.\.\/)*(docs\/[\w./-]+)['"`]/g)]);
  const unlisted = found
    .map((match) => match[1])
    .filter((path) => real.tracked.includes(path) && !TEXT_READ_BY_TESTS[path]);
  assert.deepEqual(unlisted, []);
  for (const path of Object.keys(TEXT_READ_BY_TESTS)) assert.ok(real.tracked.includes(path), `${path} is gone`);
});

test('a client change still runs the backend tests that walk the whole repository', () => {
  const { outputs } = decide({ files: ['apps/client/features/universe/space/universe-gl.ts'], ...real });
  const scans = outputs.scans.split(' ');
  for (const wall of ['play', 'social', 'matchmaker'])
    assert.ok(scans.includes(`src/modules/${wall}/wall.test.ts`), wall);
  const elsewhere = tests.filter(
    (path) =>
      /^(apps\/(api|worker)|migrations|tests)\//.test(path) &&
      /\b(readdirSync|readdir)\s*\(/.test(real.read(path)) &&
      /['"`](apps|packages)['"`]/.test(real.read(path)),
  );
  assert.deepEqual(elsewhere, [], 'the repository scans only look in packages/backend');
});

// The lab reaches every backend module, through the queue list, the erasure registry and each other.
test('no change of the backend side skips the simulation lab', () => {
  const sides = packageSides(real.tracked, real.read);
  const oneOfEachFolder = new Map(
    real.tracked.filter((path) => sideOf(path, sides) === 'backend').map((path) => [dirname(path), path]),
  );
  const skipped = [...oneOfEachFolder.values()].filter(
    (path) => decide({ files: [path], ...real }).outputs.simulation === 'skip',
  );
  assert.deepEqual(skipped, []);
});

test('what a test or its helper reads across the two sides still runs it when that changes', () => {
  const sides = packageSides(real.tracked, real.read);
  const writtenPath = /['"`]((?:\.\.\/)+[^'"`$]*|(?:apps|packages)\/[\w-]+\/[^'"`$]*)/g;
  const missed = [];
  let checked = 0;
  for (const reader of real.tracked) {
    const side = /\.([cm]?js|tsx?)$/.test(reader) ? sideOf(reader, sides) : null;
    // The boundary probes run in `static`, which is whole for any code; no check runs the native flows.
    if (!['backend', 'client'].includes(side) || /^tests\/integration\/boundaries\/|\/maestro\//.test(reader)) continue;
    const code = real.read(reader).replace(/^\s*(\/\/|\/?\*).*$/gm, '');
    for (const [, written] of code.matchAll(writtenPath)) {
      const target = (written.startsWith('.') ? join(dirname(reader), written) : written).replace(/\/$/, '');
      const changed = real.tracked.find((path) => path === target || path.startsWith(`${target}/`));
      const other = changed && sideOf(changed, sides);
      if (!['backend', 'client'].includes(other) || other === side) continue;
      checked += 1;
      const { outputs } = decide({ files: [changed], ...real });
      const runs =
        side === 'client'
          ? outputs.client !== 'skip'
          : outputs.backend !== 'skip' &&
            (outputs.backend !== 'scans' || outputs.scans.split(' ').includes(reader.replace('packages/backend/', '')));
      if (!runs) missed.push(`${reader} reads ${target}`);
    }
  }
  assert.ok(checked > 2, 'the search for paths finds nothing any more');
  assert.deepEqual(missed, []);
  // What the recorder imports is run with it.
  const { outputs } = decide({ files: ['packages/client-core/src/account-scope.ts'], ...real });
  assert.deepEqual(outputs, {});
});

test('a spec is in the area of every screen whose address it writes out', () => {
  // `endsWith('/…')` is how a spec picks out an API request, not a screen.
  const address = /(?<!endsWith\()(?:['"`]\/|toHaveURL\(\/\\\/)([a-z]+)(?=[/?#'"`$\\])/g;
  const missing = specs
    .filter((spec) => !EVERY_SCREEN.some((prefix) => spec.startsWith(prefix)))
    .flatMap((spec) => {
      const screens = [...real.read(`apps/client/e2e/${spec}`).matchAll(address)].map((match) => SCREENS[match[1]]);
      return [...new Set(screens.filter(Boolean))]
        .filter((folder) => !FOLDERS[folder].some((area) => AREAS[area].some((prefix) => spec.startsWith(prefix))))
        .map((folder) => `${spec} opens ${folder}`);
    });
  assert.deepEqual(missing, [], 'add these specs to the area in scripts/checks/browser-areas.mjs');

  // A new screen needs a line in SCREENS.
  const routes = real.tracked
    .map((path) => /^apps\/client\/app\/(?:\([\w-]+\)\/)*([\w-]+)(?:\/|\.tsx$)/.exec(path)?.[1])
    .filter((route) => route && !/^(_layout|index|gallery)/.test(route));
  assert.deepEqual([...new Set(routes)].filter((route) => !SCREENS[route]), []);
});

test('a required job skips only when a plan that succeeded said so', () => {
  const workflow = real.read('.github/workflows/checks.yml');
  for (const job of ['simulation', 'build', 'release']) {
    const condition = new RegExp(`\n  ${job}:\n(?:    .*\n)*?    if: (.*)\n`).exec(workflow)[1];
    assert.ok(condition.includes(`!(needs.plan.result == 'success' && needs.plan.outputs.${job} == 'skip')`), job);
  }
  // The static checks always run; on the word of such a plan they are those of a change of text.
  const matrix = /\n  static-parts:\n(?:    .*\n)*? {8}part: (.*)\n/.exec(workflow)[1];
  const text = "needs.plan.result == 'success' && needs.plan.outputs.static == 'format'";
  assert.equal(matrix, `\${{ fromJSON(${text} && '["text"]' || '["lint","others"]') }}`);
});

// The shell around the decision, on a throwaway repository.
function pullRequest(change) {
  const directory = mkdtempSync(join(tmpdir(), 'ks-plan-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@invalid', '-c', 'commit.gpgsign=false', ...args], {
      cwd: directory,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    });
  const write = (path, text) => {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), text);
  };
  git('init', '-q', '-b', 'dev');
  for (const [path, text] of Object.entries(source)) write(path, text);
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('checkout', '-qb', 'change');
  change({ directory, write });
  git('add', '-A');
  git('commit', '-qm', 'change');
  git('checkout', '-q', 'dev');
  git('merge', '-q', '--no-ff', 'change', '-m', 'merge');
  return directory;
}

function runPlan(directory, env) {
  const output = join(mkdtempSync(join(tmpdir(), 'ks-plan-out-')), 'output');
  writeFileSync(output, '');
  const shell = join(root, 'scripts/checks/plan.mjs');
  const log = execFileSync(process.execPath, [shell], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_BASE_REF: 'dev',
      KS_QUEUED_BRANCH: 'dev',
      GITHUB_OUTPUT: output,
      ...env,
    },
  });
  return { log, outputs: readFileSync(output, 'utf8') };
}

test('reads the changes of the merge commit, a renamed file under both names', () => {
  const directory = pullRequest(({ directory: at }) => {
    mkdirSync(join(at, 'docs'));
    renameSync(join(at, 'packages/backend/src/modules/rooms/room.ts'), join(at, 'docs/room.ts'));
  });
  const { log, outputs } = runPlan(directory);
  assert.match(log, /backend side: packages\/backend\/src\/modules\/rooms\/room\.ts/);
  assert.match(log, /text: docs\/room\.ts/);
  assert.match(outputs, /^client=skip$/m);
});

test('writes no output, so everything runs, on any error and wherever no queue follows', () => {
  const directory = pullRequest(({ write }) => write('docs/a.md', 'a'));
  assert.match(runPlan(directory).outputs, /^static=format$/m);
  assert.equal(runPlan(directory, { GITHUB_BASE_REF: 'stage' }).outputs, '');
  assert.equal(runPlan(directory, { GITHUB_EVENT_NAME: 'merge_group' }).outputs, '');
  const bare = mkdtempSync(join(tmpdir(), 'ks-plan-bare-'));
  const failed = runPlan(bare);
  assert.equal(failed.outputs, '');
  assert.match(failed.log, /::warning::the plan failed, so everything runs/);
  // A commit that is not a merge has no base to compare with.
  copyFileSync(join(directory, 'docs/a.md'), join(directory, 'docs/b.md'));
  execFileSync('git', ['checkout', '-q', 'change'], { cwd: directory });
  assert.equal(runPlan(directory).outputs, '');
});

// The required gates of checks.yml, run as bash over the results a run can give them.
function gate(name, env) {
  const workflow = real.read('.github/workflows/checks.yml');
  const job = workflow.slice(workflow.indexOf(`\n  ${name}:\n`));
  const script = job.slice(job.indexOf('run: |\n') + 7, job.indexOf('\n\n'));
  try {
    execFileSync('bash', ['-eo', 'pipefail', '-c', script], {
      env: { PATH: process.env.PATH, ...env },
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

test('a gate passes a skipped part only when a plan that succeeded said to skip it', () => {
  const backend = (PLAN, PARTS, CHOICE) => gate('backend', { PLAN, PARTS, CHOICE });
  for (const plan of ['success', 'skipped', 'failure']) assert.ok(backend(plan, 'success', ''), plan);
  assert.ok(backend('success', 'skipped', 'skip'));
  for (const [plan, parts, choice] of [
    ['success', 'skipped', ''],
    ['success', 'skipped', 'scans'],
    ['failure', 'skipped', 'skip'],
    ['cancelled', 'skipped', 'skip'],
    ['skipped', 'skipped', 'skip'],
    ['success', 'failure', 'skip'],
    ['success', 'cancelled', 'skip'],
    ['success', 'failure', ''],
  ]) {
    assert.ok(!backend(plan, parts, choice), `${plan} ${parts} ${choice}`);
  }

  assert.ok(gate('static', { PARTS: 'success' }));
  for (const result of ['skipped', 'failure', 'cancelled', '']) assert.ok(!gate('static', { PARTS: result }), result);

  const all = { PLAN: 'success', BUILD: 'success', TESTS: 'success', SMOKE: 'success', CLIENT: '', E2E: '' };
  const skipped = { ...all, BUILD: 'skipped', TESTS: 'skipped', SMOKE: 'skipped', CLIENT: 'skip', E2E: 'skip' };
  assert.ok(gate('client', all));
  assert.ok(gate('client', skipped));
  assert.ok(gate('client', { ...all, SMOKE: 'skipped', E2E: 'skip' }));
  for (const part of ['BUILD', 'TESTS', 'SMOKE']) {
    for (const result of ['skipped', 'failure', 'cancelled']) {
      assert.ok(!gate('client', { ...all, [part]: result }), `${part} ${result}`);
    }
    assert.ok(!gate('client', { ...skipped, [part]: 'failure' }), part);
    assert.ok(!gate('client', { ...skipped, PLAN: 'failure' }), part);
  }
});

test('what checks.yml reads from a cache, only caches.yml saves, under the same paths', () => {
  const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);
  const pathsIn = (text) =>
    [...text.matchAll(/\n( +)path: (?:\|\n((?:\1  .*\n)+)|(.*)\n)/g)].map((match) => lines(match[2] ?? match[3]));
  const tracked = (pattern) => real.tracked.filter((path) => pattern.test(path));
  const actions = tracked(/^\.github\/actions\/[\w-]+\/action\.yml$/);
  assert.deepEqual(pathsIn(real.read('.github/workflows/caches.yml')).sort(), actions.map(real.read).flatMap(pathsIn).sort());

  const saves = (path) => /actions\/cache(\/save)?@|setup-gradle@|\n +cache: /.test(real.read(path));
  // native.yml and the v1 path of deploy.yml keep caches of their own, under the keys of those actions.
  assert.deepEqual([...actions, ...tracked(/^\.github\/workflows\/.*\.ya?ml$/)].filter(saves).sort(), [
    '.github/workflows/caches.yml',
    '.github/workflows/deploy.yml',
    '.github/workflows/native.yml',
  ]);
});

test('the job that builds the release uses no saved package', () => {
  const workflow = real.read('.github/workflows/checks.yml');
  const job = workflow.slice(workflow.indexOf('\n  release:\n') + 1).split(/\n(?= {2}\S)/)[0];
  assert.match(job, /uses: \.\/\.github\/actions\/workspace\n +with:\n +store: none\n/);
  assert.doesNotMatch(job, /actions\/cache/);
});
