import { waitFor } from '@testing-library/react-native';
import type { ReadyContinuation } from './continuation-intent';
import { harness, id } from './encounter-session.fixture';
import { moveFromReel } from './reel-moves';

type Harness = ReturnType<typeof harness>;

const moves = (h: Harness) =>
  h.calls.filter((call) => call.path.endsWith('/navigate')).map((call) => call.body['intent']);

const part = (number: number) => ({ kind: 'series_step' as const, seriesId: id(4), seriesRevision: 1, part: number });
const ready = (n: number, relation: ReadyContinuation['relation']): ReadyContinuation => ({
  status: 'ready',
  linkId: id(n),
  target: { assetId: id(n + 1), assetRevision: 2 },
  metadata: { title: 'A Reel beside it', summary: 'What it shows.', kind: 'reel', language: 'en' },
  relation,
});
const expected = (n: number) => ({ linkId: id(n), assetId: id(n + 1), assetRevision: 2 });

async function onFirstReel(h: Harness) {
  h.session.setForeground(true);
  h.session.open({ kind: 'discover' });
  await waitFor(() => expect(h.session.getState().phase).toBe('active'));
  return h.session.getState().entry!;
}

describe('a move from a Reel of the feed', () => {
  it('up asks for one new topic, and down is the Reel before as it was left: nothing is asked or opened again', async () => {
    const h = harness();
    try {
      const first = await onFirstReel(h);
      expect(h.session.canBack()).toBe(false);
      moveFromReel(h.session, first, 'next-topic');
      await waitFor(() => expect(h.session.getState().entry?.exposureId).not.toBe(first.exposureId));
      expect(moves(h)).toEqual([{ mode: 'vertical', direction: 'next', format: 'reel' }]);
      const asked = h.calls.length;
      moveFromReel(h.session, h.session.getState().entry!, 'topic-before');
      expect(h.session.getState().entry).toBe(first);
      expect(h.session.canBack()).toBe(false);
      expect(h.calls).toHaveLength(asked);
    } finally {
      h.scope.end();
    }
  });

  it('sideways goes to the Part, or to the related Reel where no Part follows, and nowhere without either', async () => {
    const h = harness();
    try {
      const entry = await onFirstReel(h);
      const go = jest.spyOn(h.session, 'navigate').mockReturnValue(undefined);
      const { continuations } = entry.context;
      moveFromReel(h.session, entry, 'next-part');
      moveFromReel(h.session, entry, 'previous-part');
      expect(go).not.toHaveBeenCalled();
      const related = ready(800, { kind: 'related_move', label: 'Another angle' });
      entry.context = { ...entry.context, continuations: { ...continuations, related } };
      moveFromReel(h.session, entry, 'next-part');
      expect(go).toHaveBeenLastCalledWith({ mode: 'related', expectedContinuation: expected(800) });
      entry.context = {
        ...entry.context,
        continuations: { related, seriesNext: ready(900, part(3)), seriesPrevious: ready(700, part(1)) },
      };
      moveFromReel(h.session, entry, 'next-part');
      expect(go).toHaveBeenLastCalledWith({
        mode: 'series',
        direction: 'next',
        expectedContinuation: expected(900),
      });
      moveFromReel(h.session, entry, 'previous-part');
      expect(go).toHaveBeenLastCalledWith({
        mode: 'series',
        direction: 'previous',
        expectedContinuation: expected(700),
      });
    } finally {
      h.scope.end();
    }
  });
});
