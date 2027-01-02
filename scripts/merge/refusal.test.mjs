// Run with `node --test scripts/merge/refusal.test.mjs`. CI runs it in the `integrity` job.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { REQUIRED } from '../wait/verdict.mjs';
import { refusal } from './refusal.mjs';

const HEAD = 'a'.repeat(40);
const PULL = { state: 'OPEN', draft: false, mergeable: 'MERGEABLE', base: 'dev', head: HEAD, queued: false, removal: null };
const GREEN = {
  id: 7,
  status: 'completed',
  conclusion: 'success',
  jobs: REQUIRED.map((name) => ({ name, conclusion: 'success', completedAt: '2027-01-02T05:30:00Z' })),
};
const COMMIT = { oid: HEAD, message: 'Talk: keep the draft (#1)', authors: [{ name: 'Mira', login: 'mira' }] };
const CREDITS = { author: 'mira', title: 'Keep the draft', body: 'Part of #1.', commits: [COMMIT] };

const asked = ({ pull, run = GREEN, commit, ...credits } = {}) =>
  refusal(
    HEAD,
    { pull: { ...PULL, ...pull }, run },
    { ...CREDITS, ...(commit && { commits: [COMMIT, { ...COMMIT, ...commit }] }), ...credits },
  );

test('a green, reviewed pull request by one person may go in', () => assert.equal(asked(), null));

test('only the reviewed commit, for dev, ready and not queued yet', () => {
  assert.match(asked({ pull: { head: 'b'.repeat(40) } }), /not at the reviewed commit/);
  assert.match(asked({ pull: { base: 'main' } }), /into main, not dev/);
  assert.match(asked({ pull: { draft: true } }), /a draft/);
  assert.match(asked({ pull: { queued: true } }), /in the queue already/);
});

test('only when every required check has passed', () => {
  const red = { ...GREEN.jobs[0], conclusion: 'failure', failedStep: 'Web smoke' };
  assert.match(asked({ run: { ...GREEN, conclusion: 'failure', jobs: [red, ...GREEN.jobs.slice(1)] } }), /Web smoke/);
  assert.match(asked({ run: { ...GREEN, status: 'in_progress', conclusion: null, jobs: [] } }), /still waits for checks/);
  assert.match(asked({ run: null }), /still waits for a checks run/);
  assert.match(asked({ pull: { mergeable: 'CONFLICTING' } }), /conflicts with dev/);
});

test('no name but the author of the pull request reaches dev', () => {
  assert.match(asked({ commit: { message: 'Fix\n\nCo-authored-by: Some Tool <tool@example.com>' } }), /Co-authored-by: Some Tool/);
  assert.match(asked({ commit: { message: 'Fix\n\n🤖 Generated with [Some Tool](https://example.com)' } }), /Generated with/);
  assert.match(asked({ body: 'Part of #1.\n\n🤖 Generated with Some Tool' }), /pull request's text/);
  assert.match(asked({ commit: { authors: [{ name: 'codex-1' }] } }), /"codex-1", who is no GitHub account/);
  assert.match(asked({ commit: { authors: [...COMMIT.authors, { name: 'Ravi', login: 'ravi' }] } }), /is by ravi, not by mira/);
  assert.equal(asked({ commit: { message: 'The list is generated with `build-list.mjs`' } }), null);
});
