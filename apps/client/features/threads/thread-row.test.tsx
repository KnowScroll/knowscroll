import { render, screen } from '@testing-library/react-native';
import type { ThreadSummary } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { ThreadRow } from './thread-row';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const asha = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha' };
const summary = (patch: Partial<ThreadSummary> = {}): ThreadSummary => ({
  thread: { threadId: id(1), membershipId: id(2), membershipRevision: 1 },
  root: {
    status: 'available',
    target: { assetId: id(30), assetRevision: 1 },
    metadata: { kind: 'scroll', title: 'Tides', summary: '', language: 'en' },
  },
  state: 'joined',
  ownPersonId: id(11),
  people: [asha],
  latestMessageSequence: 0,
  own: { readThroughSequence: 0, muted: false },
  lastActivityAt: '2026-10-24T08:00:00.000Z',
  ...patch,
});
const show = (item: ThreadSummary) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <ThreadRow item={item} />
    </DisplayProvider>,
  );

describe('a thread row in Talk', () => {
  const worlds = (name: string) => screen.queryAllByTestId(name, { includeHiddenElements: true });

  it('shows the worlds of a series: the one it began on, and a plain one for each of the next two', async () => {
    await show(summary({ series: { part: 2, total: 7 } }));
    expect(worlds('painted-world')).toHaveLength(1);
    expect(worlds('plain-world')).toHaveLength(2);
    // There is no room for the part in the row; its name says it.
    expect(screen.getByRole('link', { name: /^Thread Tides, part 2 of 7, / })).toBeOnTheScreen();
  });

  it('shows one world for a single Scroll or Reel, and a plain one when that is gone', async () => {
    await show(summary());
    expect(worlds('painted-world')).toHaveLength(1);
    expect(worlds('plain-world')).toHaveLength(0);
    await screen.unmount();
    await show(summary({ root: { status: 'unavailable', target: { assetId: id(30), assetRevision: 1 } } }));
    expect(worlds('painted-world')).toHaveLength(0);
    expect(worlds('plain-world')).toHaveLength(1);
  });

  it('has the bell that is off when the person muted it, and says so', async () => {
    await show(summary({ own: { readThroughSequence: 0, muted: true } }));
    expect(screen.getByTestId(`talk-thread-${id(1)}-muted`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('link', { name: /, muted, / })).toBeOnTheScreen();
  });
});
