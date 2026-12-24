// Run by "pnpm install" (the root "prepare" script): makes Git use this folder for hooks. It changes
// only this repository's `core.hooksPath`, only when nothing else sets one, and never fails an install.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOKS = '.githooks';
const root = fileURLToPath(new URL('..', import.meta.url));

const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** The value Git uses, wherever it is set: system, the person's own config, this repository. */
function configured() {
  try {
    return git('config', '--get', 'core.hooksPath');
  } catch {
    return '';
  }
}

/** Hooks somebody put in .git/hooks would stop running, so they win. */
function hasOwnHooks() {
  const folder = resolve(root, git('rev-parse', '--git-common-dir'), 'hooks');
  return existsSync(folder) && readdirSync(folder).some((name) => !name.endsWith('.sample'));
}

function install() {
  if (process.env.CI) return;
  // The checkout itself, not a copy of the sources that happens to sit inside another repository.
  if (realpathSync(git('rev-parse', '--show-toplevel')) !== realpathSync(root)) return;
  const current = configured();
  if (current === HOOKS) return;
  if (current) {
    console.warn('Git hooks: core.hooksPath is already ' + current + ', so ' + HOOKS + ' is not turned on.');
    return;
  }
  if (hasOwnHooks()) {
    console.warn('Git hooks: this repository already has hooks of its own, so ' + HOOKS + ' is not turned on.');
    return;
  }
  git('config', 'core.hooksPath', HOOKS);
}

try {
  install();
} catch {
  // Not a Git checkout, no git command, or a locked config: there is nothing to turn on.
}
