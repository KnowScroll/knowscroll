// Run with `node --test scripts/checks/plan.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { AREAS, EVERY_SCREEN, FOLDERS } from './browser-areas.mjs';
import { decide, TEXT_READ_BY_TESTS } from './decide.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const real = {
  tracked: execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean),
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
  'apps/client/e2e/rooms-smoke.spec.ts': "import './rooms-fixture';",
  'apps/client/e2e/rooms-fixture.ts': '',
  'apps/client/e2e/universe-smoke.spec.ts': "import '../features/universe/sky.fixture';",
  'apps/client/e2e/talk-smoke.spec.ts': '',
  'apps/client/e2e/picture-styles.spec.ts': '',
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

test('the backend side runs no client job, and the lab only for what it exercises', () => {
  assert.deepEqual(choose('packages/backend/src/modules/composer/rank.ts').outputs, { client: 'skip', e2e: 'skip' });
  assert.deepEqual(choose('packages/backend/src/modules/rooms/room.ts').outputs, {
    simulation: 'skip',
    client: 'skip',
    e2e: 'skip',
  });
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
  assert.deepEqual(specsOf('apps/client/features/rooms/list.tsx'), ['rooms-smoke.spec.ts', 'web-smoke.spec.ts']);
});

test('a changed file brings the areas of the folders that import it, and not the gallery', () => {
  assert.deepEqual(specsOf('apps/client/features/rooms/mark.tsx'), [
    'rooms-smoke.spec.ts',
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
  assert.deepEqual(specsOf('apps/client/e2e/rooms-fixture.ts'), ['rooms-smoke.spec.ts']);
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
  assert.ok(gallery.length > 5);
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

// The two required gates of checks.yml, run as bash over the results a run can give them.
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
