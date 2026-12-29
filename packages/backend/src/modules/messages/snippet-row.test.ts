import { describe, expect, it } from 'vitest';
import { snippetOf } from './snippet-row.js';

const empty = {
  message_id: 'm',
  start_ms: null,
  end_ms: null,
  block_id: null,
  block_type: null,
  block_version: null,
  block_label: null,
  range_start: null,
  range_end: null,
  quote: null,
  quote_hash: null,
  settings: null,
  settings_description: null,
};

describe('a stored snippet row', () => {
  it('reads back a block of an old Scroll with the words that were sent', () => {
    const row = { ...empty, kind: 'scroll_block', block_id: 'b', block_type: 'disclosure', block_version: 1 };
    const block = { kind: 'scroll_block', blockId: 'b', blockType: 'disclosure', blockVersion: 1, label: '' };
    const settings = { state: { type: 'disclosure', expanded: true }, personalIncluded: false };
    expect(snippetOf({ ...row, settings, settings_description: 'Opened' })).toEqual({
      ...block,
      settings: { description: 'Opened', personalIncluded: false },
    });
    expect(snippetOf({ ...row, settings: { broken: true }, block_label: 'More' })).toStrictEqual({
      ...block,
      label: 'More',
    });
  });

  it('reads a row the schema forbids as none', () => {
    expect(snippetOf({ ...empty, kind: 'reel_range', start_ms: 0 })).toBeUndefined();
  });
});
