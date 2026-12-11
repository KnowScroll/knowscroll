import { RECIPES } from '../domain/library/index.js';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stopWords, validateDocumentV2, WORDS_PER_MINUTE_V2, type ScrollDocumentV2 } from '@knowscroll/scroll-model';
import { storedOrrinV2 } from '../production/orrin.fixture.js';
import { MIN_STOP_VISIBLE_MS, minVisibleMsOf, readingFactsOfV2, STOP_READ_SHARE } from './reading-facts-v2.js';
import { READING_FACTS_VERSION } from '../domain/reading-facts.js';
import { ReadingFactsSchema } from './reading-facts-schema.js';

const document = storedOrrinV2({
  assetId: RECIPES.seasons.assetId,
  explanationUnitId: RECIPES.seasons.explanationUnitId,
}).document as unknown as ScrollDocumentV2;

describe('reading facts v3 of the labelled Orrin fixture', () => {
  it('keeps all reading weight when optional calls are absent', () => {
    const withoutCalls = { ...document, stops: document.stops.filter((stop) => stop.kind === 'read') };
    const original = readingFactsOfV2(document);
    const reading = readingFactsOfV2(withoutCalls);
    expect(reading.totalWeight).toBe(original.totalWeight);
    expect(reading.blocks).toEqual(original.blocks.filter((block) => block.type === 'stop'));
    expect(reading.blocks.every((block) => block.seen?.kind === 'visible')).toBe(true);
  });

  const facts = readingFactsOfV2(document);

  it('knows nothing of the picture a wrong answer turns the stage to, or of a figure on a picture (D-063, D-383)', () => {
    const call = document.stops.find((stop) => stop.kind === 'call_it');
    if (call?.kind !== 'call_it' || call.revealStage === undefined) throw new Error('CI fixture has a reveal');
    const without = JSON.parse(JSON.stringify(document)) as ScrollDocumentV2;
    for (const stop of without.stops) if (stop.kind === 'call_it') delete stop.revealStage;
    // The same Scroll with the reveal taken off has the same reading facts: the picture is for the reader, never for the record.
    expect(readingFactsOfV2(without)).toEqual(facts);
    expect(JSON.stringify(facts)).not.toMatch(/revealStage|figures|nearest|farthest/u);
  });

  it('makes every stop and call a unit, but only read stops weigh: playing never stands in for reading', () => {
    expect(facts.v).toBe(3);
    expect(facts.blocks.map((block) => block.id)).toEqual(document.stops.map((stop) => stop.id));
    const measured = new Map(document.measures.stops.map((stop) => [stop.stopId, stop.weight]));
    for (const [index, stop] of document.stops.entries())
      expect(facts.blocks[index]?.weight).toBe(stop.kind === 'read' ? measured.get(stop.id) : 0);
    expect(facts.blocks.some((block) => block.type !== 'stop' && block.weight > 0)).toBe(false);
    expect(facts.totalWeight).toBe(
      document.stops.reduce((total, stop) => total + (stop.kind === 'read' ? (measured.get(stop.id) ?? 0) : 0), 0),
    );
    expect(facts.totalWeight).toBeGreaterThan(0);
    expect(facts.nested).toEqual([]);
    // The ten seconds a call takes stay in the estimate, so honest play does not look like under-reading.
    expect(facts.estimatedReadingMs).toBe(document.measures.readingSeconds * 1000);
  });

  it('counts a read stop after a share of its own reading time, and a call only when locked or revealed', () => {
    for (const [index, stop] of document.stops.entries()) {
      const rule = facts.blocks[index]?.seen;
      if (stop.kind === 'read') {
        const nominalMs = (stopWords(stop) * 60_000) / WORDS_PER_MINUTE_V2;
        expect(rule).toEqual({ kind: 'visible', minVisibleMs: minVisibleMsOf(stop) });
        expect(minVisibleMsOf(stop)).toBe(Math.max(MIN_STOP_VISIBLE_MS, Math.round(nominalMs * STOP_READ_SHARE)));
      } else expect(rule).toEqual({ kind: 'interaction', interactions: ['locked', 'revealed'] });
    }
  });

  it('is what the stored shape accepts, and refuses a v3 shape that nests or lacks a rule', () => {
    expect(ReadingFactsSchema.parse(facts)).toEqual(facts);
    expect(ReadingFactsSchema.safeParse({ ...facts, nested: [{ id: 'a', owner: 'b', type: 'stop' }] }).success).toBe(
      false,
    );
    const { seen: _seen, ...bare } = facts.blocks[0]!;
    expect(ReadingFactsSchema.safeParse({ ...facts, blocks: [bare] }).success).toBe(false);
  });
});

describe('reading facts of a Scroll with play blocks (labelled CI fixtures, D-063, D-209)', () => {
  const blocksFixture = (name: string): ScrollDocumentV2 => {
    const raw = JSON.parse(
      readFileSync(new URL(`../../../../../scroll-model/fixtures/documents/${name}-ci.json`, import.meta.url), 'utf8'),
    ) as unknown;
    const checked = validateDocumentV2(raw, { verify: false });
    if (checked.kind !== 'valid') throw new Error('CI expected a valid fixture');
    return checked.document;
  };

  it.each(['sort-fork-blocks', 'scale-chart-blocks'])(
    'counts a stop with a block by being read, like any stop: no interaction of a block is accepted, so nothing it records can reach evidence (%s)',
    (name) => {
      const withBlocks = blocksFixture(name);
      const facts = readingFactsOfV2(withBlocks);
      expect(withBlocks.stops.some((stop) => stop.kind === 'read' && stop.interactive !== undefined)).toBe(true);
      for (const [index, stop] of withBlocks.stops.entries()) {
        const rule = facts.blocks[index]?.seen;
        if (stop.kind !== 'read') continue;
        expect(rule).toEqual({ kind: 'visible', minVisibleMs: minVisibleMsOf(stop) });
        expect(facts.blocks[index]?.type).toBe('stop');
      }
      // The only interactions evidence accepts are those of calls, and only by kind.
      const accepted = facts.blocks.flatMap(
        (block) => (block.seen as { readonly interactions?: readonly string[] }).interactions ?? [],
      );
      expect(new Set(accepted)).toEqual(new Set(['locked', 'revealed']));
      expect(new Set(facts.blocks.map((block) => block.type))).toEqual(new Set(['stop', 'call_it', 'final_call']));
    },
  );

  it('asks a stop with a block for the time its words, the block’s included, take to read', () => {
    const withBlocks = blocksFixture('sort-fork-blocks');
    const chain = withBlocks.stops.find((stop) => stop.id === 'chain');
    if (chain?.kind !== 'read' || chain.interactive === undefined) throw new Error('CI expected the sort stop');
    const own = chain.blocks.reduce((total, block) => total + block.text.split(/\s+/u).length, 0);
    expect(stopWords(chain)).toBeGreaterThan(own);
  });
});

describe('the facts of a Reel hold its length to 20 to 120 s (D-485)', () => {
  const reel = {
    v: READING_FACTS_VERSION,
    measuresVersion: 'reel.v1',
    totalWeight: 0,
    estimatedReadingMs: 0,
    blocks: [],
    nested: [],
  };
  it('accepts 20 s to 120 s and refuses outside', () => {
    for (const reelDurationMs of [20_000, 71_000, 120_000])
      expect(ReadingFactsSchema.safeParse({ ...reel, reelDurationMs }).success).toBe(true);
    for (const reelDurationMs of [19_999, 120_001, 121_000])
      expect(ReadingFactsSchema.safeParse({ ...reel, reelDurationMs }).success).toBe(false);
  });
});
