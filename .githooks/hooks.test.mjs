// Run with `node --test .githooks/hooks.test.mjs`. Needs only Git and Node, and jq for the promotion test.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { isEnvFile, secretsIn } from './secrets.mjs';
import { commitFile, folder, git, HOOKS, repository, ROOT, run, write } from './test-repo.mjs';

const push = (work, args, env) => run(work, 'git', ['push', ...args], env);
const remoteHead = (remote, branch) => git(remote, 'rev-parse', 'refs/heads/' + branch);

const toMain = [
  ['main itself', ['origin', 'main']],
  ['the current branch', ['origin', 'HEAD:main']],
  ['a branch under another name', ['origin', 'feature:refs/heads/main']],
  ['every branch', ['--all', 'origin']],
  ['a mirror', ['--mirror', 'origin']],
  ['a forced push', ['--force', 'origin', 'feature:main']],
  ['a delete', ['origin', ':main']],
  ['--delete', ['--delete', 'origin', 'main']],
];

for (const [what, args] of toMain) {
  test('pre-push refuses an update of main: ' + what, () => {
    const { remote, work } = repository();
    git(work, 'switch', '--quiet', 'main');
    commitFile(work, 'main.txt', 'on main\n');
    git(work, 'switch', '--quiet', 'feature');
    commitFile(work, 'feature.txt', 'work\n');
    const before = remoteHead(remote, 'main');
    const result = push(work, args);
    assert.notEqual(result.status, 0, result.output);
    assert.match(result.output, /Refused: .*Only the owner or XZNON update main/);
    assert.equal(remoteHead(remote, 'main'), before);
  });
}

test('pre-push allows a new branch, a fast-forward, a tag, a name like main and deleting another branch', () => {
  const { remote, work } = repository();
  commitFile(work, 'feature.txt', 'one\n');
  for (const args of [['origin', 'feature']]) assert.equal(push(work, args).status, 0);
  commitFile(work, 'feature.txt', 'two\n');
  git(work, 'tag', 'v1');
  for (const args of [
    ['origin', 'feature'],
    ['origin', 'feature:dev'],
    ['origin', 'v1'],
    ['origin', 'feature:main-notes', 'feature:fix/main'],
    ['origin', ':main-notes'],
  ]) {
    const result = push(work, args);
    assert.equal(result.status, 0, args.join(' ') + '\n' + result.output);
  }
  assert.equal(remoteHead(remote, 'dev'), git(work, 'rev-parse', 'HEAD'));
});

