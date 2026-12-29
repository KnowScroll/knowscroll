import { paragraphIds } from './pages.js';
import { wordsOfParagraph, type WrittenStory } from './story-writer.js';

type Paragraph = WrittenStory['paragraphs'][number];
/** The paragraphs of a story in the words of one round, each by the id its page had before that round. */
type Telling = ReadonlyMap<string, Paragraph>;
const tellingOf = (ids: readonly string[], { paragraphs }: WrittenStory): Telling =>
  new Map(
    paragraphs.flatMap((paragraph, at) => {
      const id = ids[at];
      return id === undefined ? [] : [[id, paragraph] as const];
    }),
  );

/** Figures, words of some length, and names of any length: a capital that does not begin a sentence. */
const TELLS = /\d[\d,.]*\d|\d|[\p{L}\p{N}]{4,}|(?<=[\p{L}\p{N},;] )\p{Lu}\p{L}+/gu;
/** Words of some length that tell nothing by themselves: nobody misses them. */
const TELL_NOTHING = new Set(
  (
    'about after again almost already also always among another around away back because become been before began begin behind being below ' +
    'beside between both came come comes could does done down during each early either else enough even ever every first from gave give goes gone ' +
    'have having here however inside into itself just kept knew know known last late later least left less like little long look looked made make ' +
    'many might more most much must near nearly never next nobody nothing once only onto other others outside over part quite rather really right ' +
    'same seem seemed several shall should since some someone something soon stand stands still stood such take taken than that their them then ' +
    'there these they thing things this those though through together told took toward turn turned under until upon used very want wanted well went ' +
    'were what when where whether which while whole will with within without would your'
  ).split(' '),
);
const whatIsTold = (paragraphs: Iterable<Paragraph>): ReadonlySet<string> =>
  new Set(
    [...paragraphs]
      .flatMap((paragraph) => wordsOfParagraph(paragraph).match(TELLS) ?? [])
      .map((word) => word.toLowerCase())
      .filter((word) => !TELL_NOTHING.has(word)),
  );

/** It begins by pointing at somebody or something that the page before it named. */
const LEANS_ON_THE_LAST = /^\W*(?:he|she|it|they|his|her|its|their|this|that|these|those|there|then|so)\b/iu;

/** A story of which some pages have the words of this round and some the ones they had before. */
export interface Mixed {
  readonly paragraphs: WrittenStory['paragraphs'];
  /** Its pages by the ids they had before. */
  readonly left: readonly string[];
  /** The ones that got their old words back. */
  readonly back: ReadonlySet<string>;
}

/**
 * The story of now, in which the pages of `wrong` get back the words they had. A round moves things from page to page, so old words beside new
 * ones can leave a name or a figure told nowhere. Whatever both stories tell, the mix has to tell too: the page that told it before gets its old
 * words back as well, also when it went. So does a page that went from before old words that lean on it. In the end that can be the whole story as it was.
 */
export function withPagesBack(
  old: WrittenStory,
  { story, left }: { readonly story: WrittenStory; readonly left: readonly string[] },
  wrong: Iterable<string>,
): Mixed {
  const [before, now] = [tellingOf(paragraphIds(old), old), tellingOf(left, story)];
  const inNow = whatIsTold(now.values());
  const inBoth = [...whatIsTold(before.values())].filter((word) => inNow.has(word));
  const back = new Set(wrong);
  const ids = [...before.keys()];
  /** The page that old words lean on, when it went. */
  const leanedOn = (): string | undefined =>
    ids.find((id, at) => {
      const next = before.get(ids[at + 1] ?? '');
      const leans = next !== undefined && LEANS_ON_THE_LAST.test(wordsOfParagraph(next));
      return leans && back.has(ids[at + 1] ?? '') && !now.has(id) && !back.has(id);
    });
  for (;;) {
    const mix: Telling = new Map(
      [...before].flatMap(([id, paragraph]) => {
        const told = back.has(id) ? paragraph : now.get(id);
        return told === undefined ? [] : [[id, told] as const];
      }),
    );
    const told = whatIsTold(mix.values());
    const lost = inBoth.find((word) => !told.has(word));
    const holder =
      leanedOn() ?? [...before].find(([, paragraph]) => lost !== undefined && whatIsTold([paragraph]).has(lost))?.[0];
    if (holder === undefined) return { paragraphs: [...mix.values()], left: [...mix.keys()], back };
    back.add(holder);
  }
}
