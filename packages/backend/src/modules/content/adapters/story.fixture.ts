import type { ScrollParts } from '@knowscroll/scroll-model';
import { MANCHESTER_PARTS } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import type { CompileOutcome } from '../application/ports.js';
import { compileScroll, type EvidenceParts } from './compiled-scroll.js';

/** Paragraphs that only carry the reader on: they state nothing a passage says. */
const CARRY_ON: readonly string[] = ['p3', 'p5', 'p13', 'p21', 'p22', 'p23'];

/** The evidence of the labelled CI story: one passage for each paragraph that states something, in its own words. */
export function storyEvidence(paragraphs: ScrollParts['paragraphs']): EvidenceParts {
  const stating = paragraphs.filter((paragraph) => !CARRY_ON.includes(paragraph.id));
  return {
    claims: stating.map(({ id, text }) => ({
      claimId: `claim-${id}`,
      statement: text,
      quote: `CI fixture passage. ${text}`,
      sourceId: 'source-ci',
      truthState: 'documented',
    })),
    sources: [
      {
        sourceId: 'source-ci',
        title: 'CI fixture page about Manchester',
        url: 'https://example.org/manchester',
        snapshotSha256: 'a'.repeat(64),
        retrievedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    citations: stating.map(({ id }) => ({ partId: id, claimIds: [`claim-${id}`] })),
    checks: [],
    production: { kind: 'authored-editorial', reference: 'ci-story' },
  };
}

/** The approved mock as a stored Scroll with its evidence. Labelled test data, not product content. */
export function compiledStory(
  own: Partial<ScrollParts> = {},
  evidence: EvidenceParts = storyEvidence(own.paragraphs ?? MANCHESTER_PARTS.paragraphs),
): Extract<CompileOutcome, { kind: 'compiled' }> {
  const compiled = compileScroll({ ...MANCHESTER_PARTS, ...own }, evidence);
  if (compiled.kind === 'refused') throw new Error(`The CI story is refused: ${JSON.stringify(compiled.issues)}`);
  return compiled;
}
