import { describe, expect, it } from 'vitest';
import {
  canonicalSha256,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
} from '@knowscroll/scroll-model';
import { seedSnapshot } from './catalogue/seed.js';
import { LIBRARY_SYSTEMS } from './library/index.js';
import {
  AUTO_RELEASE_HOLDS,
  PERMANENT_HOLDS,
  POLICY_DECIDER_PREFIX,
  RELEASE_POLICY,
  assessRisk,
  categoriesOfText,
  categoriesOfTopic,
  decideAutoRelease,
  isCatalogueTopic,
  proseOf,
  raiseRisk,
  releasesLeftToday,
  type AutoReleaseFacts,
} from './release-policy.js';
import {
  ORDINARY_SYSTEMS,
  SENSITIVE_CATEGORIES,
  SENSITIVE_KEYWORDS,
  SENSITIVE_SYSTEMS,
} from './release-sensitive-data.js';

/** The catalogue of the library plan (release 1): the fixture these rules are exercised on. */
const catalogue = seedSnapshot(LIBRARY_SYSTEMS, canonicalSha256);
const CONCEPTS = catalogue.all();

const ORDINARY_TEXT = 'Orrin leans in its orbit, so a beam from its star strikes the north at a low angle in winter.';

/** Facts of a Scroll the policy releases; each test spoils one. */
const releasable: AutoReleaseFacts = {
  assetStatus: 'held',
  documentVersion: SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  servedDocumentVersion: null,
  topicId: 'earth.seasons',
  topicApproved: true,
  risk: { riskClass: 'ordinary', categories: [], reasons: [] },
  documentReadable: true,
  coverageMapped: true,
  answerCheck: 'passed',
  supportCheck: { kind: 'checked', verdict: 'passed' },
};

describe('the name of a policy decision', () => {
  it('is `policy:<name>`, fits the review row, and never looks like a person’s `cli:` decision', () => {
    expect(RELEASE_POLICY.decidedBy).toBe(`${POLICY_DECIDER_PREFIX}${RELEASE_POLICY.id}`);
    expect(RELEASE_POLICY.decidedBy.length).toBeLessThanOrEqual(64);
    expect(RELEASE_POLICY.decidedBy.startsWith('cli:')).toBe(false);
  });
});

describe('a risk class only goes up', () => {
  it('keeps the higher of the current class and a proposal, whichever way round they come', () => {
    expect(raiseRisk('ordinary', 'ordinary')).toBe('ordinary');
    expect(raiseRisk('ordinary', 'sensitive')).toBe('sensitive');
    expect(raiseRisk('sensitive', 'sensitive')).toBe('sensitive');
    expect(raiseRisk('sensitive', 'ordinary')).toBe('sensitive');
  });

  it('cannot be lowered by anything an assessment is given: a raise makes an ordinary Scroll sensitive and nothing makes a sensitive one ordinary', () => {
    const plain = { catalogue, topicId: 'space.stars', text: ORDINARY_TEXT };
    expect(assessRisk({ ...plain, raised: [] })).toEqual({ riskClass: 'ordinary', categories: [], reasons: [] });
    expect(assessRisk({ ...plain, raised: ['safety'] })).toEqual({
      riskClass: 'sensitive',
      categories: ['safety'],
      reasons: ['proposal'],
    });
    // The catalogue's verdict on a topic stands however much is proposed for ordinary.
    const body = assessRisk({ catalogue, topicId: 'human-body.immune-system', text: ORDINARY_TEXT, raised: [] });
    expect(body.riskClass).toBe('sensitive');
    expect(body.categories).toEqual(['medicine', 'health']);
    expect(body.reasons).toEqual(['catalogue']);
  });
});

