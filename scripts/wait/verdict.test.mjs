// Run with `node --test scripts/wait/verdict.test.mjs`. CI runs it in the `integrity` job.
// The runs are shortened from real ones: the same names, results and order of ending.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { untilOver } from './until-over.mjs';
import { EXIT, REQUIRED, verdict } from './verdict.mjs';

const HEAD = 'a'.repeat(40);
const MERGE = 'b'.repeat(40);
const LATER = 'c'.repeat(40);
const SINCE = '2026-12-25T05:00:00.000Z';

const job = (name, conclusion, completedAt = '2026-12-25T05:30:00Z', failedStep = undefined) => ({
  name,
  conclusion,
  completedAt,
  failedStep,
});
const runOf = (conclusion, ...special) => ({
  id: 7,
  status: conclusion ? 'completed' : 'in_progress',
  conclusion,
  jobs: [
    ...REQUIRED.filter((name) => !special.some((one) => one.name === name)).map((name) => job(name, 'success')),
    ...special,
  ],
});
const GREEN = runOf('success', job('plan', 'success'), job('simulation', 'skipped'), job('release', 'skipped'));
const RED = runOf(
  'failure',
  job('client', 'failure', '2026-12-25T05:55:59Z', 'every part passed'),
  job('client e2e (6/8)', 'failure', '2026-12-25T05:54:48Z', 'Web smoke'),
);

const pullOf = (changes) => ({
  state: 'OPEN',
  draft: false,
  mergeable: 'MERGEABLE',
  base: 'dev',
  head: HEAD,
  mergedAt: null,
  mergeCommit: null,
  queued: false,
  removal: null,
  ...changes,
});
const merged = pullOf({ state: 'MERGED', mergeable: 'UNKNOWN', mergedAt: '2026-12-25T06:00:00Z', mergeCommit: MERGE });
const removed = (reason, at = '2026-12-25T05:56:08Z') => pullOf({ removal: { at, reason } });
const read = (until, look) => verdict({ head: HEAD, until, since: SINCE }, { pull: pullOf(), run: GREEN, ...look });

const isOver = (step, word, detail = /./) => {
  assert.equal(step.word, word, JSON.stringify(step));
  assert.match(step.detail, detail);
};
/** It waits for `reason`; `word` is how that ends if it lasts, and without one only the time limit ends it. */
const isWaiting = (step, reason, word) => {
  assert.equal(step.word, undefined, JSON.stringify(step));
  assert.match(step.reason, reason);
  assert.equal(step.then?.word, word);
};

test('green is a finished, successful run with all seven required checks', () => {
  isOver(read('green'), 'GREEN');
  isWaiting(read('green', { run: { ...GREEN, status: 'in_progress', conclusion: null } }), /the end of the run/);
});

test('green is never said early: before `plan` has ended, or with a check open or missing', () => {
  isWaiting(read('green', { run: { id: 7, status: 'queued', conclusion: null, jobs: [] } }), /integrity, static/);
  isWaiting(read('green', { run: runOf(null, job('client', null, null)) }), /^checks: client$/);
  for (const name of REQUIRED) {
    const jobs = GREEN.jobs.filter((one) => one.name !== name);
    isWaiting(read('green', { run: { ...GREEN, status: 'in_progress', conclusion: null, jobs } }), new RegExp(name));
    isOver(read('green', { run: { ...GREEN, jobs } }), 'UNKNOWN', new RegExp(`without ${name}`));
  }
});

test('any result but success and skipped keeps a required check from counting', () => {
  for (const odd of ['neutral', 'stale', 'action_required', 'something new', null])
    assert.notEqual(read('green', { run: runOf('success', job('client', odd)) }).word, 'GREEN', String(odd));
  for (const odd of ['neutral', 'stale', 'action_required', 'something new'])
    assert.notEqual(read('green', { run: { ...GREEN, conclusion: odd } }).word, 'GREEN', odd);
});

test('red names the job that failed first, and does not wait for the rest', () => {
  isOver(read('green', { run: RED }), 'RED', /^client e2e \(6\/8\), step "Web smoke", run 7$/);
  const early = runOf(null, job('static', 'failure', '2026-12-25T05:10:00Z', 'Import boundaries'), job('client', null, null));
  isOver(read('live', { run: early }), 'RED', /static, step "Import boundaries"/);
  isOver(read('green', { run: { id: 7, status: 'completed', conclusion: 'startup_failure', jobs: [] } }), 'RED', /startup_failure/);
});

test('a stopped run is neither red nor green, although stopping makes `client` fail', () => {
  const stopped = [job('static', 'cancelled'), job('client', 'failure', '2026-12-25T05:41:00Z', 'every part passed')];
  isWaiting(read('green', { run: runOf(null, ...stopped) }), /checks: static, client/);
  isWaiting(read('green', { run: runOf('cancelled', ...stopped) }), /new checks run/, 'NO_RUN');
  isWaiting(read('green', { run: { ...GREEN, conclusion: 'cancelled' } }), /new checks run/, 'NO_RUN');
  isWaiting(read('green', { run: null }), /checks run/, 'NO_RUN');
});

test('another head, a closed pull request, a conflict and a draft', () => {
  isWaiting(read('green', { pull: pullOf({ head: LATER }) }), /this head/, 'HEAD_MOVED');
  isWaiting(read('merged', { pull: { ...merged, head: LATER } }), /this head/, 'HEAD_MOVED');
  isOver(read('green', { pull: pullOf({ state: 'CLOSED' }) }), 'BLOCKED', /closed/);
  isOver(read('green', { pull: pullOf({ mergeable: 'CONFLICTING' }) }), 'BLOCKED', /conflicts with dev/);
  isWaiting(read('green', { pull: pullOf({ mergeable: 'UNKNOWN' }) }), /whether it conflicts/);
  isOver(read('green', { pull: pullOf({ draft: true }) }), 'GREEN');
  isOver(read('merged', { pull: pullOf({ draft: true }) }), 'BLOCKED', /draft/);
});

