// Why a pull request may not go into the merge queue. No network here.
import { verdict } from '../wait/verdict.mjs';

/** Lines that credit a tool or a second author. The squash commit would carry them onto `dev`. */
const CREDIT = /^\W*(co-authored-by:|assisted-by:|generated (with|by)\b).*$/im;

/** The first commit or text that would put another name than the author's onto `dev`, or null. */
function foreignName({ author, title, body, commits }) {
  const credit = CREDIT.exec(`${title}\n${body}`);
  if (credit) return `the pull request's text says "${credit[0].trim()}"`;
  for (const { oid, message, authors } of commits) {
    const line = CREDIT.exec(message);
    if (line) return `commit ${oid.slice(0, 9)} says "${line[0].trim()}"`;
    const other = authors.find(({ login }) => login !== author);
    if (other) return `commit ${oid.slice(0, 9)} is by ${other.login ?? `"${other.name}", who is no GitHub account`}, not by ${author}`;
  }
  return null;
}

/**
 * @param head the full commit that was reviewed
 * @param look what `wait/look.mjs` read just now
 * @param credits the pull request's author, title, body and commits
 * @returns why not, as text, or null when it may go in
 */
export function refusal(head, look, credits) {
  const { pull } = look;
  if (pull.head !== head) return `it is at ${pull.head}, not at the reviewed commit`;
  if (pull.base !== 'dev') return `it goes into ${pull.base}, not dev`;
  if (pull.draft) return 'it is a draft';
  if (pull.queued) return 'it is in the queue already';
  const checks = verdict({ head, until: 'green' }, look);
  if (checks.word !== 'GREEN') return checks.detail ?? `it still waits for ${checks.reason}`;
  return foreignName(credits);
}