test('pre-push refuses a push that rewrites a branch', () => {
  const { remote, work } = repository();
  commitFile(work, 'feature.txt', 'one\n');
  assert.equal(push(work, ['origin', 'feature']).status, 0);
  const before = remoteHead(remote, 'feature');
  git(work, '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '--amend', '-m', 'rewritten');
  for (const args of [
    ['--force', 'origin', 'feature'],
    ['--force-with-lease', 'origin', 'feature'],
    ['origin', '+feature'],
  ]) {
    const result = push(work, args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.output, /not a fast-forward/);
  }
  assert.equal(remoteHead(remote, 'feature'), before);
});

test('pre-push lets the live promotion through only for the commit it names', () => {
  const { remote, work } = repository();
  commitFile(work, 'release.txt', 'tested\n');
  const sha = git(work, 'rev-parse', 'HEAD');
  const other = git(work, 'rev-parse', 'HEAD~1');
  const refspec = ['origin', sha + ':refs/heads/main'];
  assert.notEqual(push(work, refspec, { KS_PROMOTE_LIVE_SHA: other }).status, 0);
  assert.notEqual(push(work, ['origin', ':main'], { KS_PROMOTE_LIVE_SHA: '0'.repeat(40) }).status, 0);
  const allowed = push(work, refspec, { KS_PROMOTE_LIVE_SHA: sha });
  assert.equal(allowed.status, 0, allowed.output);
  assert.equal(remoteHead(remote, 'main'), sha);
  // Even then main only moves forward.
  const back = push(work, ['--force', 'origin', other + ':refs/heads/main'], { KS_PROMOTE_LIVE_SHA: other });
  assert.notEqual(back.status, 0, back.output);
});

/**
 * An environment with no way out of the machine, whatever a script does: `git push`, `gh`, `curl` and
 * `ssh` are stubs that only write the call down, and nothing of the person's own logins is reachable.
 * `curl` answers as a healthy world that runs `sha`. `gh` lists `runs` as the commit's check runs,
 * with only the fields asked for, and applies the `--jq` filter as the real one does.
 */
function noWayOut(sha, runs = [{ event: 'push', conclusion: 'success' }]) {
  const bin = folder('stubs');
  const log = join(bin, 'calls');
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const stub = (name, body) => writeFileSync(join(bin, name), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  const record = (name) => `echo "${name} $*" >> "${log}"`;
  stub('git', `case " $* " in *" push "*) ${record('git')}; exit 1 ;; esac\nexec "${realGit}" "$@"`);
  stub('curl', `${record('curl')}; echo '{"commit":"${sha}"}'`);
  const listed = join(bin, 'runs.json');
  writeFileSync(listed, JSON.stringify(runs));
  stub(
    'gh',
    `${record('gh')}
while [ $# -gt 0 ]; do
  case $1 in --json) fields=$2 ;; --jq) filter=$2 ;; esac
  shift
done
exec jq -r "map({$fields}) | $filter" "${listed}"`,
  );
  stub('ssh', `${record('ssh')}; exit 1`);
  const env = {
    PATH: bin + ':' + process.env.PATH,
    HOME: folder('home'),
    GH_TOKEN: '',
    GITHUB_TOKEN: '',
    GIT_SSH_COMMAND: 'false',
    http_proxy: 'http://127.0.0.1:9',
    https_proxy: 'http://127.0.0.1:9',
  };
  return { env, calls: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') };
}

test('promote.sh updates main only when a person runs it in a terminal', () => {
  const { work } = repository();
  commitFile(work, 'release.txt', 'tested\n');
  git(work, '-c', 'core.hooksPath=/dev/null', 'push', '--quiet', 'origin', 'feature:dev', 'feature:stage');
  const script = readFileSync(join(ROOT, 'scripts/promote.sh'), 'utf8');
  write(work, 'scripts/promote.sh', script);
  const { env, calls } = noWayOut(git(work, 'rev-parse', 'HEAD'));
  const promote = (world) => run(work, 'sh', ['scripts/promote.sh', world], env);

  // No terminal here, so `live` stops before it asks anything of anyone.
  const live = promote('live');
  assert.doesNotMatch(calls(), /push/);
  assert.equal(live.status, 2, live.output);
  assert.match(live.output, /in a terminal/);

  // The control: `stage` runs through to its push, so the stubs do see one.
  const stage = promote('stage');
  assert.notEqual(stage.status, 0, stage.output);
  assert.match(calls(), /git push origin [0-9a-f]{40}:refs\/heads\/stage/);
  assert.match(script, /KS_PROMOTE_LIVE_SHA="\$sha"/);
});

test('promote.sh takes only a merge group, push or dispatch run of the checks as proof', () => {
  const { work } = repository();
  commitFile(work, 'release.txt', 'tested\n');
  git(work, '-c', 'core.hooksPath=/dev/null', 'push', '--quiet', 'origin', 'feature:dev', 'main:stage');
  write(work, 'scripts/promote.sh', readFileSync(join(ROOT, 'scripts/promote.sh'), 'utf8'));
  const sha = git(work, 'rev-parse', 'HEAD');
  const promote = (runs) => {
    const { env, calls } = noWayOut(sha, runs);
    const result = run(work, 'sh', ['scripts/promote.sh', 'stage'], env);
    return { output: result.output, pushed: / push /.test(calls()) };
  };
  const passed = (event) => ({ event, conclusion: 'success' });

  for (const runs of [
    [],
    [passed('pull_request')],
    [passed('pull_request'), { event: 'merge_group', conclusion: 'failure' }],
    [{ event: 'push', conclusion: '' }],
  ]) {
    const result = promote(runs);
    assert.match(result.output, /checks have not passed/, JSON.stringify(runs));
    assert.ok(!result.pushed, JSON.stringify(runs));
  }
  for (const event of ['merge_group', 'push', 'workflow_dispatch']) {
    const result = promote([passed('pull_request'), passed(event)]);
    assert.ok(result.pushed, event + '\n' + result.output);
  }
});

test('pre-push gives the same reason as the Claude hook', () => {
  const claude = readFileSync(join(ROOT, '.claude/hooks/refuse-main-update.mjs'), 'utf8');
  const reason = 'Only the owner or XZNON update main; ask them to run';
  assert.ok(claude.includes(reason));
  assert.ok(readFileSync(join(HOOKS, 'pre-push'), 'utf8').includes(reason));
});

/** A PATH that has a shell and Git, and no Node. */
function pathWithoutNode() {
  const bin = folder('bin');
  for (const name of ['sh', 'git', 'dirname']) {
    const found = execFileSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8' }).trim();
    symlinkSync(found, join(bin, name));
  }
  return bin;
}

test('without Node, pre-push still refuses main and pre-commit warns and lets the commit pass', () => {
  const { work } = repository();
  write(work, '.env', 'KEY=value\n');
  git(work, 'add', '.env');
  const env = { PATH: pathWithoutNode() };
  const commit = run(work, 'git', ['commit', '-m', 'no node here'], env);
  assert.equal(commit.status, 0, commit.output);
  assert.match(commit.output, /Node is not on PATH/);
  const result = push(work, ['origin', 'HEAD:main'], env);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /Refused/);
});

test('a worktree of a branch without .githooks commits and pushes as before', () => {
  const { work } = repository();
  git(work, 'branch', 'old', 'origin/dev');
  const old = join(folder('old'), 'tree');
  git(work, 'worktree', 'add', '--quiet', old, 'old');
  assert.ok(!existsSync(join(old, '.githooks')));
  write(old, 'old.txt', 'old branch\n');
  git(old, 'add', 'old.txt');
  assert.equal(run(old, 'git', ['commit', '-m', 'old branch']).status, 0);
  assert.equal(push(old, ['origin', 'old']).status, 0);
});

test('a worktree of a branch with .githooks is guarded like the main checkout', () => {
  const { work } = repository();
  git(work, 'add', '.githooks');
  git(work, '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '-m', 'hooks');
  git(work, 'branch', 'second');
  const tree = join(folder('linked'), 'tree');
  git(work, 'worktree', 'add', '--quiet', tree, 'second');
  write(tree, 'key.env', 'KEY=value\n');
  git(tree, 'add', 'key.env');
  assert.match(run(tree, 'git', ['commit', '-m', 'env']).output, /key\.env: an env file/);
  assert.match(push(tree, ['origin', 'second:main']).output, /Refused/);
});

// Secrets are put together here, so that this file holds nothing that looks like one.
const long = (length) => 'aB3dE5gH7j'.repeat(20).slice(0, length);
const secrets = {
  'a private key': '-----BEGIN ' + 'RSA PRIVATE KEY-----\n' + long(64) + '\n',
  'an OpenSSH key in JSON': '"-----BEGIN ' + 'OPENSSH PRIVATE KEY-----\\n' + long(64) + '"',
  'an AWS key': 'id = AKIA' + 'Z7QK4M2P9XWL3RTB',
  'a GitHub token': 'token: gh' + 'p_' + long(36),
  'a fine-grained GitHub token': 'github' + '_pat_' + long(82),
  'an Anthropic key': 'sk-' + 'ant-api03-' + long(93),
  'an OpenRouter key': 'sk-' + 'or-v1-' + '0123456789abcdef'.repeat(4),
  'a MiniMax key': 'sk-' + 'cp-' + long(110),
  'a Slack token': 'xox' + 'b-1234567890-' + long(24),
  'a Google key': 'AIza' + long(35),
  'an older OpenAI key': 'sk-' + long(48),
  'an npm token': 'np' + 'm_' + long(36),
  'a Stripe key': 'sk_' + 'live_' + long(40),
  'a restricted Stripe key': 'rk_' + 'live_' + long(40),
  'a webhook secret': 'whs' + 'ec_' + long(32),
  'a GitLab token': 'glp' + 'at-' + long(20),
  'a Hugging Face token': 'h' + 'f_' + long(34),
  'a Slack app token': 'xa' + 'pp-1-A0123456789-1234567890123-' + long(64),
  'a Slack webhook': 'https://hooks.slack.com/' + 'services/T01234567/B01234567/' + long(24),
  'a database URL': 'postgres://' + 'app:' + long(20) + '@db.acme.io:5432/app',
  'a Redis URL': 'rediss://' + ':' + long(20) + '@cache.acme.io',
  'a URL with a private address': 'mysql://' + 'root:' + long(12) + '@10.2.3.4/shop',
};

test('every secret shape is found, with its line and without the secret', () => {
  for (const [what, secret] of Object.entries(secrets)) {
    const found = secretsIn('src/config.ts', 'const a = 1;\n' + secret + '\n');
    assert.equal(found.length, 1, what);
    assert.match(found[0], /^src\/config\.ts:2: looks like /);
    assert.ok(!found[0].includes(secret.slice(-12)), what);
  }
});

test('labelled fakes, examples and ordinary names are not secrets', () => {
  for (const text of [
    'sk-' + 'cp-FIXTUREfixtureFIXTUREfixture01',
    'sk-' + 'ant-api03-FIXTUREfixture0000000000000000',
    'AKIA' + 'IOSFODNN7EXAMPLE',
    '-----BEGIN ' + 'PRIVATE KEY----- is how a key starts',
    'className="task-' + 'a-very-long-name-1'.repeat(4) + '"',
    'DATABASE_URL, MINIMAX_API_KEY',
    'npm_config_cache, hf_mult_motion_control, whsec_test',
    'postgres://postgres:postgres@localhost:5432/postgres',
    'postgres://app:S3cretValue9@127.0.0.1:5432/app and postgres://app:S3cretValue9@db:5432/app',
    'postgres://app:S3cretValue9@db.internal/app, redis://app:S3cretValue9@cache.test',
    'postgresql://user:password@db.acme.io/app',
    'postgres://app:${DB_PASSWORD}@db.acme.io/app postgres://app:<password>@db.acme.io/app',
    'postgres://db.acme.io/app and https://user@acme.io/a:b@c',
  ]) {
    assert.deepEqual(secretsIn('notes.md', text), [], text);
  }
});

test('a local database URL does not hide a real one further down', () => {
  const text = 'postgres://postgres:postgres@localhost/a\n' + secrets['a database URL'] + '\n';
  assert.match(secretsIn('config.ts', text).join(), /^config\.ts:2: looks like a database address/);
});

test('env files are refused by name; example files are not', () => {
  for (const path of ['.env', 'apps/api/.env.local', '.env.production', 'ops/stack.env'])
    assert.ok(isEnvFile(path), path);
  for (const path of ['.env.example', 'stack.env.sample', 'env.ts', 'src/environment.ts', 'docs/env.md']) {
    assert.ok(!isEnvFile(path), path);
  }
});

test('nothing in this checkout is taken for a secret', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    .split('\0')
    .filter((path) => path && existsSync(join(ROOT, path)));
  assert.ok(files.length > 1000);
  const found = files.flatMap((path) => {
    try {
      return secretsIn(path, readFileSync(join(ROOT, path), 'utf8'));
    } catch (error) {
      if (error.code === 'EISDIR') return [];
      throw error;
    }
  });
  assert.deepEqual(found, []);
});

test('pre-commit refuses a staged secret and an env file, and checks what is staged', () => {
  const { work } = repository();
  const commit = () => run(work, 'git', ['commit', '-m', 'try']);
  write(work, 'key.txt', secrets['a private key']);
  git(work, 'add', 'key.txt');
  write(work, 'key.txt', 'cleaned in the working file only\n');
  const refused = commit();
  assert.notEqual(refused.status, 0, refused.output);
  assert.match(refused.output, /key\.txt:1: looks like a private key/);
  git(work, 'add', 'key.txt');
  write(work, '.env', 'KEY=value\n');
  git(work, 'add', '.env');
  assert.match(commit().output, /\.env: an env file/);
  git(work, 'rm', '--quiet', '--cached', '.env');
  const allowed = commit();
  assert.equal(allowed.status, 0, allowed.output);
  // Without node_modules there is no formatter or linter: it says so and lets the commit pass.
  assert.match(allowed.output, /dependencies are not installed/);
});

test('pre-commit in a merge checks only what differs from both sides', () => {
  const { work } = repository();
  git(work, 'switch', '--quiet', '-c', 'theirs', 'main');
  commitFile(work, 'their-key.txt', secrets['an AWS key']);
  commitFile(work, 'both.txt', 'theirs\n');
  git(work, 'switch', '--quiet', 'feature');
  commitFile(work, 'both.txt', 'ours\n');
  assert.notEqual(run(work, 'git', ['merge', 'theirs']).status, 0);
  write(work, 'both.txt', 'resolved\n');
  git(work, 'add', 'both.txt');
  const merged = run(work, 'git', ['commit', '--no-edit']);
  assert.equal(merged.status, 0, merged.output);
});

/** Runs the installer of a fresh copy and returns the core.hooksPath it left in the repository. */
function install({ prepare = () => {}, env = {}, git: isCheckout = true, said = () => {} } = {}) {
  const work = folder('install');
  if (isCheckout) git(work, 'init', '--quiet');
  cpSync(HOOKS, join(work, '.githooks'), { recursive: true });
  prepare(work);
  const result = run(work, process.execPath, ['.githooks/install.mjs'], env);
  assert.equal(result.status, 0, result.output);
  said(result.output);
  return isCheckout ? run(work, 'git', ['config', '--local', '--get', 'core.hooksPath']).output.trim() : '';
}

test('the installer turns the hooks on in a checkout', () => {
  assert.equal(install(), '.githooks');
});

test('the installer does nothing in CI', () => {
  assert.equal(install({ env: { CI: 'true' } }), '');
});

test('the installer does not fail outside a checkout or without Git', () => {
  install({ git: false });
  assert.equal(install({ env: { PATH: folder('empty') } }), '');
});

test('the installer leaves a repository that has hooks of its own', () => {
  const own = (work) => git(work, 'config', 'core.hooksPath', 'my-hooks');
  assert.equal(install({ prepare: own }), 'my-hooks');
  assert.equal(install({ prepare: (work) => write(work, '.git/hooks/pre-commit', '#!/bin/sh\n') }), '');
});

test('the installer leaves a core.hooksPath set outside the repository, and says so in one line', () => {
  const config = join(folder('config'), 'gitconfig');
  writeFileSync(config, '[core]\n\thooksPath = /their/hooks\n');
  for (const env of [{ GIT_CONFIG_GLOBAL: config }, { GIT_CONFIG_NOSYSTEM: '0', GIT_CONFIG_SYSTEM: config }]) {
    let output = '';
    assert.equal(install({ env, said: (text) => (output = text) }), '', Object.keys(env).join());
    assert.match(output, /^Git hooks: core\.hooksPath is already \/their\/hooks, so \.githooks is not turned on\.\n$/);
  }
});

test('the installer leaves a repository that only contains a copy of this one', () => {
  const outer = folder('outer');
  git(outer, 'init', '--quiet');
  cpSync(HOOKS, join(outer, 'copy/.githooks'), { recursive: true });
  assert.equal(run(join(outer, 'copy'), process.execPath, ['.githooks/install.mjs']).status, 0);
  assert.equal(run(outer, 'git', ['config', '--local', '--get', 'core.hooksPath']).output.trim(), '');
});

test('the hooks are executable in Git, and pnpm install runs the installer', () => {
  for (const name of ['pre-commit', 'pre-push']) {
    assert.match(git(ROOT, 'ls-files', '--stage', '--', '.githooks/' + name), /^100755 /);
  }
  const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(manifest.scripts.prepare, 'node .githooks/install.mjs');
});
