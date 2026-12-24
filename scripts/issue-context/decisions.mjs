// The decision log: one file for each number in docs/v2/decisions/ (docs/v2/decisions.md says how to add one).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIRECTORY = 'docs/v2/decisions';
const FILE_NAME = /^D-(\d{3}|[1-9]\d{3,})\.md$/;
const HEADING = /^## D-\d+ · (addendum · )?\d{4}-\d\d-\d\d · .+$/;

/** Every file in the log folder, lowest number first. */
export function decisionFiles(root) {
  const directory = resolve(root, DIRECTORY);
  return readdirSync(directory)
    .filter((name) => !name.startsWith('.')) // Finder and external drives leave hidden files
    .map((name) => ({ name, number: Number(FILE_NAME.exec(name)?.[1] ?? 0) }))
    .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name))
    .map(({ name }) => ({
      name,
      // A Windows checkout may have CRLF line ends.
      text: readFileSync(resolve(directory, name), 'utf8').replaceAll('\r\n', '\n'),
    }));
}

/** The whole log as one text, lowest number first. */
export function decisionLog(root) {
  return decisionFiles(root)
    .map((file) => file.text.trimEnd() + '\n')
    .join('\n');
}

/** What is wrong with the files, as sentences. An empty list means the log is sound. */
export function decisionProblems(files) {
  return files.flatMap(({ name, text }) => problemsIn(name, text));
}

function problemsIn(name, text) {
  const id = FILE_NAME.exec(name) && name.slice(0, -'.md'.length);
  if (!id) return [name + ': not a decision file name. Use D-<number>.md with at least three digits, one per number.'];
  const problems = [];
  if (!text.startsWith('## ' + id + ' · ')) problems.push(name + ': the first line must be "## ' + id + ' · …".');
  // A heading with no text under it decides nothing (D-415 has one), so only headings with text count.
  let decisions = 0;
  for (const entry of text.split(/^(?=## D-)/m).filter((part) => part.startsWith('## D-'))) {
    const [heading, ...body] = entry.split('\n');
    const found = HEADING.exec(heading);
    if (!found || !heading.startsWith('## ' + id + ' · '))
      problems.push(name + ': "' + heading.slice(0, 60) + '" is not a ' + id + ' heading with a date and a title.');
    else if (!found[1] && body.join('').trim()) decisions += 1;
  }
  if (decisions > 1)
    problems.push(name + ': two decisions use ' + id + '. Move the newer one to the next free number.');
  return problems;
}
