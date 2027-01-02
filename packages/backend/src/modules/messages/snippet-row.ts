/** The snippet columns Talk's and rooms' message tables share, read back as Content's anchor. */
import { z } from 'zod';
import type { StoredSnippetAnchor } from '../content/public.js';

interface SnippetColumns {
  message_id: string;
  kind: string;
  start_ms: number | null;
  end_ms: number | null;
  block_id: string | null;
  block_type: string | null;
  block_version: number | null;
  block_label: string | null;
  range_start: number | null;
  range_end: number | null;
  quote: string | null;
  quote_hash: string | null;
  settings: unknown;
  settings_description: string | null;
}

/** What is still read of the settings a block of an old Scroll was sent with (D-536). */
const StoredSettings = z.object({ personalIncluded: z.boolean() });

/** The checked anchor back from its row; a row the schema forbids (a broken check) reads as none. */
export function snippetOf(row: SnippetColumns): StoredSnippetAnchor | undefined {
  if (row.kind === 'reel_range' && row.start_ms !== null && row.end_ms !== null)
    return { kind: 'reel_range', startMs: row.start_ms, endMs: row.end_ms };
  if (
    row.kind === 'scroll_passage' &&
    row.block_id !== null &&
    row.range_start !== null &&
    row.range_end !== null &&
    row.quote !== null &&
    row.quote_hash !== null
  )
    return {
      kind: 'scroll_passage',
      blockId: row.block_id,
      start: row.range_start,
      end: row.range_end,
      quote: row.quote,
      quoteHash: row.quote_hash,
    };
  if (row.kind === 'scroll_block' && row.block_id !== null && row.block_type !== null && row.block_version !== null) {
    const settings = StoredSettings.safeParse(row.settings).data;
    return {
      kind: 'scroll_block',
      blockId: row.block_id,
      blockType: row.block_type,
      blockVersion: row.block_version,
      label: row.block_label ?? '',
      ...(settings === undefined
        ? {}
        : { settings: { description: row.settings_description ?? '', personalIncluded: settings.personalIncluded } }),
    };
  }
  return undefined;
}
