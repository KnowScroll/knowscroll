import { describe, expect, it } from 'vitest';
import { researchUrl } from '../../../../infrastructure/research/public-pages.js';
import { canonicalSha256 } from '@knowscroll/scroll-model';
import { isCatalogueQuestion } from '../catalogue/question.js';
import { seedSnapshot } from '../catalogue/seed.js';
import { ORIGINAL_PICTURE_KINDS, SCROLL_SHAPES } from '@knowscroll/scroll-model';
import { LIBRARY_SERIES } from './continuity.js';
import { INTERACTIVE_KINDS, PICTURE_KIND_IDS, SCROLL_SHAPE_IDS } from './plan.js';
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
  it('holds 50 to 90 recipes, at least 22 of them interactive, with a spread of interactive kinds', () => {
    expect(recipes.length).toBeGreaterThanOrEqual(50);
    // Ceiling 60 -> 70: the 12 recipes of the three Machine learning topics of #895 make 67 (D-481).
    // Ceiling 70 -> 90: the 15 recipes of #1065 (D-518) make 82.
    expect(recipes.length).toBeLessThanOrEqual(90);
    const interactive = recipes.filter((recipe) => recipe.interactive);
    expect(interactive.length).toBeGreaterThanOrEqual(22);
    const kinds = new Set(interactive.map((recipe) => recipe.interactiveKind));
    expect([...kinds].sort()).toEqual([...INTERACTIVE_KINDS].sort());
    for (const recipe of recipes) expect(recipe.interactiveKind === null, recipe.key).toBe(!recipe.interactive);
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
      interactive: true,
    });
    expect(RECIPES.tides).toMatchObject({
      script: 'tides-v4',
      topicId: 'earth.tides',
      assetId: '8349204a-0c98-45d3-a354-6c73be4a86de',
      explanationUnitId: 'legacy-cutroom-tides-v4',
      interactive: true,
    });
    expect(RECIPES.greenhouse).toMatchObject({
      script: 'greenhouse',
      topicId: 'earth.greenhouse-effect',
      assetId: 'a73a7732-a154-4c10-aa6f-169fa10cd8aa',
      explanationUnitId: 'legacy-cutroom-greenhouse',
      interactive: false,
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

/**
 * The 22 recipes that had a drawing kit until #787. Each is now planned as a document v3 Scroll, which has no kit, and every kit's
 * code is deleted (the last, `earth-sky.v1`, with #835).
 */
const KIT_RECIPES_V3 = {
  'earth-sky.v1': ['seasons', 'seasons-hemispheres', 'seasons-limits'],
  'tides.v1': ['tides', 'tides-spring-neap'],
  'greenhouse.v1': ['greenhouse', 'greenhouse-balance', 'greenhouse-radiation'],
  'star.v1': ['stars-fusion', 'stars-lifecycle'],
  'transit.v1': ['exoplanet-transit'],
  'circulation.v1': ['blood-pressure', 'cardiac-cycle', 'oxygen-transport'],
  'nerve.v1': ['action-potential', 'reflex-arc', 'synapse-signalling'],
  'starlight.v1': ['exoplanet-habitable-zone', 'stars-colour-brightness'],
  'black-hole.v1': ['black-hole-evidence', 'black-hole-formation', 'black-hole-horizon'],
} as const;
/** The nine kits, all deleted from the code (#799, #802, #809, #832, #834, #835); their recipes are planned as v3. */
const DELETED_KIT_IDS: readonly string[] = [
  'earth-sky.v1',
  'tides.v1',
  'star.v1',
  'transit.v1',
  'greenhouse.v1',
  'circulation.v1',
  'nerve.v1',
  'black-hole.v1',
  'starlight.v1',
];
const V3_KIT_KEYS: readonly string[] = Object.values(KIT_RECIPES_V3).flat();
const isV3 = (key: string): boolean => V3_KIT_KEYS.includes(key);

describe('the drawing kits of the plan (D-125, D-194; no recipe names one since #787, and the field is deleted, #815)', () => {
  it('plans the 22 recipes that had a kit as document v3 Scrolls, each kit’s recipes together (#787)', () => {
    expect(V3_KIT_KEYS).toHaveLength(22);
    for (const [kit, keys] of Object.entries(KIT_RECIPES_V3)) {
      expect(DELETED_KIT_IDS, kit).toContain(kit);
      for (const key of keys) expect(RECIPES[key].scrollV3, key).toBeDefined();
    }
    // Earth & sky, Space and the heart and nerves of the Human body: the systems whose subjects the kits drew.
    for (const key of V3_KIT_KEYS)
      expect(['earth', 'space', 'human-body'], key).toContain(RECIPES[key as keyof typeof RECIPES].systemId);
  });

  it('plans every recipe of the library as a document v3 Scroll, so no recipe is planned as v1 or v2 (#790)', () => {
    // 55 -> 67: the 12 recipes of the three new Machine learning topics (#895, D-481); 67 -> 82: the 15 recipes of #1065 (D-518).
    expect(recipes).toHaveLength(82);
    for (const recipe of recipes) {
      expect(recipe.scrollV3, recipe.key).toBeDefined();
    }
  });

  it('plans the recipes no kit drew as document v3 Scrolls too, not v2: coasts, the blanket audit, other worlds and kinds of planet (#790)', () => {
    for (const key of ['tides-coasts', 'greenhouse-limits', 'seasons-elsewhere', 'exoplanet-kinds'] as const) {
      expect(RECIPES[key].scrollV3, key).toBeDefined();
    }
  });

  it('draws "Seasons elsewhere" from pages about Mars and Uranus, and keeps its brief to what they state', () => {
    const { brief, pages } = RECIPES['seasons-elsewhere'];
    expect(pages).toEqual(['https://science.nasa.gov/mars/facts/', 'https://science.nasa.gov/uranus/facts/']);
    expect(brief).toContain('Mars');
    expect(brief).toContain('Uranus');
    // No passage of these pages is about a world without a tilt, so the brief does not ask for one.
    expect(brief).not.toMatch(/no tilt|without a tilt|upright/iu);
    expect(brief).not.toMatch(/picture|stage|pinned/iu);
  });
});

/** Every recipe is planned as a document v3 Scroll since #790; the first waves and the kit waves were marked v2 before (D-137, D-199, D-217). */
const WAVE_SYSTEMS = ['human-body', 'computing', 'machine-learning', 'history'];
const WAVE_RECIPES = recipes.filter((recipe) => WAVE_SYSTEMS.includes(recipe.systemId)).map((recipe) => recipe.key);

describe('the misconception sources of the plan (D-129)', () => {
  it('ships only misconception sources a person has reviewed, because the library refuses the rest at dispatch', () => {
    for (const recipe of recipes) {
      const misconception = recipe.scrollV3?.misconception;
      if (misconception?.kind === 'myth') expect(misconception.source.reviewed, recipe.key).toBe(true);
    }
  });

  it('keeps the one myth the V3 design documents, with its reviewed source, in the document v3 plan of "seasons" (#787), and gives every other recipe none (#790)', () => {
    expect(RECIPES.seasons.scrollV3?.misconception).toEqual({
      kind: 'myth',
      claim: 'Earth has seasons because it is closer to the Sun in summer and farther away in winter.',
      source: { label: 'A Private Universe (1987 documentary)', reviewed: true },
    });
    expect(
      recipes.filter((recipe) => recipe.scrollV3?.misconception.kind === 'myth').map((recipe) => recipe.key),
    ).toEqual(['seasons']);
  });
});

describe('the waves marked for S-6 (D-199)', () => {
  const waves = WAVE_RECIPES.map((key) => ({ key, ...RECIPES[key] }));

  it('covers every recipe of the four systems', () => {
    // 35 -> 47: Machine learning grew from 12 recipes to 24 (#895, D-481); 47 -> 51: History's four True stories recipes (#1065, D-518).
    expect(waves).toHaveLength(51);
  });

  it('plans each as a document v3 Scroll with no myth, since #787 for the six a kit drew and #790 for the rest: none of its pages states a common wrong belief', () => {
    for (const recipe of waves) {
      expect(recipe.scrollV3?.misconception, recipe.key).toEqual({ kind: 'none' });
    }
  });

  it('marks every part of a series or none of it, as a document v3 Scroll, so a series is admitted whole', () => {
    for (const series of LIBRARY_SERIES) {
      const marked = series.parts.filter((part) => RECIPES[part].scrollV3 !== undefined);
      expect([0, series.parts.length], series.id).toContain(marked.length);
    }
  });
});

describe('the kit waves marked for S-6b (D-217)', () => {
  const PLAIN = ['tides-coasts', 'greenhouse-limits'];
  const earthAndSpace = recipes.filter((recipe) => ['earth', 'space'].includes(recipe.systemId));

  it('plans every Earth and Space recipe a document v3 Scroll with no myth, the plain parts of the series (since #790) and the recipes a kit drew (since #787), and no Final call control', () => {
    for (const key of PLAIN) expect(RECIPES[key as keyof typeof RECIPES].scrollV3, key).toBeDefined();
    for (const recipe of earthAndSpace) {
      expect(recipe.scrollV3, recipe.key).toBeDefined();
      if (recipe.key !== 'seasons') expect(recipe.scrollV3?.misconception, recipe.key).toEqual({ kind: 'none' });
    }
  });
});

describe('landmarks and the Final call control (D-187, D-188)', () => {
  it('names a landmark for no recipe now: a landmark was a v2 plan field, and every recipe is a document v3 recipe (#790)', () => {
    for (const recipe of recipes) expect(recipe.scrollV3, recipe.key).not.toHaveProperty('landmark');
  });

  it('hands no reader the tilt of Earth now: the one Scroll that had it, "seasons", is a document v3 recipe with no picture to turn (#787)', () => {
    expect(RECIPES.seasons.scrollV3).not.toHaveProperty('finalCall');
  });
});

describe('the document v3 plan (scrollV3, #771)', () => {
  const planned = recipes.filter((recipe) => recipe.scrollV3 !== undefined);

  it('keeps the plan’s picture kinds and shapes in step with scroll-model (the writer plans only the first six kinds until it learns the newer ones, #895)', () => {
    expect([...PICTURE_KIND_IDS]).toEqual([...ORIGINAL_PICTURE_KINDS]);
    expect([...SCROLL_SHAPE_IDS]).toEqual([...SCROLL_SHAPES]);
  });

  it('names two or three sections, and at most three pictures, each with what it is there to show', () => {
    for (const recipe of planned) {
      const plan = recipe.scrollV3;
      expect(plan?.sections.length ?? 0, recipe.key).toBeGreaterThanOrEqual(2);
      expect(plan?.sections.length ?? 0, recipe.key).toBeLessThanOrEqual(3);
      expect(plan?.pictures?.length ?? 1, recipe.key).toBeGreaterThanOrEqual(1);
      expect(plan?.pictures?.length ?? 1, recipe.key).toBeLessThanOrEqual(3);
      for (const picture of plan?.pictures ?? []) expect(picture.purpose.trim(), recipe.key).not.toBe('');
    }
  });

  describe('the 22 recipes that had a kit (#787)', () => {
    const kit = planned.filter((recipe) => isV3(recipe.key));

    it('plan at least one picture each, of a kind from the closed set and never a quotation', () => {
      expect(kit).toHaveLength(22);
      for (const recipe of kit) {
        const pictures = recipe.scrollV3?.pictures ?? [];
        expect(pictures.length, recipe.key).toBeGreaterThanOrEqual(1);
        for (const picture of pictures) {
          expect(PICTURE_KIND_IDS, recipe.key).toContain(picture.kind);
          // No page of these recipes quotes a person, so a statement picture here is a number or a list, never a quotation.
          expect(picture.purpose, recipe.key).not.toMatch(/\bquot(?:e|ation)/iu);
        }
      }
    });

    it('name no source, publisher or page in a section or a picture: a Scroll never shows where it read', () => {
      const names = /\b(?:NASA|NOAA|Wikipedia|Space Place|Earth Observatory|the page|this page)\b/u;
      for (const recipe of kit) {
        for (const text of [
          ...(recipe.scrollV3?.sections ?? []),
          ...(recipe.scrollV3?.pictures ?? []).map((picture) => picture.purpose),
        ])
          expect(text, recipe.key).not.toMatch(names);
      }
    });

    it('keep the myth only where a page of the recipe documents it: "seasons" alone', () => {
      expect(
        kit.filter((recipe) => recipe.scrollV3?.misconception.kind === 'myth').map((recipe) => recipe.key),
      ).toEqual(['seasons']);
    });

    it('keep their briefs free of made-up numbers and of controls the reader moves, which no page of theirs states', () => {
      // The brief rule: a brief asks only for what its pages state (README). A brief that asks for illustrative or made-up
      // numbers, or for an interactive control, was rewritten for these recipes; none may ask again.
      for (const recipe of kit)
        expect(recipe.brief, recipe.key).not.toMatch(
          /illustrative|made-up|labelled as illustrative|let the reader (?:move|change)/iu,
        );
    });
  });
  describe('the recipes planned as document v3 Scrolls without a kit: 33 from #790, 45 with the 12 of #895 (D-481), 60 with the 15 of #1065 (D-518)', () => {
    const plain = planned.filter((recipe) => !isV3(recipe.key));

    it('are the 32 recipes that were plain v2 Scrolls, the v1 recipe "exoplanet-kinds", the 12 recipes of #895 and the 15 of #1065', () => {
      // 33 -> 45: the 12 new Machine learning recipes are planned as document v3 Scrolls with no kit (D-481).
      // 45 -> 60: the 15 recipes of #1065 are planned as document v3 Scrolls with no kit (D-518).
      expect(plain).toHaveLength(60);
      expect(plain.map((recipe) => recipe.key)).toContain('exoplanet-kinds');
      expect(plain.map((recipe) => recipe.key)).toContain('seasons-elsewhere');
    });

    it('name no source, publisher or page in a section or a picture, never ask for a quotation, and write a percentage unit as %', () => {
      const names = /\b(?:NASA|NOAA|Wikipedia|MDN|Space Place|the page|this page)\b/u;
      for (const recipe of plain) {
        for (const picture of recipe.scrollV3?.pictures ?? []) {
          expect(PICTURE_KIND_IDS, recipe.key).toContain(picture.kind);
          expect(picture.purpose, recipe.key).not.toMatch(/\bquot(?:e|ation)/iu);
          // A chart unit is words of its passages, and "cent" is no passage's word: a percentage is the unit "%".
          expect(picture.purpose, recipe.key).not.toMatch(/per cent|percent\b/iu);
        }
        for (const text of [
          ...(recipe.scrollV3?.sections ?? []),
          ...(recipe.scrollV3?.pictures ?? []).map((picture) => picture.purpose),
        ])
          expect(text, recipe.key).not.toMatch(names);
      }
    });

    it('keep their briefs free of made-up numbers and of controls the reader moves, which no page of theirs states', () => {
      for (const recipe of plain)
        expect(recipe.brief, recipe.key).not.toMatch(
          /illustrative|made-up numbers labelled|let the reader|step the reader|interactive|disclosure|canonical/iu,
        );
    });

    it('give every recipe one to three pages, and a second page to those whose brief needed a statement its first page did not offer (#790, D-451)', () => {
      for (const recipe of plain) {
        expect(recipe.pages.length, recipe.key).toBeGreaterThanOrEqual(1);
        expect(recipe.pages.length, recipe.key).toBeLessThanOrEqual(3);
      }
      expect(RECIPES['dns-lookup'].pages).toContain('https://en.wikipedia.org/wiki/Root_name_server');
      expect(RECIPES['attention-limits'].pages).toContain('https://en.wikipedia.org/wiki/Transformer_(deep_learning)');
      // D-451: the Seq2seq page made every take describe an encoder–decoder translator; the GPT page (decoder only) and the Attention page (causal masking) replace it.
      expect(RECIPES['next-token-generation'].pages).toEqual([
        'https://en.wikipedia.org/wiki/Generative_pre-trained_transformer',
        'https://en.wikipedia.org/wiki/Attention_(machine_learning)',
      ]);
    });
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
