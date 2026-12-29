import type { Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, NoVerdict, type Ask } from './ask.js';
import { askedAgain } from './step.js';
import { askWhetherRight, readVerdicts, worseOf, type Seen, type Verdicts } from './picture-check.js';
import type { Reader } from './picture-readers.js';
import type { StageWriterInput } from './stage-writer.js';

/** The pictures of these pages, to be held against their words. */
export interface Comparison {
  readonly input: StageWriterInput;
  readonly staging: Staging;
  readonly asked: readonly string[];
  /** What a stranger saw in the pictures that a model built itself. */
  readonly seen: Seen;
}

const nameFor = (step: string, reader: Reader): string => (reader === 'fair' ? step : `${step}-${reader}`);

/** Each reader looks alone, and the harder verdict on a picture counts: it is good when all of them let it through. */
export async function comparePictures(
  ask: Ask,
  step: string,
  { input, staging, asked, seen }: Comparison,
  readers: readonly Reader[],
): Promise<Verdicts> {
  if (asked.length === 0) return {};
  const verdicts = await Promise.all(
    readers.map(async (reader) => {
      const request = askWhetherRight(input, staging, asked, seen, reader);
      const { result } = await askOnce(ask, {
        name: nameFor(step, reader),
        request,
        read: (reply) => readVerdicts(reply, asked),
        mend: (reply, faults) => askedAgain(request, reply, faults, 'Answer again with the whole JSON object.'),
      });
      if (!result.ok) throw new NoVerdict(`the ${reader} reader gave no verdict on the pictures (${step})`);
      return result.value;
    }),
  );
  return verdicts.reduce(worseOf);
}
