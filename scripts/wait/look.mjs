// Reads GitHub (with `gh`, as it is signed in) and dev's /health. Every request is a GET or a GraphQL query.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const OWNER = 'KnowScroll';
const NAME = 'knowscroll';
const REPOSITORY = `repos/${OWNER}/${NAME}`;
const DEV = ['app.dev.knowscroll.space', 'backend.dev.knowscroll.space'];

const run = promisify(execFile);

export async function gh(...args) {
  try {
    const { stdout } = await run('gh', ['api', ...args], { timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (error) {
    // Not `error.message`: it repeats the whole command.
    throw new Error(String(error.stderr || error.code || error.name).trim().split('\n')[0]);
  }
}

const PULL = `query($number: Int!) {
  repository(owner: "${OWNER}", name: "${NAME}") {
    pullRequest(number: $number) {
      state isDraft mergeable baseRefName headRefOid mergedAt
      mergeCommit { oid }
      mergeQueueEntry { state }
      timelineItems(last: 1, itemTypes: [REMOVED_FROM_MERGE_QUEUE_EVENT]) {
        nodes { ... on RemovedFromMergeQueueEvent { createdAt reason } }
      }
    }
  }
}`;

async function readPull(number) {
  const answer = await gh('graphql', '-f', `query=${PULL}`, '-F', `number=${number}`);
  const pull = answer.data.repository.pullRequest;
  const [removal] = pull.timelineItems.nodes;
  return {
    state: pull.state,
    draft: pull.isDraft,
    mergeable: pull.mergeable,
    base: pull.baseRefName,
    head: pull.headRefOid,
    mergedAt: pull.mergedAt,
    mergeCommit: pull.mergeCommit?.oid ?? null,
    queued: pull.mergeQueueEntry !== null,
    removal: removal ? { at: removal.createdAt, reason: removal.reason } : null,
  };
}

const runsOf = async (workflow, query) =>
  (await gh(`${REPOSITORY}/actions/workflows/${workflow}/runs?per_page=50&${query}`)).workflow_runs;

/** A run with the jobs of its latest attempt. */
async function withJobs({ id, status, conclusion }) {
  const { total_count: total, jobs } = await gh(`${REPOSITORY}/actions/runs/${id}/jobs?filter=latest&per_page=100`);
  if (total > jobs.length) throw new Error(`run ${id} has more than ${jobs.length} jobs`);
  return {
    id,
    status,
    conclusion,
    jobs: jobs.map((job) => ({
      name: job.name,
      conclusion: job.conclusion,
      completedAt: job.completed_at,
      failedStep: job.steps?.find((step) => step.conclusion === 'failure')?.name,
    })),
  };
}

/**
 * The newest run for the pull request itself: a run by hand on the same commit, or one of another pull request with the same
 * head, does not test this merge. GitHub names no pull request for a run that comes from a fork, so a fork is never green here.
 */
async function readRun(number, head) {
  const runs = await runsOf('checks.yml', `event=pull_request&head_sha=${head}`);
  const newest = runs.find(({ pull_requests: pulls }) => pulls.some((pull) => pull.number === number));
  return newest ? withJobs(newest) : null;
}

async function readQueueRun(number, base) {
  const runs = await runsOf('checks.yml', 'event=merge_group');
  const newest = runs.find((one) => one.head_branch.startsWith(`gh-readonly-queue/${base}/pr-${number}-`));
  return newest ? withJobs(newest) : null;
}

/** Deploys by a push and by hand: one started by hand can replace a waiting one. */
async function readDeploys(mergedAt) {
  const runs = await runsOf('deploy.yml', `branch=dev&created=${encodeURIComponent(`>=${mergedAt}`)}`);
  const [newest, ...older] = runs;
  return newest ? [await withJobs(newest), ...older.map(({ id, status, conclusion }) => ({ id, status, conclusion }))] : [];
}

async function readServed(mergeCommit) {
  return Promise.all(
    DEV.map(async (host) => {
      // During a deploy a host may not answer for a moment.
      const answer = await fetch(`https://${host}/health`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      const commit = answer?.ok ? (await answer.json()).commit : null;
      if (!commit) return { host, commit: 'no answer', holdsMerge: false };
      if (commit === mergeCommit) return { host, commit, holdsMerge: true };
      const { status } = await gh(`${REPOSITORY}/compare/${mergeCommit}...${commit}?per_page=1`);
      return { host, commit, holdsMerge: status === 'ahead' };
    }),
  );
}

/** Reads only what the question needs at this stage. See `verdict.mjs` for what it means. */
export async function lookAt(number, { head, until, since }) {
  const pull = await readPull(number);
  if (pull.state !== 'OPEN') {
    if (pull.state !== 'MERGED' || until !== 'live') return { pull };
    const [deploys, served] = await Promise.all([readDeploys(pull.mergedAt), readServed(pull.mergeCommit)]);
    return { pull, deploys, served };
  }
  const dropped = !pull.queued && pull.removal?.reason === 'failed_checks' && pull.removal.at >= since;
  const [checks, queueRun] = await Promise.all([
    readRun(number, head),
    dropped ? readQueueRun(number, pull.base) : null,
  ]);
  return { pull, run: checks, queueRun };
}