describe('the catalogue topic', () => {
  it('knows a topic, and neither a system nor a facet nor anything else', () => {
    expect(isCatalogueTopic(catalogue, 'space.stars')).toBe(true);
    expect(isCatalogueTopic(catalogue, 'space')).toBe(false);
    expect(isCatalogueTopic(catalogue, 'space.stars.fusion')).toBe(false);
    expect(isCatalogueTopic(catalogue, 'space.star')).toBe(false);
    expect(isCatalogueTopic(catalogue, '')).toBe(false);
  });

  it('puts every topic of Human body and of History in a sensitive category and no topic of the other systems', () => {
    for (const concept of CONCEPTS.filter((entry) => entry.parent !== null)) {
      const denied = concept.parent === 'human-body' || concept.parent === 'history';
      expect(categoriesOfTopic(catalogue, concept.id).length > 0, concept.id).toBe(denied);
    }
    expect(categoriesOfTopic(catalogue, 'human-body.heart-and-blood')).toEqual(['medicine', 'health']);
    expect(categoriesOfTopic(catalogue, 'history.industrial-revolution')).toEqual([
      'political_history',
      'religious_history',
    ]);
  });

  it('makes a decision for every system of the catalogue: a system added to the plan fails here until the owner says whether it is sensitive', () => {
    const decidedOrdinary = ORDINARY_SYSTEMS;
    // Systems the owner has not decided yet: How things work (#1065, D-518). They stay sensitive by default, so a person reads each Scroll (`unknown_topic`).
    const undecided = ['how-things-work'];
    const systems = CONCEPTS.filter((concept) => concept.parent === null).map((concept) => concept.id);
    for (const system of systems)
      expect(
        system in SENSITIVE_SYSTEMS || decidedOrdinary.includes(system) || undecided.includes(system),
        system,
      ).toBe(true);
    for (const system of undecided) {
      expect(system in SENSITIVE_SYSTEMS || decidedOrdinary.includes(system), system).toBe(false);
      const topic = CONCEPTS.find((concept) => concept.parent === system)!;
      expect(assessRisk({ catalogue, topicId: topic.id, text: ORDINARY_TEXT, raised: [] })).toEqual({
        riskClass: 'sensitive',
        categories: [],
        reasons: ['unknown_topic'],
      });
    }
    // And the data file names no system the plan does not hold.
    for (const system of Object.keys(SENSITIVE_SYSTEMS)) expect(systems, system).toContain(system);
  });

  it('is unknown for an id the catalogue does not hold, which the assessment treats as sensitive', () => {
    expect(categoriesOfTopic(catalogue, 'astrology.signs')).toEqual([]);
    expect(assessRisk({ catalogue, topicId: 'astrology.signs', text: ORDINARY_TEXT, raised: [] })).toEqual({
      riskClass: 'sensitive',
      categories: [],
      reasons: ['unknown_topic'],
    });
  });
});

describe('the words of a Scroll', () => {
  it('match whole words of the data file by category, ignoring case, with stems and phrases', () => {
    expect(categoriesOfText('Ask your doctor about the dosage.')).toEqual(['medicine']);
    expect(categoriesOfText('A VACCINATION programme.')).toEqual(['medicine']);
    expect(categoriesOfText('Where to invest your savings: the stock market.')).toEqual(['finance']);
    expect(categoriesOfText('Is it legal? The court decided.')).toEqual(['law']);
    expect(categoriesOfText('After the election, the government fell.')).toEqual(['political_history']);
    expect(categoriesOfText('Pilgrims and the church; God’s will.')).toEqual(['religious_history']);
    expect(categoriesOfText('Always follow the safety rules; the poison is toxic.')).toEqual(['safety']);
    expect(categoriesOfText('Breaking news from this week.')).toEqual(['current_events']);
    expect(categoriesOfText('Do not attempt this: it is dangerous.')).toEqual(['safety']);
  });

  it('match every category in the data file, so a list cannot be emptied unnoticed', () => {
    for (const category of SENSITIVE_CATEGORIES) {
      expect(SENSITIVE_KEYWORDS[category].length, category).toBeGreaterThan(5);
      for (const entry of SENSITIVE_KEYWORDS[category]) {
        const word = entry.endsWith('*') ? `${entry.slice(0, -1)}x` : entry;
        expect(categoriesOfText(`A line about ${word} and nothing else.`), entry).toContain(category);
      }
    }
  });

  it('do not match inside a longer word, and leave the ordinary words of the sciences alone', () => {
    expect(categoriesOfText('The planet’s revolution around its star takes a year.')).toEqual([]);
    expect(categoriesOfText('A monkey saw the emergence of a supernova explosion.')).toEqual([]);
    expect(categoriesOfText('The godfather of the dogwood and the doctorate.')).toEqual([]);
    expect(categoriesOfText('A bonded pair; a courtyard; a lawn; a patentee; a statue.')).toEqual([]);
    expect(categoriesOfText(ORDINARY_TEXT)).toEqual([]);
  });

  it('read a year from the recent range as current events, and no other number', () => {
    expect(categoriesOfText('The telescope launched in 2023.')).toEqual(['current_events']);
    expect(categoriesOfText('Warming by 2100 may reach two degrees.')).toEqual(['current_events']);
    expect(categoriesOfText('The comet of 1910 and the eclipse of 2022.')).toEqual([]);
    expect(categoriesOfText('A star of 2500 kelvin; a distance of 12,2024 metres; 20231 stars.')).toEqual([]);
  });
});

