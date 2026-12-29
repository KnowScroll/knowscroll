import { z } from 'zod';
import type { CitingPart } from '../domain/paragraph-map.js';

/*
 * The one place that still looks into a Scroll in a format of the past (D-536), and only at what a link, a kept place or a shared moment into
 * it needs: the ids and words of its parts, and the passages they cite (D-527). It checks nothing else and knows no other thing of those
 * formats. A document whose parts are none of these has no parts.
 */
const Part = z.object({ id: z.string(), text: z.string() });
/** Today's Scroll: its paragraphs. */
const Paragraphs = z.object({ paragraphs: z.array(Part) }).transform((stored) => stored.paragraphs);
/** `scroll-document.v3`: the beats of its sections. */
const Beats = z
  .object({ sections: z.array(z.object({ beats: z.array(Part) })) })
  .transform((stored) => stored.sections.flatMap((section) => section.beats));
/** `scroll-document.v2`: its stops that are read; a stop that was a question has no words of its own. */
const Stops = z
  .object({
    stops: z.array(
      z.object({ id: z.string(), blocks: z.array(z.object({ type: z.string(), text: z.string() })).default([]) }),
    ),
  })
  .transform((stored) =>
    stored.stops
      .map(({ id, blocks }) => ({
        id,
        text: blocks.flatMap((block) => (block.type === 'heading' ? [] : [block.text])).join(' '),
      }))
      .filter((stop) => stop.text !== ''),
  );
const Parts = z.union([Paragraphs, Beats, Stops]);

/** The evidence of each of them says the same way which part cites which passage. */
const Evidence = z.object({
  claims: z.array(z.object({ claimId: z.string(), quote: z.string() })),
  citations: z.array(z.object({ partId: z.string(), claimIds: z.array(z.string()) })),
});

/** The parts of a stored Scroll a person can point at, each with the passages it cites. Pure. */
export function citingPartsOf(document: unknown, provenance: unknown): readonly CitingPart[] {
  const evidence = Evidence.safeParse(provenance).data;
  const quotes = new Map(evidence?.claims.map((claim) => [claim.claimId, claim.quote]));
  const cited = new Map(evidence?.citations.map((entry) => [entry.partId, entry.claimIds]));
  return (Parts.safeParse(document).data ?? []).map(({ id, text }) => ({
    id,
    text,
    passages: (cited.get(id) ?? []).flatMap((claimId) => quotes.get(claimId) ?? []),
  }));
}