test('from green to merged', () => {
  isWaiting(read('merged'), /queue it/, 'NOT_QUEUED');
  isWaiting(read('merged', { pull: pullOf({ queued: true }) }), /merge queue/);
  isOver(read('merged', { pull: merged, run: undefined }), 'MERGED', new RegExp(MERGE));
  isOver(read('green', { pull: merged, run: undefined }), 'MERGED');
});

test('out of the queue: failed there, dropped, already merged, or an old story', () => {
  isOver(read('merged', { pull: removed('failed_checks'), queueRun: RED }), 'RED', /^merge queue: client e2e \(6\/8\)/);
  isOver(read('merged', { pull: removed('failed_checks'), queueRun: GREEN }), 'REMOVED', /failed_checks/);
  isOver(read('merged', { pull: removed('manual'), queueRun: null }), 'REMOVED', /manual/);
  isWaiting(read('merged', { pull: removed('merged') }), /show the merge/, 'UNKNOWN');
  const old = read('merged', { pull: removed('failed_checks', '2026-12-24T05:00:00Z') });
  isWaiting(old, /queue it/, 'NOT_QUEUED');
  assert.match(old.then.detail, /2026-12-24T05:00:00Z the queue had dropped it: failed_checks/);
});

test('from merged to live', () => {
  const served = (...commits) => commits.map((commit) => ({ host: 'a host', commit, holdsMerge: commit !== HEAD }));
  const deploy = (conclusion, ...jobs) => ({ id: 9, status: conclusion ? 'completed' : 'in_progress', conclusion, jobs });
  const live = (deploys, ...commits) => read('live', { pull: merged, deploys, served: served(...commits) });
  const broken = deploy('failure', job('deploy', 'failure', '2026-12-25T06:03:00Z', 'Check it from outside'));

  isOver(live([deploy('success')], MERGE, MERGE), 'LIVE');
  isOver(live([], LATER, LATER), 'LIVE', new RegExp(LATER));
  isWaiting(live([], HEAD, HEAD), /deploy to start/, 'NO_RUN');
  isWaiting(live([deploy(null)], MERGE, HEAD), /the deploy$/);
  isWaiting(live([deploy('success')], MERGE, HEAD), /dev to serve/, 'UNKNOWN');
  isOver(live([broken], HEAD, HEAD), 'DEPLOY_FAILED', /deploy, step "Check it from outside", run 9/);
  isWaiting(live([deploy(null), broken], HEAD, HEAD), /the deploy$/);
  isWaiting(live([deploy('cancelled')], HEAD, HEAD), /replaces a cancelled one/, 'DEPLOY_FAILED');
  isOver(read('live', { pull: { ...merged, base: 'stage' } }), 'BLOCKED', /stage, not dev/);
});

/** Plays `looks`, one each half minute and the last one for ever, and counts the minutes. An Error is a look that failed. */
async function play(looks, { until = 'green', maxMinutes = 90, asleep = 0 } = {}) {
  let time = Date.parse(SINCE);
  let turn = 0;
  const said = [];
  const result = await untilOver(
    { head: HEAD, until, maxMinutes },
    {
      look: async () => {
        const next = looks[Math.min(turn++, looks.length - 1)];
        if (next instanceof Error) throw next;
        return { pull: pullOf(), run: GREEN, ...next };
      },
      now: () => time,
      pause: async (milliseconds) => void (time += milliseconds + asleep),
      say: (text) => said.push(text),
    },
  );
  return { ...result, minutes: (time - Date.parse(SINCE)) / 60_000, said };
}
const open = { run: runOf(null, job('client', null, null)) };
const offline = new Error('no network');

test('the wait ends when its answer comes, and says each thing it waits for once', async () => {
  const { word, minutes, said } = await play([open, open, open, {}]);
  assert.deepEqual({ word, minutes, said }, { word: 'GREEN', minutes: 1.5, said: ['waiting for checks: client'] });
});

test('patience is counted for one reason at a time', async () => {
  const none = { run: null };
  assert.deepEqual(await play([none]).then(({ word, minutes }) => [word, minutes]), ['NO_RUN', 5]);
  const late = await play([...Array(9).fill(none), open, {}]);
  assert.equal(late.word, 'GREEN');
});

test('a laptop that sleeps between two looks does not use up the patience', async () => {
  const none = { run: null };
  assert.equal((await play([none, none, none, {}], { maxMinutes: 600, asleep: 60 * 60_000 })).word, 'GREEN');
});

test('the time limit names what is open', async () => {
  const { word, detail, minutes } = await play([open], { maxMinutes: 3 });
  assert.deepEqual([word, minutes], ['STILL_WAITING', 3]);
  assert.match(detail, /checks: client/);
});

test('a failed look is never an answer: the first ends the wait, later ones get ten minutes', async () => {
  assert.deepEqual(await play([offline]).then(({ word, minutes }) => [word, minutes]), ['UNKNOWN', 0]);
  assert.deepEqual(await play([open, offline]).then(({ word, minutes }) => [word, minutes]), ['UNKNOWN', 10.5]);
  assert.equal((await play([open, offline, offline, {}])).word, 'GREEN');
});

test('every way to end has an exit code, and only the good ones give 0', () => {
  assert.deepEqual(Object.keys(EXIT).filter((word) => EXIT[word] === 0), ['GREEN', 'MERGED', 'LIVE']);
});
