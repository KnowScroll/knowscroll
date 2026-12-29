import type { Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, type Ask } from './ask.js';
import {
  askWhatIsSeen,
  askWhetherRight,
  builtByModel,
  readSeen,
  readVerdicts,
  type LookRequest,
  type Seen,
  type Still,
  type Verdicts,
} from './picture-check.js';
import type { Recorded, RecordingOrder } from './sketch/record-program.js';
import type { StageWriterInput } from './stage-writer.js';

/** What the making needs to look at its own pictures: somebody who draws them, and a model that can see. */
export interface Eyes {
  /** One still for each beat that is not a quotation, named by its paragraph. */
  readonly draw: (staging: Staging) => Promise<readonly Still[]>;
  readonly look: (step: string, request: LookRequest) => Promise<string>;
  /** Runs a drawing program where it can reach nothing, and says what it told its canvas. */
  readonly record: (order: RecordingOrder) => Promise<Recorded>;
}

/** A model that sees twenty pictures at once mixes them up. */
const STILLS_AT_ONCE = 7;

/** One look at a staging: the stills, what was seen in them, and what that is worth. */
export interface Looked {
  readonly stills: ReadonlyMap<string, string>;
  readonly seen: Seen;
  readonly verdicts: Verdicts;
}

/** An answer that leaves a picture out is asked for once more. A picture that nobody has seen is not a checked picture. */
async function seeOnce(eyes: Eyes, step: string, stills: readonly Still[]): Promise<Seen> {
  for (const name of [step, `${step}-again`]) {
    const seen = readSeen(await eyes.look(name, askWhatIsSeen(stills)), stills);
    if (seen !== null) return seen;
  }
  throw new Error(`the model that looks did not say what is in the pictures of ${step}`);
}

/** Looks at every picture that is new, and keeps what was said about the others. */
export async function lookAt(
  ask: Ask,
  eyes: Eyes,
  input: StageWriterInput,
  staging: Staging,
  name: string,
  before: Looked | null,
): Promise<Looked> {
  const all = await eyes.draw(staging);
  const fresh = all.filter(({ paragraph, jpeg }) => before?.stills.get(paragraph) !== jpeg);
  const stills = new Map(all.map(({ paragraph, jpeg }) => [paragraph, jpeg]));
  if (fresh.length === 0) return { stills, seen: before?.seen ?? {}, verdicts: before?.verdicts ?? {} };
  const built = builtByModel(staging);
  const toSee = fresh.filter(({ paragraph }) => built.has(paragraph));
  const batches = Array.from({ length: Math.ceil(toSee.length / STILLS_AT_ONCE) }, (_, index) =>
    toSee.slice(index * STILLS_AT_ONCE, (index + 1) * STILLS_AT_ONCE),
  );
  const parts = await Promise.all(batches.map((batch, index) => seeOnce(eyes, `seen-${name}-${String(index)}`, batch)));
  const seen: Seen = parts.reduce((all, each) => ({ ...all, ...each }), {});
  const asked = fresh.map(({ paragraph }) => paragraph);
  const { result } = await askOnce(ask, {
    name: `right-${name}`,
    request: askWhetherRight(input, staging, asked, seen),
    read: (reply) => readVerdicts(reply, asked),
    mend: () => askWhetherRight(input, staging, asked, seen),
  });
  if (!result.ok) throw new Error('the model that compares pictures with the text gave no verdict');
  const gone = new Set(asked);
  const kept = Object.fromEntries(Object.entries(before?.seen ?? {}).filter(([id]) => !gone.has(id)));
  return { stills, seen: { ...kept, ...seen }, verdicts: { ...before?.verdicts, ...result.value } };
}

/** What several looks found, the later ones over the earlier. */
export const lookedAtAll = (looks: readonly Looked[]): Looked =>
  looks.reduce<Looked>((all, look) => lookedAtBoth(all, look, new Set(look.stills.keys())), {
    stills: new Map(),
    seen: {},
    verdicts: {},
  });

/** What is known about a staging that is put together from two: of the `taken` paragraphs the later look, of the others the earlier. */
export function lookedAtBoth(earlier: Looked, later: Looked, taken: ReadonlySet<string>): Looked {
  const mixed = <Value>(one: Readonly<Record<string, Value>>, other: Readonly<Record<string, Value>>) =>
    Object.fromEntries([
      ...Object.entries(one).filter(([id]) => !taken.has(id)),
      ...Object.entries(other).filter(([id]) => taken.has(id)),
    ]);
  return {
    stills: new Map(Object.entries(mixed(Object.fromEntries(earlier.stills), Object.fromEntries(later.stills)))),
    seen: mixed(earlier.seen, later.seen),
    verdicts: mixed(earlier.verdicts, later.verdicts),
  };
}
