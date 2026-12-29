import { describe, expect, it } from 'vitest';
import { researchUrl } from '../../../../infrastructure/research/public-pages.js';
import { canonicalSha256 } from '@knowscroll/scroll-model';
import { isCatalogueQuestion } from '../catalogue/question.js';
import { seedSnapshot } from '../catalogue/seed.js';
import { LIBRARY_SYSTEMS, RECIPES, RECIPE_KEYS, RECIPE_SETS } from './index.js';

/** The catalogue the plan seeds, which is what the plan's own checks read: concepts, meanings, silhouettes and hazes. */
const plan = seedSnapshot(LIBRARY_SYSTEMS, canonicalSha256);
const CONCEPTS = plan.all();
const conceptMeaning = plan.meaning;
const sceneFamilyOf = plan.sceneFamilyOf;
const hazeFamilyOf = plan.hazeOf;

const recipes = RECIPE_KEYS.map((key) => ({ key, ...RECIPES[key] }));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

describe('library plan (code-owned data; fetching is checked by scripts/check-library-sources.mjs)', () => {
  it('holds 50 to 90 recipes', () => {
    expect(recipes.length).toBeGreaterThanOrEqual(50);
    // Ceiling 60 -> 70: the 12 recipes of the three Machine learning topics of #895 make 67 (D-481).
    // Ceiling 70 -> 90: the 15 recipes of #1065 (D-518) make 82.
    expect(recipes.length).toBeLessThanOrEqual(90);
  });

  it('keeps every recipe key, asset and explanation identity unique', () => {
    const declaredKeys = RECIPE_SETS.reduce((sum, set) => sum + Object.keys(set).length, 0);
    expect(recipes).toHaveLength(declaredKeys);
    expect(new Set(recipes.map((recipe) => recipe.assetId)).size).toBe(recipes.length);
    expect(new Set(recipes.map((recipe) => recipe.explanationUnitId)).size).toBe(recipes.length);
    for (const recipe of recipes) {
      expect(recipe.key, recipe.key).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/u);
      expect(recipe.key.length, recipe.key).toBeLessThanOrEqual(64);
      expect(recipe.assetId, recipe.key).toMatch(uuid);
    }
  });

  it('places every recipe on a real system, planet and facet of the catalogue', () => {
    for (const recipe of recipes) {
      const topic = CONCEPTS.find((concept) => concept.id === recipe.topicId);
      expect(topic?.parent, recipe.key).toBe(recipe.systemId);
      expect(conceptMeaning(recipe.topicId, recipe.facetId), recipe.key).toBeDefined();
      if (recipe.supportingFacetId !== undefined) {
        expect(recipe.supportingFacetId, recipe.key).not.toBe(recipe.facetId);
        expect(conceptMeaning(recipe.topicId, recipe.supportingFacetId), recipe.key).toBeDefined();
      }
    }
  });

  it('gives every planet at least three recipes covering at least two facets', () => {
    const byTopic = groupBy(recipes, (recipe) => recipe.topicId);
    for (const system of LIBRARY_SYSTEMS)
      for (const topic of system.topics) {
        const own = byTopic.get(topic.id) ?? [];
        expect(own.length, topic.id).toBeGreaterThanOrEqual(3);
        expect(new Set(own.map((recipe) => recipe.facetId)).size, topic.id).toBeGreaterThanOrEqual(2);
      }
    expect(byTopic.size).toBe(LIBRARY_SYSTEMS.flatMap((system) => system.topics).length);
    // 17 -> 20: Recommender systems, Reinforcement learning and Model evaluation (#895, D-481).
    // 20 -> 24: History's True stories and the three topics of How things work (#1065, D-518).
    expect(byTopic.size).toBe(24);
    expect(LIBRARY_SYSTEMS).toHaveLength(7);
  });

  it('gives every facet a recipe that teaches it, so a request for any catalogue meaning can be produced', () => {
    for (const system of LIBRARY_SYSTEMS)
      for (const topic of system.topics)
        for (const facet of topic.facets)
          expect(
            recipes.some((recipe) => recipe.topicId === topic.id && recipe.facetId === facet.id),
            facet.id,
          ).toBe(true);
  });

  it('gives every system and planet a Scene family, with Earth as it always was', () => {
    const families = ['terraced.v1', 'ridged.v1', 'archipelago.v1'];
    for (const system of LIBRARY_SYSTEMS) {
      expect(families, system.id).toContain(sceneFamilyOf(system.id));
      for (const topic of system.topics) expect(families, topic.id).toContain(sceneFamilyOf(topic.id));
    }
    expect(['earth', 'earth.seasons', 'earth.tides', 'earth.greenhouse-effect'].map(sceneFamilyOf)).toEqual([
      'terraced.v1',
      'terraced.v1',
      'archipelago.v1',
      'ridged.v1',
    ]);
    expect(sceneFamilyOf('earth.seasons.axial-tilt')).toBeUndefined();
    expect(sceneFamilyOf('astronomy')).toBeUndefined();
  });

  it('gives each system a haze family of the six: the first six their own, a later system the one assigned from its id (D-419)', () => {
    const six = ['amber', 'cobalt', 'coral', 'pink', 'teal', 'violet'];
    const named = LIBRARY_SYSTEMS.filter((system) => system.haze !== undefined);
    const hazes = named.map((system) => system.haze);
    for (const haze of hazes) expect(six).toContain(haze);
    // The six first systems name their haze and no two share one. A later system names none and is assigned a family from its id (D-102, D-419), so it may repeat.
    expect(new Set(hazes).size).toBe(named.length);
    expect(named).toHaveLength(6);
    expect([...hazes].sort()).toEqual(six);
    for (const system of LIBRARY_SYSTEMS) {
      expect(six, system.id).toContain(hazeFamilyOf(system.id));
      if (system.haze !== undefined) expect(hazeFamilyOf(system.id), system.id).toBe(system.haze);
    }
    expect(hazeFamilyOf('earth.seasons')).toBeUndefined();
    expect(hazeFamilyOf('astronomy')).toBeUndefined();
  });

  it('declares each facet once, with a meaning, under its planet', () => {
    const facetIds = new Set<string>();
    for (const system of LIBRARY_SYSTEMS) {
      expect(system.meaning.length).toBeGreaterThan(10);
      for (const topic of system.topics) {
        expect(topic.id.startsWith(`${system.id}.`), topic.id).toBe(true);
        expect(topic.meaning.length).toBeGreaterThan(10);
        expect(topic.facets.length, topic.id).toBeGreaterThanOrEqual(2);
        for (const facet of topic.facets) {
          expect(facet.id.startsWith(`${topic.id}.`), facet.id).toBe(true);
          expect(facet.meaning.length, facet.id).toBeGreaterThan(10);
          expect(facetIds.has(facet.id), facet.id).toBe(false);
          facetIds.add(facet.id);
        }
      }
    }
  });

  it('writes short briefs and names one to three allowlisted research pages', () => {
    for (const recipe of recipes) {
      const sentences = recipe.brief.split(/(?<=[.?!])\s+/u);
      expect(sentences.length, recipe.key).toBeGreaterThanOrEqual(2);
      expect(recipe.pages.length, recipe.key).toBeGreaterThanOrEqual(1);
      expect(recipe.pages.length, recipe.key).toBeLessThanOrEqual(3);
      expect(new Set(recipe.pages).size, recipe.key).toBe(recipe.pages.length);
      for (const page of recipe.pages) expect(() => researchUrl(page), `${recipe.key} ${page}`).not.toThrow();
    }
  });

  it('asks each recipe for a different explanation from its siblings', () => {
    for (const [topicId, siblings] of groupBy(recipes, (recipe) => recipe.topicId))
      expect(new Set(siblings.map((recipe) => recipe.brief)).size, topicId).toBe(siblings.length);
  });

  it('keeps the original six recipes and their Reel identities unchanged', () => {
    expect(RECIPES.seasons).toMatchObject({
      script: 'seasons-v5',
      topicId: 'earth.seasons',
      assetId: 'af2628f1-98a7-4c39-9f81-628506d247a1',
      explanationUnitId: 'legacy-cutroom-seasons-v5',
    });
    expect(RECIPES.tides).toMatchObject({
      script: 'tides-v4',
      topicId: 'earth.tides',
      assetId: '8349204a-0c98-45d3-a354-6c73be4a86de',
      explanationUnitId: 'legacy-cutroom-tides-v4',
    });
    expect(RECIPES.greenhouse).toMatchObject({
      script: 'greenhouse',
      topicId: 'earth.greenhouse-effect',
      assetId: 'a73a7732-a154-4c10-aa6f-169fa10cd8aa',
      explanationUnitId: 'legacy-cutroom-greenhouse',
    });
    expect(RECIPES['greenhouse-radiation'].assetId).toBe('76b65d2e-991a-4be8-9d70-aab9f275396c');
    expect(RECIPES['greenhouse-balance'].assetId).toBe('02a7bdec-4628-4360-8f59-de7b459b183d');
    expect(RECIPES['greenhouse-limits'].assetId).toBe('ff51d698-4d91-4ce9-b54a-4c88f0e9ef9d');
    expect(recipes.filter((recipe) => recipe.explanationUnitId.startsWith('legacy-cutroom-'))).toHaveLength(3);
  });

  it('adds "Seasons elsewhere" as a new recipe and facet, and keeps seasons-limits and its facet as they were', () => {
    expect(RECIPES['seasons-elsewhere']).toMatchObject({
      explanationUnitId: 'earth-seasons-elsewhere-v1',
      topicId: 'earth.seasons',
      facetId: 'earth.seasons.elsewhere',
    });
    expect(RECIPES['seasons-limits']).toMatchObject({
      assetId: 'cde79338-06f9-4405-aa1c-1ccff9c51d4b',
      explanationUnitId: 'earth-seasons-limits-v1',
      facetId: 'earth.seasons.limits',
    });
    expect(conceptMeaning('earth.seasons', 'earth.seasons.limits')?.facetMeaning).toBe(
      'Limits of simplified seasonal geometry, including the distance misconception.',
    );
    expect(conceptMeaning('earth.seasons', 'earth.seasons.elsewhere')).toBeDefined();
  });
});

