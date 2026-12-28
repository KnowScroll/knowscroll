import type { Staging } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import { badness, type Verdicts } from './picture-check.js';
import { readJsonReply } from './step.js';

/** One try at the pictures: the answer as it was written, what it became, and what the eye made of it. */
export interface Try {
  readonly answer: string;
  readonly staging: Staging;
  readonly verdicts: Verdicts;
}

const Answer = z.looseObject({
  stages: z.array(z.unknown()),
  make: z.record(z.string(), z.object({ words: z.string() }).loose()).optional(),
});
const read = (answer: string) => {
  const json = readJsonReply(answer);
  return Answer.safeParse(json.ok ? json.value : null).data;
};

const paragraphsOf = (stage: Staging['stages'][number]): readonly string[] => stage.beats.map(({ p }) => p);
const cutAlike = (one: Staging, other: Staging): boolean =>
  one.thread === other.thread &&
  one.stages.length === other.stages.length &&
  one.stages.every((stage, index) => {
    const beside = other.stages[index];
    return beside !== undefined && paragraphsOf(stage).join() === paragraphsOf(beside).join();
  });

const badnessOf = (stage: Staging['stages'][number], verdicts: Verdicts): number =>
  badness(
    Object.fromEntries(paragraphsOf(stage).flatMap((p) => (verdicts[p] === undefined ? [] : [[p, verdicts[p]]]))),
  );

export interface Mixed {
  readonly answer: string;
  /** The paragraphs whose pictures are the ones of the repair. */
  readonly mended: ReadonlySet<string>;
}

/**
 * A repair that puts one picture right often spoils another. So every stage is taken from the try whose pictures the eye liked better.
 * Null when the two tries cut the story into different stages, or mean different things by one name: then only one of them can be kept whole.
 */
export function betterOfTwo(before: Try, after: Try): Mixed | null {
  if (!cutAlike(before.staging, after.staging)) return null;
  const [old, mended] = [read(before.answer), read(after.answer)];
  if (old === undefined || mended === undefined) return null;
  const sameWords = Object.entries(old.make ?? {}).every(
    ([name, { words }]) => mended.make?.[name] === undefined || mended.make[name].words === words,
  );
  if (!sameWords) return null;
  const better = after.staging.stages.map(
    (stage) => badnessOf(stage, after.verdicts) < badnessOf(stage, before.verdicts),
  );
  return {
    answer: JSON.stringify({
      ...old,
      stages: old.stages.map((stage, index) => (better[index] === true ? mended.stages[index] : stage)),
      make: { ...old.make, ...mended.make },
    }),
    mended: new Set(
      after.staging.stages.flatMap((stage, index) => (better[index] === true ? paragraphsOf(stage) : [])),
    ),
  };
}
