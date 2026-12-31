// What a look at GitHub and dev means for an agent that waits for a pull request. No network and no clock here.

// The checks the `dev` ruleset asks for.
export const REQUIRED = ['integrity', 'static', 'backend', 'build', 'client', 'release', 'simulation'];

export const EXIT = {
  GREEN: 0,
  MERGED: 0,
  LIVE: 0,
  RED: 1,
  DEPLOY_FAILED: 2,
  NOT_QUEUED: 3,
  REMOVED: 4,
  HEAD_MOVED: 5,
  BLOCKED: 6,
  NO_RUN: 7,
  STILL_WAITING: 8,
  UNKNOWN: 9,
};

const PASSED = ['success', 'skipped'];
const FAILED = ['failure', 'timed_out', 'startup_failure'];

const end = (word, detail) => ({ word, detail });
/** Not over yet. With `minutes`, a wait for the same thing that lasts that long ends as `then`. */
const wait = (reason, minutes, then) => ({ reason, minutes, then });

/** The failed job that ended first, as text: the required checks that only collect others fail after it. */
function firstFailure(run) {
  const [job] = run.jobs
    .filter(({ conclusion }) => FAILED.includes(conclusion))
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  return `${job ? `${job.name}, step "${job.failedStep ?? 'unknown'}"` : `the run ended as ${run.conclusion}`}, run ${run.id}`;
}

/** Green is only said of a finished, successful run that holds every required check. */
function readChecks(run) {
  if (!run) return wait('a checks run for this head', 5, end('NO_RUN', 'no checks run started for this head'));
  if (run.status === 'completed' && !PASSED.includes(run.conclusion) && !FAILED.includes(run.conclusion))
    return wait('a new checks run', 5, end('NO_RUN', `run ${run.id} ended as ${run.conclusion} and no other came`));
  // Stopping a run makes `client` and `backend` fail as well, so a stopped job says nothing before the run has ended.
  const stopped = run.jobs.some(({ conclusion }) => conclusion === 'cancelled');
  const failed = run.jobs.some(({ conclusion }) => FAILED.includes(conclusion));
  if (FAILED.includes(run.conclusion) || (failed && !stopped)) return end('RED', firstFailure(run));

  const open = REQUIRED.filter(
    (name) => !run.jobs.some((job) => job.name === name && PASSED.includes(job.conclusion)),
  );
  if (run.status !== 'completed') return wait(`checks: ${open.join(', ') || 'the end of the run'}`);
  if (open.length > 0) return end('UNKNOWN', `run ${run.id} passed without ${open.join(', ')}`);
  return end('GREEN', `run ${run.id}`);
}

function readQueue({ pull, queueRun }, since) {
  if (pull.queued) return wait('the merge queue');
  const { removal } = pull;
  if (removal && removal.at >= since) {
    // GitHub can say "removed: merged" a moment before it says "merged".
    if (removal.reason === 'merged') return wait('GitHub to show the merge', 5, end('UNKNOWN', 'left the queue as merged'));
    if (queueRun && FAILED.includes(queueRun.conclusion)) return end('RED', `merge queue: ${firstFailure(queueRun)}`);
    return end('REMOVED', `the merge queue dropped it: ${removal.reason}`);
  }
  const before = removal ? `; at ${removal.at} the queue had dropped it: ${removal.reason}` : '';
  return wait('someone to queue it', 3, end('NOT_QUEUED', `the checks are green and it is not in the queue${before}`));
}

function readDeploy({ pull, deploys, served }) {
  if (pull.base !== 'dev') return end('BLOCKED', `it went into ${pull.base}, not dev`);
  if (served.every(({ holdsMerge }) => holdsMerge)) return end('LIVE', `dev serves ${served[0].commit}`);
  const [newest] = deploys;
  if (!newest) return wait('a deploy to start', 5, end('NO_RUN', 'no deploy started after the merge'));
  if (deploys.some(({ status }) => status !== 'completed')) return wait('the deploy');
  if (newest.conclusion === 'cancelled') return wait('the deploy that replaces a cancelled one', 5, end('DEPLOY_FAILED', firstFailure(newest)));
  if (newest.conclusion !== 'success') return end('DEPLOY_FAILED', firstFailure(newest));
  const behind = served.filter(({ holdsMerge }) => !holdsMerge).map(({ host, commit }) => `${host}: ${commit}`);
  return wait('dev to serve the merge', 5, end('UNKNOWN', `the deploy passed, but ${behind.join(', ')}`));
}

/**
 * @param ask `{ head, until, since }`: the commit, `green`, `merged` or `live`, and when the waiting began (ISO time)
 * @param look what `look.mjs` read just now
 */
export function verdict({ head, until, since }, look) {
  const { pull } = look;
  // Right after a push GitHub can still name the commit before it.
  if (pull.head !== head) return wait('GitHub to show this head', 2, end('HEAD_MOVED', `the pull request is at ${pull.head}`));
  if (pull.state === 'MERGED') return until === 'live' ? readDeploy(look) : end('MERGED', `as ${pull.mergeCommit}`);
  if (pull.state === 'CLOSED') return end('BLOCKED', 'closed without a merge');
  if (pull.mergeable === 'CONFLICTING') return end('BLOCKED', `it conflicts with ${pull.base}`);
  if (until !== 'green' && pull.draft) return end('BLOCKED', 'a draft cannot be merged');

  const checks = readChecks(look.run);
  if (checks.word !== 'GREEN') return checks;
  if (pull.mergeable !== 'MERGEABLE') return wait(`GitHub to say whether it conflicts with ${pull.base}`);
  return until === 'green' ? checks : readQueue(look, since);
}
