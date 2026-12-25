// Throwaway repositories for the hook tests: a bare "remote" and a clone of it, in a path with a space.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

export const HOOKS = dirname(fileURLToPath(import.meta.url));
export const ROOT = dirname(HOOKS);

const scratch = mkdtempSync(join(tmpdir(), 'ks hooks '));
after(() => rmSync(scratch, { recursive: true, force: true }));

// Nothing of the person's own Git setup (or of a hook that is running the tests) reaches these repositories.
const inherited = Object.entries(process.env).filter(([name]) => !/^(GIT_|KS_PROMOTE|CI$)/.test(name));
export const environment = {
  ...Object.fromEntries(inherited),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: join(scratch, 'no-global-config'),
  // Git may talk to folders only, so no test can reach a real remote.
  GIT_ALLOW_PROTOCOL: 'file',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
};

export function run(cwd, command, args, env = {}) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...environment, ...env } });
  return { status: result.status, output: (result.stdout ?? '') + (result.stderr ?? '') };
}

export function git(cwd, ...args) {
  const result = run(cwd, 'git', args);
  if (result.status !== 0) throw new Error('git ' + args.join(' ') + '\n' + result.output);
  return result.output.trim();
}

export function write(cwd, path, text) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

export function commitFile(cwd, path, text) {
  write(cwd, path, text);
  git(cwd, 'add', '--', path);
  git(cwd, '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '-m', 'change ' + path);
}

export function folder(name) {
  return mkdtempSync(join(scratch, name + ' '));
}

let template;

/** A bare remote with `main` and `dev` and a clone of it, built once and copied for each test. */
function buildTemplate() {
  const remote = folder('template-remote');
  git(remote, 'init', '--quiet', '--bare', '--initial-branch=main');
  const work = folder('template-work');
  git(work, 'init', '--quiet', '--initial-branch=main');
  git(work, 'remote', 'add', 'origin', remote);
  commitFile(work, 'readme.txt', 'first\n');
  git(work, 'push', '--quiet', 'origin', 'main', 'main:dev');
  cpSync(HOOKS, join(work, '.githooks'), { recursive: true });
  git(work, 'config', 'core.hooksPath', '.githooks');
  git(work, 'switch', '--quiet', '-c', 'feature');
  return { remote, work };
}

/** A clone with this folder's hooks turned on, on the branch `feature`, and its bare remote. */
export function repository() {
  template ??= buildTemplate();
  const remote = folder('remote');
  const work = folder('work');
  cpSync(template.remote, remote, { recursive: true });
  cpSync(template.work, work, { recursive: true });
  git(work, 'remote', 'set-url', 'origin', remote);
  return { remote, work };
}