describe('what a recipe says (D-526)', () => {
  it('names what the Scroll is about and nothing of its form', () => {
    const known = [
      'assetId',
      'brief',
      'explanationUnitId',
      'facetId',
      'pages',
      'script',
      'supportingFacetId',
      'systemId',
      'topicId',
    ];
    for (const key of RECIPE_KEYS)
      expect(
        Object.keys(RECIPES[key]).filter((field) => !known.includes(field)),
        key,
      ).toEqual([]);
  });

  it('draws "Seasons elsewhere" from pages about Mars and Uranus, and keeps its brief to what they state', () => {
    const { brief, pages } = RECIPES['seasons-elsewhere'];
    expect(pages).toEqual(['https://science.nasa.gov/mars/facts/', 'https://science.nasa.gov/uranus/facts/']);
    expect(brief).toContain('Mars');
    expect(brief).toContain('Uranus');
    // No passage of these pages is about a world without a tilt, so the brief does not ask for one.
    expect(brief).not.toMatch(/no tilt|without a tilt|upright/iu);
  });

  it('asks in no brief for made-up numbers or for a thing to operate, which no page states', () => {
    // The brief rule: a brief asks only for what its pages state (README). Three briefs still ask for something to step through.
    const stepped = ['greenhouse-radiation', 'greenhouse-balance', 'action-potential'];
    for (const recipe of recipes)
      expect(recipe.brief, recipe.key).not.toMatch(
        stepped.includes(recipe.key)
          ? /illustrative|made-up numbers labelled|let the reader (?:move|change)/iu
          : /illustrative|made-up numbers labelled|let the reader|step the reader|interactive|disclosure|canonical/iu,
      );
  });

  it('gives a second page to those whose brief needed a statement its first page did not offer (#790, D-451)', () => {
    expect(RECIPES['dns-lookup'].pages).toContain('https://en.wikipedia.org/wiki/Root_name_server');
    expect(RECIPES['attention-limits'].pages).toContain('https://en.wikipedia.org/wiki/Transformer_(deep_learning)');
    // D-451: the Seq2seq page made every take describe an encoder–decoder translator; the GPT page (decoder only) and the Attention page (causal masking) replace it.
    expect(RECIPES['next-token-generation'].pages).toEqual([
      'https://en.wikipedia.org/wiki/Generative_pre-trained_transformer',
      'https://en.wikipedia.org/wiki/Attention_(machine_learning)',
    ]);
  });
});

