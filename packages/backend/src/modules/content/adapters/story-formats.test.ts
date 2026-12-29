import {
  FULL_V1_CAPABILITIES,
  readingMinutesOf,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';
import { OfferCoverSchema } from '@knowscroll/contracts';
import { describe, expect, it } from 'vitest';
import { MANCHESTER, MANCHESTER_PARTS } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { planRecipeCoverage } from '../domain/recipe-coverage.js';
import { compileScroll } from './compiled-scroll.js';
import { coverageTargetOfParagraphs, type StoredRevision } from './coverage-target-paragraphs.js';
import { planCoverageCatalogue } from './coverage-store.js';
import { coverOfDocument } from './offer-cover.js';
import { minVisibleMsOfParagraph } from './paragraph-facts.js';
import { proseBlocksOf } from './prose-blocks.js';
import { ReadingFactsSchema } from './reading-facts-schema.js';
import { policyWordsOf } from './release-policy-document.js';
import { canRenderScroll, renderOutlineOf } from './render-scroll.js';
import { listingFactsOf, reviewTextOf } from './review-text.js';
import { compiledStory, storyEvidence } from './story.fixture.js';
import { traitsOfStored } from './stored-traits.js';

const client = (...documentSchemas: string[]) => ({ ...FULL_V1_CAPABILITIES, documentSchemas });
const story = compiledStory();
const ref = { assetId: MANCHESTER_PARTS.assetId, assetRevision: 1 };
const row: StoredRevision = {
  document: story.document,
  document_sha256: story.documentSha256,
  explanation_unit_id: story.explanationUnitId,
  provenance_kind: 'authored_editorial',
  provenance_version: story.provenanceVersion,
  provenance: story.provenance,
};

describe('serving a scroll-document.v4', () => {
  it('gives it to a client that declares it and to no older one', () => {
    expect(renderOutlineOf(story.document)).toEqual({ schemaVersion: SCROLL_SCHEMA, pictureKinds: [] });
    expect(canRenderScroll(story.document, client('scroll-document.v1', SCROLL_SCHEMA))).toBe(true);
    expect(canRenderScroll(story.document, client('scroll-document.v1', SCROLL_DOCUMENT_V3_SCHEMA_VERSION))).toBe(
      false,
    );
  });

  it('has its own cover, the first stage with the minutes and the paragraphs, and none under an older cover', () => {
    const cover = coverOfDocument(story.document, ['offer-cover.v3', 'offer-cover.v2'], 'chalk');
    expect(cover).toMatchObject({
      version: 'offer-cover.v3',
      readingMinutes: readingMinutesOf(MANCHESTER),
      paragraphs: MANCHESTER.paragraphs.length,
    });
    expect(cover).not.toHaveProperty('pictureStyle');
    expect(OfferCoverSchema.safeParse(cover).success).toBe(true);
    expect(coverOfDocument(story.document, ['offer-cover.v2'])).toBeUndefined();
  });

  it('is a stage Scroll with its own reading time and no myth', () => {
    expect(traitsOfStored(story.document)).toEqual({
      playLevel: 'stage',
      readingMinutes: readingMinutesOf(MANCHESTER),
    });
  });
});

describe('the reading facts of a scroll-document.v4', () => {
  it('are one unit for each paragraph, weighted by its words, under their own version', () => {
    const { readingFacts } = story;
    expect(ReadingFactsSchema.parse(readingFacts)).toEqual(readingFacts);
    expect(readingFacts.v).toBe(5);
    expect(readingFacts.blocks.map((block) => block.id)).toEqual(
      MANCHESTER.paragraphs.map((paragraph) => paragraph.id),
    );
    expect(new Set(readingFacts.blocks.map((block) => block.type))).toEqual(new Set(['story-paragraph']));
    expect(readingFacts.totalWeight).toBe(readingFacts.blocks.reduce((sum, block) => sum + block.weight, 0));
  });

  it('count a paragraph after 40 % of its reading time, and never before half a second', () => {
    expect(minVisibleMsOfParagraph({ text: Array.from({ length: 23 }, () => 'word').join(' ') })).toBe(2_400);
    expect(minVisibleMsOfParagraph({ text: 'Gone.' })).toBe(500);
  });
});

describe('the coverage of a scroll-document.v4', () => {
  const recipe = { topicId: 'earth.seasons', facetId: 'earth.seasons.axial-tilt' };

  it('counts the paragraphs that cite a documented passage, as a true story', () => {
    const target = coverageTargetOfParagraphs(row, ref);
    expect(target).toMatchObject({ framing: 'factual', readingFactsVersion: 5, documentSha256: story.documentSha256 });
    const supported = target?.blocks.filter((block) => block.truthSupported).map((block) => block.id);
    expect(supported).toEqual(storyEvidence(MANCHESTER_PARTS.paragraphs).citations.map((entry) => entry.partId));
  });

  it('is none when the evidence belongs to other bytes or another kind of making', () => {
    expect(coverageTargetOfParagraphs({ ...row, document_sha256: 'b'.repeat(64) }, ref)).toBeUndefined();
    expect(coverageTargetOfParagraphs({ ...row, provenance_kind: 'generated' }, ref)).toBeUndefined();
    expect(coverageTargetOfParagraphs(row, { ...ref, assetRevision: 2 })).toBeUndefined();
  });

  it('needs three paragraphs that cite', () => {
    const evidence = storyEvidence(MANCHESTER_PARTS.paragraphs);
    const planWith = (cited: number) => {
      const compiled = compiledStory({}, { ...evidence, citations: evidence.citations.slice(0, cited) });
      const target = coverageTargetOfParagraphs({ ...row, provenance: compiled.provenance }, ref);
      if (target === undefined) throw new Error('the CI story has no target');
      return planRecipeCoverage(recipe, target, planCoverageCatalogue());
    };
    expect(planWith(2)).toEqual({ kind: 'refused', code: 'too_few_body_blocks' });
    expect(planWith(3)).toMatchObject({ kind: 'planned', rule: 'scroll-recipe-coverage.paragraphs.v1' });
  });
});

describe('admission and review of a scroll-document.v4', () => {
  it('refuses a citation of a paragraph or a passage that is not there', () => {
    const evidence = storyEvidence(MANCHESTER_PARTS.paragraphs);
    const cite = (partId: string, claimId: string) =>
      compileScroll(MANCHESTER_PARTS, { ...evidence, citations: [{ partId, claimIds: [claimId] }] });
    expect(cite('p99', 'claim-p1')).toMatchObject({ kind: 'refused', issues: [{ code: 'citation_part_unknown' }] });
    expect(cite('p1', 'claim-x')).toMatchObject({ kind: 'refused', issues: [{ code: 'citation_claim_unknown' }] });
  });

  it('is read by an operator with what every picture shows and every passage says', () => {
    expect(listingFactsOf(MANCHESTER)).toMatchObject({ paragraphs: MANCHESTER.paragraphs.length });
    const quote = 'CI fixture passage. Highwaymen attacked many of the coaches.';
    const text = reviewTextOf(MANCHESTER, { quotesByPart: new Map([['p2', [quote]]]), sources: ['A page'] });
    for (const { id, text: words } of MANCHESTER.paragraphs) {
      expect(text).toContain(`[${id}]`);
      expect(text).toContain(words);
    }
    expect(text).toContain(`> source passage: ${quote}`);
    expect(text.match(/PICTURE: \S/gu)).toHaveLength(MANCHESTER.paragraphs.length);
    expect(text).toContain('SAID BY: Johanna Schopenhauer');
  });

  it('is judged by the release policy on all its words, the pictures included', () => {
    const words = policyWordsOf(story.document);
    for (const part of [MANCHESTER.title, MANCHESTER.dek, 'Oldham', ...MANCHESTER.questions, 'Johanna Schopenhauer'])
      expect(words).toContain(part);
    for (const id of [MANCHESTER_PARTS.assetId, SCROLL_SCHEMA]) expect(words).not.toContain(id);
    expect(policyWordsOf({ schemaVersion: 'scroll-document.v3' })).toBeUndefined();
  });

  it('gives rooms and residents each paragraph under its own id', () => {
    expect(proseBlocksOf(story.document)).toEqual(
      MANCHESTER.paragraphs.map((paragraph) => ({ blockId: paragraph.id, text: paragraph.text })),
    );
  });
});
