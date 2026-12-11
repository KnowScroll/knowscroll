import { fireEvent, render, screen } from '@testing-library/react-native';
import type { SceneDescriptor } from '@knowscroll/scene-core';
import { DisplayProvider } from '@knowscroll/ui';
import { UniverseHeader } from './universe-header';
import type { UniverseView } from './universe-layout';
import type { UniverseMapSession, UniverseViewState } from './universe-session';

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }) }));
jest.mock('../../providers/account-scope', () => ({ useAccountInitial: () => 'F' }));

const place = (objectId: string, label: string) => ({ objectId, label, parentId: '' }) as unknown as SceneDescriptor;
const system = place('s1', 'CI system 0');
const planet = place('p1', 'CI planet 2');
const session = { places: () => [], up: jest.fn(), focus: jest.fn() } as unknown as UniverseMapSession;
const state = { lately: false, absent: false } as UniverseViewState;

const views: readonly (readonly [string, UniverseView])[] = [
  ['a star', { kind: 'system', system }],
  ['a planet’s globe', { kind: 'planet', planet, landed: false }],
  ['a planet’s ground', { kind: 'planet', planet, landed: true }],
];

async function header(
  view: UniverseView,
  extra: {
    voyage?: boolean;
    desktop?: boolean;
    visitor?: boolean;
    outer?: { line: string; onLeave: () => void };
    starLine?: string;
    universeLine?: string;
    systemFacts?: string;
    absent?: boolean;
    onSettings?: () => void;
    group?: { name: string; level: 'supercluster' | 'cluster'; backLabel: string; onBack: () => void };
  } = {},
) {
  const onSearch = jest.fn();
  await render(
    <DisplayProvider value={{ width: extra.desktop ? 1280 : 390, textScale: 1, reducedMotion: true }}>
      <UniverseHeader
        session={session}
        state={extra.absent ? { ...state, absent: true } : state}
        view={view}
        hasPlaces
        onSearch={onSearch}
        {...(extra.voyage ? { voyage: true } : {})}
        {...(extra.desktop ? { desktop: true } : {})}
        {...(extra.visitor ? { visitor: { ownerName: 'Ada' } } : {})}
        {...(extra.outer ? { outer: extra.outer } : {})}
        {...(extra.starLine ? { starLine: extra.starLine } : {})}
        {...(extra.universeLine ? { universeLine: extra.universeLine } : {})}
        {...(extra.systemFacts ? { systemFacts: extra.systemFacts } : {})}
        {...(extra.onSettings ? { onSettings: extra.onSettings } : {})}
        {...(extra.group ? { group: extra.group } : {})}
      />
    </DisplayProvider>,
  );
  return onSearch;
}

