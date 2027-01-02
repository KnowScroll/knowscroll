import { describe, expect, it } from 'vitest';
import { bookRecipeOf, type StoredRecipeRow } from './stored-recipes.js';

const row = (over: Partial<StoredRecipeRow> = {}): StoredRecipeRow => ({
  key: 'gen-how-heart-valves-keep-blood-moving-1a2b3c4d',
  origin: 'proposal',
  status: 'checked',
  title: 'How heart valves keep blood moving',
  topic_id: 'human.heart',
  facet_id: 'human.heart.mechanism',
  supporting_facet_id: null,
  asset_id: 'e0a7e0a7-0000-4000-8000-000000000001',
  explanation_unit_id: 'gen-how-heart-valves-keep-blood-moving-1a2b3c4d-v1',
  brief: 'Explain how the valves open and close. Ask only for what the pages say.',
  pages: ['https://en.wikipedia.org/wiki/Heart'],
  proposing_run_id: 'e0a7e0a7-0000-4000-8000-0000000000aa',
  check_results: { pool: 20, closest: 0.1 },
  created_at: new Date('2026-11-22T00:00:00Z'),
  ...over,
});

describe('bookRecipeOf: a stored recipe as the library plan reads it', () => {
  it('says what the Scroll is about and nothing of its form (D-526)', () => {
    const recipe = bookRecipeOf(row(), 'human-body');
    expect(recipe).toMatchObject({
      key: 'gen-how-heart-valves-keep-blood-moving-1a2b3c4d',
      origin: 'proposal',
      status: 'checked',
      systemId: 'human-body',
      brief: row().brief,
      pages: row().pages,
    });
  });
});
