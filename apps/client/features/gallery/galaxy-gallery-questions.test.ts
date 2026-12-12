import { sampleGalaxy } from './galaxy-gallery-fixtures';
import { insideStarsOf } from './galaxy-gallery-questions';

describe("the questions the owner approved for the gallery's stars", () => {
  it("is the galaxy's, and one for each of its stars, in the order the stars formed, word for word", () => {
    const fixture = sampleGalaxy();
    expect(fixture.question).toBe('Can a machine come to understand?');
    expect(insideStarsOf(fixture).map(({ name, question }) => [name, question])).toEqual([
      ['Training', 'How does a model learn from its mistakes?'],
      ['Efficiency', 'How do you make a huge model cheap enough to use?'],
      ['Attention', 'How does a model decide what to look at?'],
      ['Transformers', 'Why did one design take over almost every language model?'],
    ]);
  });

  it('gives a star with no approved question none', () => {
    const fixture = sampleGalaxy();
    const stranger = { ...fixture, stars: [{ ...fixture.stars[0]!, name: 'Cooking' }] };
    expect(insideStarsOf(stranger)[0]!.question).toBeNull();
  });
});
