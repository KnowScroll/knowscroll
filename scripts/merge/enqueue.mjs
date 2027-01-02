#!/usr/bin/env node
// Puts a green, reviewed pull request into the merge queue of dev, pinned to the commit that was reviewed.
//
//   node scripts/merge/enqueue.mjs 1133 --head <the reviewed commit, 40 characters>
//
// It cannot know whether somebody reviewed that commit: that is your word.
// A merge is a release: dev deploys it. Then wait with `scripts/wait/cli.mjs --until live`.
import { parseArgs } from 'node:util';

import { gh, lookAt } from '../wait/look.mjs';
import { refusal } from './refusal.mjs';

const CREDITS = `query($number: Int!, $after: String) {
  repository(owner: "KnowScroll", name: "knowscroll") {
    pullRequest(number: $number) {
      id title body author { login }
      commits(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { commit { oid message authors(first: 10) { nodes { name user { login } } } } }
      }
    }
  }
}`;

const ENQUEUE = `mutation($id: ID!, $head: GitObjectID!) {
  enqueuePullRequest(input: { pullRequestId: $id, expectedHeadOid: $head }) { mergeQueueEntry { position } }
}`;

async function readCredits(number) {
  const commits = [];
  for (let after = null; ; ) {
    const page = after ? ['-f', `after=${after}`] : [];
    const answer = await gh('graphql', '-f', `query=${CREDITS}`, '-F', `number=${number}`, ...page);
    const pull = answer.data.repository.pullRequest;
    for (const { commit } of pull.commits.nodes)
      commits.push({
        oid: commit.oid,
        message: commit.message,
        authors: commit.authors.nodes.map(({ name, user }) => ({ name, login: user?.login })),
      });
    if (!pull.commits.pageInfo.hasNextPage)
      return { id: pull.id, author: pull.author.login, title: pull.title, body: pull.body, commits };
    after = pull.commits.pageInfo.endCursor;
  }
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { head: { type: 'string' } } });
const number = Number(positionals[0]);
const { head } = values;
if (positionals.length !== 1 || !(number > 0) || !/^[0-9a-f]{40}$/.test(head ?? '')) {
  console.error('usage: node scripts/merge/enqueue.mjs <pull request> --head <40-character commit>');
  process.exit(2);
}

let sent = false;
try {
  const [look, credits] = await Promise.all([lookAt(number, { head, until: 'green' }), readCredits(number)]);
  const why = refusal(head, look, credits);
  if (why) throw new Error(why);
  sent = true;
  const answer = await gh('graphql', '-f', `query=${ENQUEUE}`, '-f', `id=${credits.id}`, '-f', `head=${head}`);
  console.log(`#${number} is in the queue, at place ${answer.data.enqueuePullRequest.mergeQueueEntry.position}`);
} catch (error) {
  console.error(`#${number}: ${sent ? 'GitHub did not say yes. Look whether it is in the queue' : 'not queued'}: ${error.message}`);
  process.exit(1);
}
