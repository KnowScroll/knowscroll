import type { InsideStar } from '../universe/voyage/galaxy/inside-field';
import type { GalaxyFixture } from './galaxy-gallery-fixtures';

/**
 * The questions the owner approved for the gallery's stars (#983), as the catalogue will hold them (`question` on a
 * node's revision, #976). A star with none shows none inside the black hole. Labelled sample data, never a person's.
 */
const APPROVED: Readonly<Record<string, string>> = {
  Attention: 'How does a model decide what to look at?',
  Transformers: 'Why did one design take over almost every language model?',
  Training: 'How does a model learn from its mistakes?',
  Efficiency: 'How do you make a huge model cheap enough to use?',
};

/** The fixture's stars, in the order they formed, each with its approved question (or none). */
export const insideStarsOf = (fixture: GalaxyFixture): InsideStar[] =>
  fixture.stars.map((star) => ({ id: star.id, name: star.name, question: APPROVED[star.name] ?? null }));
