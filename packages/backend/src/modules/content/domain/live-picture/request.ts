import { JUDGE_SCORES, LIVE_PICTURE_GATE, type JudgeScore } from './judge.js';

/**
 * What the live code writer is asked and how its examples are chosen (#895, D-480). Pure. Ported from the round-6 prototype
 * (`tmp/step7/looks6/codegen/spec4.mjs` `userFor` and `repairFor`, `gen3.mjs` `nearest`), moved to the harness's shape: the request is a
 * list of context items (essay, examples, and on a repair the previous answer and the checker's faults), the role's instructions are
 * `writer-instructions.ts`.
 */

/** A piece of context as the harness takes it: `ref` and `kind` are its names, `text` is data. */
export interface WriterContextItem {
  readonly ref: string;
  readonly kind: 'essay' | 'example' | 'previous_answer' | 'checker_faults' | 'judged_answer' | 'judge_fixes';
  readonly text: string;
}

/** One state the picture goes through. `paragraph` is the beat's text, absent for a state only a control reaches. */
export interface WriteStep {
  readonly paragraph?: string | undefined;
  readonly state: Readonly<Record<string, unknown>>;
  /** The linked phrases of the beat: a reader taps the phrase and the part pulses. */
  readonly links: readonly { readonly phrase: string; readonly part: string }[];
}

/**
 * What the writer is asked to draw: the essay's title, the picture as the document stores it (kind, title, caption, items with ids,
 * labels and notes) and the states it goes through, in the order a reader sees them.
 */
export interface WriteSample {
  readonly scroll: string;
  readonly picture: Readonly<Record<string, unknown>>;
  readonly steps: readonly WriteStep[];
}

/** One program that passed the checker and a strict reviewer, kept as an example for the writer. Never product content. */
export interface LibraryExample {
  readonly key: string;
  /** The essay's title, so a picture is never shown its own program. */
  readonly essay: string;
  readonly kind: string;
  /** The labels of the picture's items, for the likeness. */
  readonly labels: readonly string[];
  /** The paragraphs the picture followed, for the likeness. */
  readonly paragraphs: readonly string[];
  readonly code: string;
  /** The strict judge's total when the program was made (0 to 10). */
  readonly judgeTotal: number;
}

/** The harness bounds one item at 32,768 characters; a request that would pass it is cut here, whole paragraphs at a time. */
const MAX_ITEM_CHARS = 30_000;

const stateText = (state: Readonly<Record<string, unknown>>): string => JSON.stringify(state);

/** The essay item: the paragraphs with their states and linked phrases, then the picture's data, then the ask. */
export function essayText(sample: WriteSample): string {
  const paragraphs = sample.steps.map((step, index) => {
    const number = String(index + 1);
    const head =
      step.paragraph === undefined
        ? `Step ${number} (no paragraph: the reader reaches this state with a control; state ${stateText(step.state)})`
        : `Paragraph ${number} (state ${stateText(step.state)}):\n${step.paragraph}`;
    const links =
      step.links.length === 0
        ? ''
        : `\nPhrases the reader can tap: ${step.links.map((link) => `"${link.phrase}" points at part ${link.part}`).join('; ')}`;
    return `${head}${links}`;
  });
  const kind = typeof sample.picture['kind'] === 'string' ? sample.picture['kind'] : 'picture';
  const tail = `The picture's data as the writer planned it (kind "${kind}"; draw the mechanism, this kind is only the writer's fallback):\n${JSON.stringify(sample.picture, null, 1)}\n\nWrite the plan (figure, mustShow, pieces with positions, paragraphs, interaction), then the program.`;
  const head = `Essay: "${sample.scroll}"\n\nThe picture goes through ${String(sample.steps.length)} states, in this order; onState receives them as state.beat 0 to ${String(Math.max(0, sample.steps.length - 1))}.`;
  const text = `${head}\n\n${paragraphs.join('\n\n')}\n\n${tail}`;
  return text.length <= MAX_ITEM_CHARS ? text : `${text.slice(0, MAX_ITEM_CHARS - tail.length - 6)}\n...\n\n${tail}`;
}

/** The labels a picture's items carry, whichever shape the picture has (steps, items, rows, points, cells). */
export function labelsOfPicture(picture: Readonly<Record<string, unknown>>): readonly string[] {
  for (const field of ['steps', 'items', 'rows', 'points', 'cells'] as const) {
    const list = picture[field];
    if (!Array.isArray(list)) continue;
    const labels = list.flatMap((entry: unknown) => {
      if (typeof entry !== 'object' || entry === null) return [];
      const named = entry as { readonly label?: unknown; readonly text?: unknown };
      const label = typeof named.label === 'string' ? named.label : named.text;
      return typeof label === 'string' ? [label] : [];
    });
    if (labels.length > 0) return labels;
  }
  return [];
}

const wordsOf = (text: string): ReadonlySet<string> => new Set(text.toLowerCase().match(/[a-z]{4,}/gu) ?? []);

/** The words of a picture's request, the likeness is measured on. */
export function wordsOfSample(sample: WriteSample): ReadonlySet<string> {
  return wordsOf(
    [
      sample.scroll,
      ...labelsOfPicture(sample.picture),
      ...sample.steps.flatMap((step) => (step.paragraph === undefined ? [] : [step.paragraph])),
    ].join(' '),
  );
}

