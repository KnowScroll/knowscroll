/**
 * Runs checks side by side, within the cores and the memory given, and shows the output of each one in one piece.
 *
 * A check is `{ name, command, cores, gigabytes, writes }`: `cores` and `gigabytes` are what it may take (1 if not
 * said), and `writes` marks one that puts files into the working tree for a while. Such a check runs alone, after
 * all the others, because they would read its files. Every check runs even after a failure, so one run shows every
 * finding.
 */
import { spawn } from 'node:child_process';

const onGitHub = Boolean(process.env.GITHUB_ACTIONS);

/** The checks to start now, given those that run. Pure. */
export function next({ waiting, running, cores, gigabytes }) {
  const chosen = [];
  const fits = (check) => {
    const active = [...running, ...chosen, check];
    const taken = (what) => active.reduce((sum, one) => sum + (one[what] ?? 1), 0);
    return active.length === 1 || (taken('cores') <= cores && taken('gigabytes') <= gigabytes);
  };
  for (const check of waiting) {
    if (!fits(check)) continue;
    if (check.writes && (running.length + chosen.length > 0 || waiting.some((other) => !other.writes))) continue;
    if ([...running, ...chosen].some((other) => other.writes)) break;
    chosen.push(check);
  }
  return chosen;
}

function start({ command: [program, ...args] }, cwd) {
  return new Promise((resolve) => {
    const began = Date.now();
    const output = [];
    const child = spawn(program, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => output.push(chunk));
    const end = (passed) =>
      resolve({ passed, seconds: (Date.now() - began) / 1000, output: Buffer.concat(output).toString('utf8').trim() });
    child.on('error', (error) => {
      output.push(Buffer.from(String(error)));
      end(false);
    });
    child.on('close', (code) => end(code === 0));
  });
}

function show(check, { passed, seconds, output }, log) {
  const title = `${passed ? 'passed' : 'FAILED'}  ${check.name} (${seconds.toFixed(0)} s)`;
  // What failed stays open in the log of GitHub; the rest is folded.
  if (onGitHub && passed) log(`::group::${title}\n${output}\n::endgroup::`);
  else log(`\n${title}${passed ? '' : `\n${output}`}`);
  if (onGitHub && !passed) log(`::error::${check.name} failed`);
}

/** Runs them all and returns the names of those that failed. */
export async function runSideBySide(checks, { cores, gigabytes, cwd, log = console.log }) {
  const waiting = [...checks];
  const running = new Map();
  const failed = [];
  while (waiting.length + running.size > 0) {
    for (const check of next({ waiting, running: [...running.keys()], cores, gigabytes })) {
      waiting.splice(waiting.indexOf(check), 1);
      log(`starts  ${check.name}`);
      running.set(
        check,
        start(check, cwd).then((result) => ({ check, result })),
      );
    }
    const { check, result } = await Promise.race(running.values());
    running.delete(check);
    show(check, result, log);
    if (!result.passed) failed.push(check.name);
  }
  log(failed.length > 0 ? `\nfailed: ${failed.join('; ')}` : `\nall ${checks.length} checks passed`);
  return failed;
}
