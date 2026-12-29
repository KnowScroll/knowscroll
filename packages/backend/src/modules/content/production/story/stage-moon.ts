/** The moon that a night sky has when the story shows none as a thing: a thin one, a full one, or none at all. */
type Moon = 'crescent' | 'full' | 'none';

/** "A full moon", "a full, bright moon", "the moon was full"; not "it was not a full moon". */
const FULL =
  /(?<!\b(?:not|never|no)(?: \p{L}+){0,2} )\bfull(?:,? (?!(?:and|of|the|by|as|when|with|under|before|after|a)\b)\p{L}+){0,2} moons?\b|\bmoon (?:was|is|stood|rose|hung) (?:almost |nearly )?full\b(?! of\b)/iu;
const THIN = /\b(?:crescent|thin|young|sickle) moons?\b|\bmoon(?:'s|’s)? (?:thin )?crescent\b/iu;
const OTHER =
  /\b(?:new|half|quarter|waning|waxing)(?:,? (?:and|or) (?:at )?\p{L}+)?[ -]moons?\b|\bfull or new\b|\bmoon (?:was|is) (?:new|dark|half|waning|waxing)\b|\b(?:not|no) (?:\p{L}+ ){0,2}full moon\b|\bmoonless\b|\bno moon\b|\bwithout a moon\b/iu;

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
