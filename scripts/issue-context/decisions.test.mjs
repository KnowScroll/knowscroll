import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decisionFiles, decisionLog, decisionProblems } from './decisions.mjs';
import { decisionExcerpt, headings } from './lookup.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'ks decisions '));
after(() => rmSync(scratch, { recursive: true, force: true }));

const entry = (id, title, body = 'Text.') => '## ' + id + ' · 2026-01-01 · ' + title + '\n\n' + body + '\n';

function logOf(files) {
  const checkout = mkdtempSync(join(scratch, 'checkout-'));
  mkdirSync(join(checkout, 'docs/v2/decisions'), { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(checkout, 'docs/v2/decisions', name), text);
  return checkout;
}

test('the log in this checkout is sound', () => {
  const files = decisionFiles(root);
  assert.ok(files.length > 400);
  assert.deepEqual(decisionProblems(files), []);
});

test('files are read by number, and a file with no final newline cannot swallow the next heading', () => {
  const checkout = logOf({
    'D-1000.md': entry('D-1000', 'Last'),
    'D-002.md': entry('D-002', 'Second').trimEnd(),
    'D-010.md': entry('D-010', 'Third'),
  });
  assert.deepEqual(
    headings(decisionLog(checkout)).map((heading) => heading.id),
    ['D-002', 'D-010', 'D-1000'],
  );
});

test('a decision file with an addendum reads as one excerpt', () => {
  const text = entry('D-001', 'First', 'Original') + '\n## D-001 · addendum · 2026-01-03 · Update\n\nNew ruling\n';
  const checkout = logOf({ 'D-001.md': text, 'D-002.md': entry('D-002', 'Other', 'Elsewhere') });
  const source = decisionLog(checkout);
  const excerpt = decisionExcerpt(source, headings(source), 'D-001');
  assert.equal(excerpt, text.trim());
  assert.deepEqual(decisionProblems(decisionFiles(checkout)), []);
});

test('a Windows checkout with CRLF line ends reads the same', () => {
  const text = entry('D-001', 'First', 'Original');
  const checkout = logOf({ 'D-001.md': text.replaceAll('\n', '\r\n') });
  assert.equal(decisionLog(checkout), text);
  assert.deepEqual(decisionProblems(decisionFiles(checkout)), []);
});

test('refuses a second file for one number, whatever it is called', () => {
  for (const name of ['D-0007.md', 'D-007-other-title.md', 'D-007 copy.md', 'd-007.md']) {
    const problems = decisionProblems([{ name, text: entry('D-007', 'Twin') }]);
    assert.equal(problems.length, 1, name);
    assert.match(problems[0], /not a decision file name/);
  }
});

test('refuses a file whose heading carries another number', () => {
  const problems = decisionProblems([{ name: 'D-008.md', text: entry('D-007', 'Copied') }]);
  assert.match(problems.join('\n'), /first line must be "## D-008/);
  assert.match(problems.join('\n'), /is not a D-008 heading/);
});

test('refuses two decisions joined in one file, the usual bad end of a number conflict', () => {
  const text = entry('D-007', 'Ours') + '\n' + entry('D-007', 'Theirs');
  assert.match(decisionProblems([{ name: 'D-007.md', text }]).join('\n'), /two decisions use D-007/);
});

test('refuses a heading that the lookup would not find', () => {
  const problems = decisionProblems([{ name: 'D-009.md', text: '## D-009 · No date here\n\nText.\n' }]);
  assert.match(problems.join('\n'), /with a date and a title/);
});

test('the command prints one decision, and the error for an unknown number', () => {
  const cli = join(root, 'scripts/issue-context/cli.mjs');
  const run = (id) => execFileSync(process.execPath, [cli, 'decision', id], { cwd: root, encoding: 'utf8' });
  assert.match(run('D-001'), /^## D-001 · /);
  assert.throws(() => run('D-000'), /Unknown decision D-000\. Search headings in docs\/v2\/decisions\//);
});