describe('whether the policy may release a Scroll', () => {
  it('releases a new Scroll in an approved topic that is ordinary, readable, mapped, answer-checked and supported', () => {
    expect(decideAutoRelease(releasable)).toEqual({ kind: 'release' });
  });

  const holds: readonly (readonly [string, Partial<AutoReleaseFacts>])[] = [
    ['replaces_served', { assetStatus: 'admitted' }],
    ['replaces_served', { assetStatus: 'withdrawn' }],
    ['no_topic', { topicId: null }],
    ['sensitive', { risk: { riskClass: 'sensitive', categories: ['health'], reasons: ['catalogue'] } }],
    ['topic_not_approved', { topicApproved: false }],
    ['unreadable', { documentReadable: false }],
    ['unmapped', { coverageMapped: false }],
    ['answer_check_not_passed', { answerCheck: 'repaired' }],
    ['answer_check_not_passed', { answerCheck: 'unchecked' }],
    ['answer_check_not_passed', { answerCheck: 'flagged' }],
    ['answer_check_not_passed', { answerCheck: 'none' }],
    ['no_support_check', { supportCheck: { kind: 'none' } }],
    ['stale_support_check', { supportCheck: { kind: 'stale' } }],
    ['support_unchecked', { supportCheck: { kind: 'unchecked' } }],
    ['support_flagged', { supportCheck: { kind: 'checked', verdict: 'flagged' } }],
  ];

  it.each(holds)('holds with %s', (reason, spoil) => {
    expect(decideAutoRelease({ ...releasable, ...spoil })).toEqual({ kind: 'hold', reason });
  });

  it('has a test for every code it can hold with', () => {
    expect(new Set(holds.map(([reason]) => reason))).toEqual(new Set(AUTO_RELEASE_HOLDS));
  });

  it('names a sensitive topic as sensitive even when nobody approved it, and holds a replacement before anything else', () => {
    const sensitive = { riskClass: 'sensitive', categories: ['law'], reasons: ['keyword'] } as const;
    expect(decideAutoRelease({ ...releasable, risk: sensitive, topicApproved: false })).toEqual({
      kind: 'hold',
      reason: 'sensitive',
    });
    expect(decideAutoRelease({ ...releasable, assetStatus: 'admitted', risk: sensitive })).toEqual({
      kind: 'hold',
      reason: 'replaces_served',
    });
  });
});

