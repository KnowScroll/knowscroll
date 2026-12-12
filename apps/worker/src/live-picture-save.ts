import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { faultLine, type JudgementSeen, type MakeObserver, type RoundSeen } from '@knowscroll/backend/modules/content';

/**
 * `content live-picture make --save-dir <dir>` (#895, D-483): everything the generator wrote and saw, in files an operator can open, written as the
 * run goes (so a run that is stopped, or that stops itself, still leaves what it had). Nothing here is a secret: the programs are the model's own
 * text, the faults and verdicts are the checker's and the judge's, the screenshots are of the drawing. Layout:
 *
 *   <dir>/attempt-1/round-0/program.js      the program as the writer answered it
 *   <dir>/attempt-1/round-0/answer.json     its title, controls, plan and numbers
 *   <dir>/attempt-1/round-0/faults.txt      how many faults, how many distinct, and the first {@link MAX_FAULT_LINES} lines as the checker found them
 *   <dir>/attempt-1/round-0/state-01.jpg    the drawing at each whole state, light scheme (clean or not)
 *   <dir>/attempt-1/judge/paragraph-03.jpg  what the strict judge was shown
 *   <dir>/attempt-1/judge/verdict.json      what it answered (scores, fixes), or why there was no verdict
 *   <dir>/judge-fix/round-0/...             the judge-fix round (Q44 A): the request that carried the judge's fixes (round-0) and any checker repairs of its
 *                                           answer, saved like an attempt's rounds
 *   <dir>/judge-fix/judge/...               what the judge was shown of the new program, and its verdict
 *   <dir>/result.json                       the one line the command printed
 */

/** The most fault lines kept for a round: the first of them tell the story, the rest only repeat it at other places. */
export const MAX_FAULT_LINES = 50;

const two = (n: number): string => String(n).padStart(2, '0');

export interface SaveObserver extends MakeObserver {
  /** The folder everything goes in (absolute). */
  readonly dir: string;
  /** Writes the printed result of the command. */
  readonly result: (report: unknown) => Promise<void>;
}

/** The folder a round or a judgement is saved in: the attempt's, or `judge-fix` for the one extra round (there is only one). */
const placeOf = (seen: { readonly attempt: number; readonly stage?: 'judge-fix' | undefined }): [string] => [
  seen.stage === 'judge-fix' ? 'judge-fix' : `attempt-${String(seen.attempt + 1)}`,
];

export function makeSaveObserver(dir: string): SaveObserver {
  const root = resolve(dir);
  const ensure = async (...parts: string[]): Promise<string> => {
    const path = join(root, ...parts);
    await mkdir(path, { recursive: true });
    return path;
  };

  const round = async (seen: RoundSeen): Promise<void> => {
    const folder = await ensure(...placeOf(seen), `round-${String(seen.round)}`);
    const { code, ...rest } = seen.answer;
    const distinct = new Set(seen.faults.map((fault) => fault.text)).size;
    const lines = seen.faults.slice(0, MAX_FAULT_LINES).map((fault) => faultLine(fault, seen.paragraphStates));
    const more = seen.faults.length - lines.length;
    await Promise.all([
      writeFile(join(folder, 'program.js'), `${code}\n`),
      writeFile(join(folder, 'answer.json'), `${JSON.stringify(rest, null, 1)}\n`),
      writeFile(
        join(folder, 'faults.txt'),
        `${String(seen.faults.length)} faults, ${String(distinct)} distinct (a text seen in light and dark and at every quarter step is one)\n${lines.join('\n')}${more > 0 ? `\n... and ${String(more)} more` : ''}\n`,
      ),
      ...seen.shots.map((shot) => writeFile(join(folder, `state-${two(shot.state + 1)}.jpg`), shot.bytes)),
    ]);
  };

  const judgement = async (seen: JudgementSeen): Promise<void> => {
    const folder = await ensure(...placeOf(seen), 'judge');
    const verdict =
      seen.outcome.kind === 'judged'
        ? { judged: true, ...seen.outcome.verdict }
        : { judged: false, code: seen.outcome.code, stopsTheRun: seen.outcome.stop };
    await Promise.all([
      writeFile(join(folder, 'verdict.json'), `${JSON.stringify(verdict, null, 1)}\n`),
      ...seen.pictures.map((picture) =>
        writeFile(join(folder, `paragraph-${two(picture.shot.state + 1)}.jpg`), picture.shot.bytes),
      ),
    ]);
  };

  return {
    dir: root,
    round,
    judgement,
    result: async (report) => {
      await mkdir(root, { recursive: true });
      await writeFile(join(root, 'result.json'), `${JSON.stringify(report, null, 1)}\n`);
    },
  };
}
