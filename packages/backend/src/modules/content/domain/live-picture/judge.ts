/**
 * The strict judge of a live code picture (#895, D-477, D-480): the rubric it is given, how its answer is read, and the gate a picture must
 * pass to be stored. Pure. The rubric is the round-6 prototype's (`judge.mjs` `RUBRIC`: five scores of 0 to 2 and at most four fixes) with
 * one change: the picture judge's contract (`production/picture-judge.ts`) fixes the answer as a JSON object `{"text": "..."}`, so the
 * rubric asks for the verdict as plain lines inside that text, which the parser here reads. Sonnet judges from screenshots at each paragraph.
 */

/**
 * A picture is stored only when the strict judge's total is at least this (of 10). Round 6 (six held-out pictures, the same judge): the
 * fixed pictures scored about 4 and MiniMax's best of three 5.0 on average, so 6 is above both: a stored live picture has to be clearly better
 * than the picture it replaces, and anything below leaves the fixed picture as it is.
 */
export const LIVE_PICTURE_GATE = 6;

export const JUDGE_SCORES = ['mechanism', 'labels', 'follows', 'readable', 'plate'] as const;
export type JudgeScore = (typeof JUDGE_SCORES)[number];

/** The judge's verdict: five scores of 0 to 2, their sum, and the fixes it names (at most four, the most important first). */
export interface Verdict {
  readonly scores: Readonly<Record<JudgeScore, number>>;
  readonly total: number;
  readonly fixes: readonly string[];
}

export const passesGate = (total: number): boolean => total >= LIVE_PICTURE_GATE;

export const JUDGE_INSTRUCTIONS = `You judge one explanatory picture from a short illustrated essay read on a phone. You see the picture once per paragraph, in order, and the paragraphs. Judge what a reader sees, not the code.

Score each from 0 to 2:
- mechanism: it draws the thing the paragraphs describe (recognisable chambers and valves, cells and a gap, an orbit and a tilted Earth), not abstract blobs or a list of words.
- labels: every label sits on or right beside the thing it names; none float in a row below the drawing; none are cut off or shortened with "...".
- follows: each paragraph visibly changes the piece it talks about, and the one highlighted colour marks that piece.
- readable: every word is easy to read (no smeared or doubled text, enough contrast, nothing cramped), and nothing overlaps.
- plate: the space is used well: not mostly empty, not cluttered, the drawing large enough on a phone.

Then name at most four fixes, the most important first, each one concrete and checkable ("put the label 'Left ventricle' inside the left lower chamber", "draw the two valves as small flaps between atrium and ventricle that open in paragraph 3"). If it is already good, give fewer.

Write your judgement as these lines, and nothing else, in the "text" value (lines separated by a newline):
SCORES mechanism=<0, 1 or 2> labels=<0, 1 or 2> follows=<0, 1 or 2> readable=<0, 1 or 2> plate=<0, 1 or 2> total=<0 to 10>
FIX: <one concrete fix>
(one FIX line for each fix, at most four)`;

const MAX_FIXES = 4;
const MAX_FIX_CHARS = 300;

const scoreOf = (text: string, key: JudgeScore): number | undefined => {
  const found = new RegExp(`\\b${key}\\b["']?\\s*[=:]\\s*([0-9])`, 'iu').exec(text);
  if (found === null) return undefined;
  const value = Number(found[1]);
  return value >= 0 && value <= 2 ? value : undefined;
};

/**
 * Reads the judge's text: five scores of 0 to 2 (`mechanism=2` or `"mechanism": 2`) and its fixes (`FIX:` lines, or a JSON `fixes` list). The
 * total is the sum of the five scores whatever total the judge wrote, so a miscounted total can neither pass nor fail a picture. `undefined`
 * when a score is missing or outside 0 to 2: nothing is guessed.
 */
export function parseVerdict(text: string): Verdict | undefined {
  const values = JUDGE_SCORES.map((key) => scoreOf(text, key));
  if (values.some((value) => value === undefined)) return undefined;
  const scores = Object.fromEntries(JUDGE_SCORES.map((key, index) => [key, values[index] as number])) as Record<
    JudgeScore,
    number
  >;
  const lines = [...text.matchAll(/^\s*(?:[-*]\s*)?FIX\s*[:.)-]\s*(.+)$/gimu)].map((match) => match[1] ?? '');
  const fromJson: string[] = [];
  if (lines.length === 0) {
    const list = /"fixes"\s*:\s*\[([^\]]*)\]/iu.exec(text)?.[1] ?? '';
    for (const quoted of list.matchAll(/"((?:[^"\\]|\\.)*)"/gu))
      fromJson.push((quoted[1] ?? '').replaceAll('\\"', '"'));
  }
  const fixes = [...lines, ...fromJson]
    .map((fix) => fix.trim().slice(0, MAX_FIX_CHARS))
    .filter((fix) => fix !== '')
    .slice(0, MAX_FIXES);
  return { scores, total: JUDGE_SCORES.reduce((sum, key) => sum + scores[key], 0), fixes };
}

/** The most pictures one judgement looks at (the harness allows eight). */
export const MAX_JUDGED_STATES = 8;

/**
 * Which of `count` states go to the judge when there are more than {@link MAX_JUDGED_STATES}: spread evenly, the first and the last always
 * among them. Fewer states are all taken. Indexes into the list given.
 */
export function judgedIndexes(count: number): readonly number[] {
  if (count <= MAX_JUDGED_STATES) return Array.from({ length: count }, (_, index) => index);
  return Array.from({ length: MAX_JUDGED_STATES }, (_, i) => Math.round((i * (count - 1)) / (MAX_JUDGED_STATES - 1)));
}

const MAX_PARAGRAPH_CHARS = 400;
const MAX_QUESTION_CHARS = 3_800;

/** The question under the pictures: each picture's paragraph, in the pictures' order. The harness bounds a question at 4,000 characters. */
export function judgeQuestion(paragraphs: readonly { readonly label: string; readonly text: string }[]): string {
  const lines = paragraphs.map(
    (paragraph, index) =>
      `Picture ${String(index + 1)} (${paragraph.label}): ${paragraph.text.length > MAX_PARAGRAPH_CHARS ? `${paragraph.text.slice(0, MAX_PARAGRAPH_CHARS - 1)}…` : paragraph.text}`,
  );
  const text = `Judge the picture. These are the paragraphs, each shown beside the picture as it looks when that paragraph is on screen:\n${lines.join('\n')}\nAnswer with the lines described, nothing else.`;
  return text.length <= MAX_QUESTION_CHARS ? text : `${text.slice(0, MAX_QUESTION_CHARS - 1)}…`;
}
