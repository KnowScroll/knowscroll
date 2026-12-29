/** The moon that a night sky has when the story shows none as a thing: a thin one, a full one, or none at all. */
type Moon = 'crescent' | 'full' | 'none';

const FULL = /\bfull moons?\b/iu;
const THIN = /\b(?:crescent|thin|young|sickle) moons?\b|\bmoon(?:'s|’s)? (?:thin )?crescent\b/iu;
const OTHER = /\b(?:new|half|quarter|waning|waxing) moons?\b|\bmoonless\b|\bno moon\b|\bwithout a moon\b/iu;

/**
 * Which moon the words allow. Where they tell of a full one, a thin one in the sky is false, and a night of which they do not say it, in a story
 * that turns on the moon, has none: a reader would take it for what the story tells. What the writer chose stays where nothing speaks against it.
 */
export function moonOf(given: unknown, pages: string, story: string): unknown {
  const said: Moon | undefined = moonIn(pages);
  if (said !== undefined) return said;
  const chosen = given === undefined || given === 'crescent';
  return chosen && moonIn(story) !== undefined ? 'none' : given;
}

function moonIn(words: string): Moon | undefined {
  const full = FULL.test(words);
  const other = OTHER.test(words);
  const thin = THIN.test(words);
  if (!full && !other && !thin) return undefined;
  if (full && !other && !thin) return 'full';
  return thin && !full && !other ? 'crescent' : 'none';
}