describe('search from every stop in the new look', () => {
  it.each(views)('has a named search circle at %s that opens search', async (_name, view) => {
    const onSearch = await header(view, { voyage: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Search your universe' }));
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('is a 48 px target (the prototype draws 44; the web has no touch slop to make up the rest)', async () => {
    await header(views[0]![1], { voyage: true });
    const circle = screen.getByRole('button', { name: 'Search your universe' });
    expect(circle).toHaveStyle({ width: 48, height: 48 });
  });

  it('names a friend’s universe on a visit', async () => {
    await header(views[0]![1], { voyage: true, visitor: true });
    expect(screen.getByRole('button', { name: 'Search Ada’s universe' })).toBeOnTheScreen();
  });

  it.each(views)('is not there at %s with the new look off, as today', async (_name, view) => {
    await header(view);
    expect(screen.queryByRole('button', { name: /^Search / })).toBeNull();
  });

  it('is not there on the desktop in the old look, where Browse carries search', async () => {
    await header(views[0]![1], { desktop: true });
    expect(screen.queryByRole('button', { name: /^Search / })).toBeNull();
  });
});

describe('the desktop tools row in the new look (#951)', () => {
  const universe: UniverseView = { kind: 'universe' };

  it('reads search, Lately, Settings at your universe, as a phone has search and Lately there', async () => {
    const onSettings = jest.fn();
    const onSearch = await header(universe, { voyage: true, desktop: true, onSettings });
    expect(screen.getByTestId('universe-search')).toBeOnTheScreen();
    expect(screen.getByTestId('universe-lately')).toBeOnTheScreen();
    expect(screen.getByTestId('universe-settings')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('universe-settings'));
    expect(onSettings).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Search your universe' }));
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('keeps them at a supercluster or a cluster, beside the Back pill', async () => {
    await header(universe, {
      voyage: true,
      desktop: true,
      onSettings: jest.fn(),
      group: { name: 'How things work', level: 'supercluster', backLabel: 'Your universe', onBack: jest.fn() },
    });
    expect(screen.getByTestId('universe-search')).toBeOnTheScreen();
    expect(screen.getByTestId('universe-lately')).toBeOnTheScreen();
    expect(screen.getByTestId('universe-settings')).toBeOnTheScreen();
  });

  it.each(views)('keeps the search circle and Settings at %s, each once', async (_name, view) => {
    await header(view, { voyage: true, desktop: true, onSettings: jest.fn() });
    expect(screen.getAllByTestId('universe-search')).toHaveLength(1);
    expect(screen.getAllByTestId('universe-settings')).toHaveLength(1);
    expect(screen.queryAllByTestId('universe-lately').length).toBeLessThanOrEqual(1);
  });

  it('has no Settings in the header on a phone or in the old look, which keep theirs elsewhere', async () => {
    await header(universe, { voyage: true });
    expect(screen.queryByTestId('universe-settings')).toBeNull();
    await header(universe, { desktop: true });
    expect(screen.queryByTestId('universe-settings')).toBeNull();
  });
});

describe('the outer stop', () => {
  const universe: UniverseView = { kind: 'universe' };

  it('says “Beyond your universe”, the line under it, and has a Back pill named for where it goes', async () => {
    const onLeave = jest.fn();
    await header(universe, { voyage: true, outer: { line: '14 friends', onLeave } });
    expect(screen.getByRole('header', { name: 'Beyond your universe' })).toBeOnTheScreen();
    expect(screen.getByTestId('outer-line').props.children).toBe('14 friends');
    const pill = screen.getByTestId('universe-up');
    expect(pill).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to Your universe' })).toBeOnTheScreen();
    await fireEvent.press(pill);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('has no title of the universe’s own, and no search, as the screen with it is only the way back', async () => {
    await header(universe, { voyage: true, outer: { line: '2 friends', onLeave: jest.fn() } });
    expect(screen.queryByRole('header', { name: 'Your universe' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Search / })).toBeNull();
  });

  it('is as it always was at the whole universe without it, and never on a friend’s universe', async () => {
    await header(universe, { voyage: true });
    expect(screen.getByRole('header', { name: 'Your universe' })).toBeOnTheScreen();
    expect(screen.queryByTestId('universe-up')).toBeNull();
    await screen.unmount();
    await header(universe, { voyage: true, visitor: true, outer: { line: '2 friends', onLeave: jest.fn() } });
    expect(screen.queryByText('Beyond your universe')).toBeNull();
  });

  it('is not drawn at a star, whatever it is handed', async () => {
    await header(views[0]![1], { voyage: true, outer: { line: '2 friends', onLeave: jest.fn() } });
    expect(screen.queryByText('Beyond your universe')).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to Your universe' })).toBeOnTheScreen();
  });
});

describe('the Lately chip’s fill', () => {
  it.each([
    [true, 'rgba(10,20,28,0.55)'],
    [false, undefined],
  ])(
    'with the new look %s, the chip while Lately is off has the glass fill only in the new look',
    async (voyage, fill) => {
      await header({ kind: 'universe' }, voyage ? { voyage: true } : {});
      const chip = screen.getByTestId('universe-lately');
      if (fill) expect(chip).toHaveStyle({ backgroundColor: fill });
      else expect(chip).not.toHaveStyle({ backgroundColor: 'rgba(10,20,28,0.55)' });
    },
  );
});

describe('the lines of a star and of the whole universe in the new look', () => {
  const star = views[0]![1];

  it('names the way back "Your universe" at a star, and a friend’s keeps their name; the old look says "Universe"', async () => {
    await header(star, { voyage: true });
    expect(screen.getByRole('button', { name: 'Back to Your universe' })).toBeOnTheScreen();
    expect(screen.getByTestId('universe-up')).toHaveTextContent('Your universe');
    await screen.unmount();
    await header(star, { voyage: true, visitor: true });
    expect(screen.getByRole('button', { name: 'Back to Ada’s universe' })).toBeOnTheScreen();
    await screen.unmount();
    await header(star);
    expect(screen.getByRole('button', { name: 'Back to Universe' })).toBeOnTheScreen();
  });

  it('says what the star holds on a phone and on the desktop, and not what the old look said', async () => {
    await header(star, { voyage: true, starLine: 'A star · 3 planets · 1 room' });
    expect(screen.getByTestId('universe-star-line')).toHaveTextContent('A star · 3 planets · 1 room');
    await screen.unmount();
    await header(star, { voyage: true, desktop: true, starLine: 'A star · no planets yet', systemFacts: '0 planets' });
    expect(screen.getByTestId('universe-star-line')).toHaveTextContent('A star · no planets yet');
  });

  it('keeps "A system" and the desktop’s counts with the switch off, whatever line it is handed', async () => {
    await header(star, { starLine: 'A star · 3 planets' });
    expect(screen.getByTestId('universe-star-line')).toHaveTextContent('A system');
    await screen.unmount();
    await header(star, { desktop: true, systemFacts: '3 planets · 1 room', starLine: 'A star · 3 planets' });
    expect(screen.getByTestId('universe-star-line')).toHaveTextContent('A system · 3 planets · 1 room');
  });

  it('puts "All of it · N stars" under "Your universe", and the absence line under that', async () => {
    await header({ kind: 'universe' }, { voyage: true, universeLine: 'All of it · 7 stars' });
    expect(screen.getByTestId('universe-line')).toHaveTextContent('All of it · 7 stars');
    expect(screen.queryByText('Everything is where you left it.')).toBeNull();
    await screen.unmount();
    await header({ kind: 'universe' }, { voyage: true, universeLine: 'All of it · 7 stars', absent: true });
    const tree = screen.toJSON() as unknown;
    const text = JSON.stringify(tree);
    expect(text.indexOf('Your universe')).toBeLessThan(text.indexOf('All of it · 7 stars'));
    expect(text.indexOf('All of it · 7 stars')).toBeLessThan(text.indexOf('Everything is where you left it.'));
  });

  it('is as it was with the switch off: the absence line alone, and no count of stars', async () => {
    await header({ kind: 'universe' }, { absent: true });
    expect(screen.getByText('Everything is where you left it.')).toBeOnTheScreen();
    expect(screen.queryByTestId('universe-line')).toBeNull();
  });
});
