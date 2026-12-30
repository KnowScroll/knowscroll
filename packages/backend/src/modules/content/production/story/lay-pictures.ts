import { z } from 'zod';
import { readJsonReply } from './step.js';

const Fields = z.record(z.string(), z.unknown());
/** What can be read of an answer before it is judged, and of a repair, which sends only what it changes. */
const Loose = z.looseObject({
  stages: z.union([z.array(z.unknown()), Fields]).optional(),
  /** Some answer null when nothing has to be made any more. */
  make: Fields.nullish(),
});

/** One thing sent alone is that thing put right. What the beats still show, and were not sent again, is still there. */
function thingsOfBoth(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>): object {
  const [had, sent] = [Fields.safeParse(before.things), Fields.safeParse(after.things)];
  if (!had.success || !sent.success || after.beats !== undefined) return {};
  const beats = JSON.stringify(before.beats);
  const shown = Object.entries(had.data).filter(([id]) => beats.includes(`"${id}"`));
  return { things: { ...Object.fromEntries(shown), ...sent.data } };
}

/** A repair names what it changes: a whole stage or thing, or single fields of one. */
function laidOver(old: unknown, mend: unknown): unknown {
  if (mend === undefined) return old;
  const [before, after] = [Fields.safeParse(old), Fields.safeParse(mend)];
  // A stage that says of what kind it is comes whole: what it leaves out is gone.
  if (!before.success || !after.success || after.data.kind !== undefined) return mend;
  return { ...before.data, ...after.data, ...thingsOfBoth(before.data, after.data) };
}

const Named = z.looseObject({ beats: z.array(z.looseObject({ p: z.string() })) });
const paragraphsIn = (stage: unknown): string => (Named.safeParse(stage).data?.beats ?? []).map(({ p }) => p).join();

/**
 * The mended stages by the place of the stage each one mends. A model miscounts its stages, but not its paragraphs: a stage that has all the
 * paragraphs of another one is meant for that one.
 */
function byPlace(old: readonly unknown[], mended: Readonly<Record<string, unknown>>): ReadonlyMap<number, unknown> {
  const places = old.map(paragraphsIn);
  return new Map(
    Object.entries(mended).map(([index, stage]) => {
      const told = paragraphsIn(stage);
      const meant = told === '' ? -1 : places.indexOf(told);
      return [meant < 0 ? Number(index) : meant, stage] as const;
    }),
  );
}

/** Lays a repair over the answer it repairs. What cannot be read is given back as it came, for the reading to refuse. */
export function layPictures(before: string, reply: string): string {
  const [old, json] = [readJsonReply(before), readJsonReply(reply)];
  const [base, mend] = [Loose.safeParse(old.ok ? old.value : null), Loose.safeParse(json.ok ? json.value : null)];
  if (!base.success || !mend.success) return reply;
  const { stages, make, thread, ...rest } = mend.data;
  const oldStages = Array.isArray(base.data.stages) ? base.data.stages : [];
  const things = Object.keys({ ...base.data.make, ...make });
  const mended = byPlace(oldStages, Array.isArray(stages) || stages === undefined ? {} : stages);
  return JSON.stringify({
    ...base.data,
    ...rest,
    // Some answer "thread": true, and mean that it stays.
    ...(typeof thread === 'string' ? { thread } : {}),
    stages: Array.isArray(stages) ? stages : oldStages.map((stage, index) => laidOver(stage, mended.get(index))),
    make: Object.fromEntries(things.map((name) => [name, laidOver(base.data.make?.[name], make?.[name])])),
  });
}