describe('a document v3 that replaces a served Scroll (D-435, decisions 6 and 9 on #771)', () => {
  const v3: Partial<AutoReleaseFacts> = { assetStatus: 'admitted', documentVersion: SCROLL_DOCUMENT_V3_SCHEMA_VERSION };
  const over = (served: string): AutoReleaseFacts => ({ ...releasable, ...v3, servedDocumentVersion: served });

  it.each([SCROLL_DOCUMENT_SCHEMA_VERSION, SCROLL_DOCUMENT_V2_SCHEMA_VERSION])(
    'is released over a served %s when every other check passes',
    (served) => {
      expect(decideAutoRelease(over(served))).toEqual({ kind: 'release' });
    },
  );

  it.each([SCROLL_DOCUMENT_SCHEMA_VERSION, SCROLL_DOCUMENT_V2_SCHEMA_VERSION])(
    'is still held by every other rule over a served %s, in the same order',
    (served) => {
      const sensitive = { riskClass: 'sensitive', categories: ['law'], reasons: ['keyword'] } as const;
      const others: readonly (readonly [string, Partial<AutoReleaseFacts>])[] = [
        ['no_topic', { topicId: null }],
        ['sensitive', { risk: sensitive }],
        ['topic_not_approved', { topicApproved: false }],
        ['unreadable', { documentReadable: false }],
        ['unmapped', { coverageMapped: false }],
        ['answer_check_not_passed', { answerCheck: 'repaired' }],
        ['no_support_check', { supportCheck: { kind: 'none' } }],
        ['stale_support_check', { supportCheck: { kind: 'stale' } }],
        ['support_unchecked', { supportCheck: { kind: 'unchecked' } }],
        ['support_flagged', { supportCheck: { kind: 'checked', verdict: 'flagged' } }],
      ];
      for (const [reason, spoil] of others)
        expect(decideAutoRelease({ ...over(served), ...spoil })).toEqual({ kind: 'hold', reason });
      expect(decideAutoRelease({ ...over(served), risk: sensitive, topicApproved: false })).toEqual({
        kind: 'hold',
        reason: 'sensitive',
      });
    },
  );

  it('is held replaces_served over a served document v3: no decision covers releasing one again without a person', () => {
    expect(decideAutoRelease(over(SCROLL_DOCUMENT_V3_SCHEMA_VERSION))).toEqual({
      kind: 'hold',
      reason: 'replaces_served',
    });
  });

  it('is held replaces_served when the served revision is not known, and over a withdrawn asset', () => {
    expect(decideAutoRelease({ ...over(SCROLL_DOCUMENT_V2_SCHEMA_VERSION), servedDocumentVersion: null })).toEqual({
      kind: 'hold',
      reason: 'replaces_served',
    });
    expect(decideAutoRelease({ ...over(SCROLL_DOCUMENT_V2_SCHEMA_VERSION), assetStatus: 'withdrawn' })).toEqual({
      kind: 'hold',
      reason: 'replaces_served',
    });
  });

  it('does not extend to a document v2: a v2 over a served v2 (or a served v1) is held replaces_served as before', () => {
    for (const served of [SCROLL_DOCUMENT_V2_SCHEMA_VERSION, SCROLL_DOCUMENT_SCHEMA_VERSION])
      expect(
        decideAutoRelease({
          ...releasable,
          assetStatus: 'admitted',
          documentVersion: SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
          servedDocumentVersion: served,
        }),
      ).toEqual({ kind: 'hold', reason: 'replaces_served' });
  });
});

describe('the words of a document', () => {
  it('are every string of its fields, joined by line breaks, except the identity, version, measure and integrity values', () => {
    const document = {
      schemaVersion: 'scroll-document.v2',
      assetId: '00000000-2024-4000-8000-000000000000',
      title: 'A title',
      stops: [{ id: 's1', blocks: [{ type: 'line', text: 'A line.' }], options: ['One', 'Two'], answer: 1 }],
      measures: { version: 'm.v2', stops: [{ stopId: 's1' }] },
      integrity: { sha256: 'a'.repeat(64) },
    };
    expect(proseOf(document)).toBe('A title\nline\nA line.\nOne\nTwo');
  });

  it('keep a line however it begins, and find nothing in a value that is not a string or an object', () => {
    expect(proseOf({ line: 'Answer check: legal?' })).toBe('Answer check: legal?');
    expect(proseOf(null)).toBe('');
    expect(proseOf(42)).toBe('');
    expect(proseOf([])).toBe('');
  });
});

describe('the holds that cannot change', () => {
  it('are holds the policy can give, and never one that a later approval or check could clear', () => {
    for (const hold of PERMANENT_HOLDS) expect(AUTO_RELEASE_HOLDS).toContain(hold);
    for (const hold of [
      'topic_not_approved',
      'no_support_check',
      'stale_support_check',
      'support_unchecked',
      'unmapped',
      'replaces_served',
    ] as const)
      expect(PERMANENT_HOLDS).not.toContain(hold);
  });
});

describe('the day’s cap', () => {
  it('leaves what is below the cap, and nothing at or over it', () => {
    expect(releasesLeftToday(5, 0)).toBe(5);
    expect(releasesLeftToday(5, 4)).toBe(1);
    expect(releasesLeftToday(5, 5)).toBe(0);
    expect(releasesLeftToday(5, 9)).toBe(0);
  });
});