/**
 * The `count` library programs most like this picture, nearest first (the prototype's likeness: the words they share over the words either
 * has, plus 0.15 when the kind is the same). Never the program of this picture's own essay. A library with fewer gives fewer.
 */
export function nearestExamples(
  sample: WriteSample,
  library: readonly LibraryExample[],
  count = 2,
): readonly LibraryExample[] {
  const mine = wordsOfSample(sample);
  const kind = sample.picture['kind'];
  return library
    .filter((example) => example.essay !== sample.scroll)
    .map((example) => {
      const theirs = wordsOf([example.essay, ...example.labels, ...example.paragraphs].join(' '));
      let both = 0;
      for (const word of mine) if (theirs.has(word)) both += 1;
      const union = mine.size + theirs.size - both;
      return { example, score: (example.kind === kind ? 0.15 : 0) + (union === 0 ? 0 : both / union) };
    })
    .sort((a, b) => b.score - a.score || a.example.key.localeCompare(b.example.key))
    .slice(0, count)
    .map((entry) => entry.example);
}

/** One example as the writer sees it: what its paragraphs were about, then its program. */
export function exampleText(example: LibraryExample): string {
  return `"${example.essay}" (${String(example.paragraphs.length)} paragraphs; the paragraphs talk about: ${example.labels.slice(0, 6).join('; ')})\n${example.code}`;
}

/** The text the checker's faults go back to the writer in (the prototype's `repairFor`), for the context item `checker_faults`. */
export function repairText(lines: string): string {
  return `The checker ran your program at 390 px wide, in light and dark, at every paragraph and at quarter steps between them. It found these faults:
${lines === '' ? '- none' : lines}

Fix every fault and keep the drawing and the interaction. How:
- text on a line or shape: make sure EVERY shape and line is registered with kit.blockPart (or kit.block for things you drew with kit.el) BEFORE any kit.place, then place the label on a free side; give a label that sits inside its own shape { own: '<part id>' } and draw that shape with kit.part('<part id>').
- text over text: place every label with kit.place at build time (all states at once), never at the same spot for two states.
- outside: give the label a maxW so it wraps, or place it on another side, or raise the height in kit.finish.
- small: the size is in the picture's units (the plate is 360 wide): a text needs size 13 or more, and the kit's labels are 15. Do not shrink text to make it fit: give it a maxW (it wraps to the lines you allow), use fewer or shorter words, or raise the height in kit.finish (up to 360).
- static: onState must change the drawing from paragraph to paragraph.
- timeout: the program must build in under 2 seconds and take each state in under a quarter of a second: no loop that waits, no work in onState but setting attributes.
Answer with the full JSON object again (same keys), nothing else.`;
}

/** What each of the judge's five scores asks, in the words the writer is told (the judge's rubric, shortened). */
const CRITERION_MEANING: Readonly<Record<JudgeScore, string>> = {
  mechanism: 'it draws the thing the paragraphs describe, recognisably, not blobs or a list of words',
  labels: 'every label sits on or right beside the thing it names, none cut off',
  follows: 'each paragraph visibly changes the piece it talks about, and the one highlight colour marks that piece',
  readable: 'every word easy to read, nothing overlapping or cramped',
  plate: 'the space well used: not mostly empty, not cluttered, the drawing large on a phone',
};

/**
 * The text the strict judge's fixes go back to the writer in, for the context item `judge_fixes`: one request, one round (#895, Q44 A). The
 * judge saw screenshots of the program named in `judged_answer`; the writer is asked for that program back with these fixes made and nothing
 * else redesigned. Sibling of {@link repairText}, which does the same for the checker's faults.
 */
export function judgeFixText(
  scores: Readonly<Record<JudgeScore, number>>,
  total: number,
  fixes: readonly string[],
): string {
  const scored = JUDGE_SCORES.map((key) => `- ${key} ${String(scores[key])} of 2 (${CRITERION_MEANING[key]})`).join(
    '\n',
  );
  const list = fixes.map((fix, index) => `${String(index + 1)}. ${fix}`).join('\n');
  return `A strict judge looked at screenshots of the picture your program drew, one for each paragraph, and gave it ${String(total)} of 10. A picture is kept only at ${String(LIVE_PICTURE_GATE)} or more. Its scores:
${scored}

It named these fixes, the most important first:
${list === '' ? '- none' : list}

Make these fixes in the program given as judged_answer and change nothing else:
- Keep the data, the states, the order of the paragraphs and the labels the essay gives, the pieces that already work, the one highlight colour and the interaction. Do not redesign the picture or start again.
- "Picture N" in a fix is the Nth screenshot the judge saw (the paragraphs in order); a paragraph number is the paragraph of the essay. Trust a paragraph number over a picture number.
- Every fix is a change to what the program draws or where it places it. The checker will run the result as before (no text on a line or shape, no text over text, nothing outside the plate, text size 13 or more, onState changes the drawing, built in under 2 seconds), so a fix that would break one of those is made another way.
Answer with the full JSON object again (same keys), the whole program, nothing else.`;
}