describe('the questions the plan carries (#976, D-490)', () => {
  const questions = Object.fromEntries(
    CONCEPTS.filter((concept) => concept.question !== null).map((concept) => [concept.id, concept.question]),
  );

  it('are the ones the owner approved, on the subjects and topics the plan holds, and only those', () => {
    expect(questions).toEqual({
      'machine-learning': 'Can a machine come to understand?',
      'machine-learning.attention': 'How does a model decide what to look at?',
      'machine-learning.transformers': 'Why did one design take over almost every language model?',
      'machine-learning.training': 'How does a model learn from its mistakes?',
      'machine-learning.efficiency': 'How do you make a huge model cheap enough to use?',
      'machine-learning.reinforcement-learning': 'How can a machine learn from reward alone?',
      'machine-learning.recommender-systems': 'How does an app guess what you will want next?',
      'machine-learning.model-evaluation': 'How do we know a model really works?',
      computing: 'What really happens between your screen and the world?',
      'computing.algorithms': 'Why are some problems so much harder than others?',
      'computing.browsers': 'How does code become a page you can use?',
      'computing.web-requests': 'Where does a page come from?',
    });
  });

  it('each pass the rules a release holds a question to, and no two are the same', () => {
    for (const [id, question] of Object.entries(questions)) expect(isCatalogueQuestion(question!), id).toBe(true);
    expect(new Set(Object.values(questions)).size).toBe(Object.keys(questions).length);
  });
});
