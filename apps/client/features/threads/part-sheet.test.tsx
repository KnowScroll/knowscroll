import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ThreadCall, ThreadEpisode } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { PartSheet, type PartSheetProps } from './part-sheet';
import { asha, at, one, part, places, ravi, standingOf, three } from './thread-test-people';

const did = { onClose: jest.fn(), onOpen: jest.fn(), onMoment: jest.fn(), onCall: jest.fn() };
beforeEach(() => Object.values(did).forEach((each) => each.mockClear()));
const sheet = (episode: ThreadEpisode = three[1]!, over: Partial<PartSheetProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <PartSheet
      visible
      episode={episode}
      total={3}
      standing={standingOf(three, places)}
      places={places}
      others={[]}
      call={undefined}
      hrefOf={(each) => (each.kind === 'reel' ? undefined : `/read/${each.assetId}`)}
      {...did}
      {...over}
    />
  </DisplayProvider>
);

describe('a part of a thread on its own sheet (D-509)', () => {
  it('says what the part is and who is on it', async () => {
    await render(sheet());
    expect(screen.getByText('Part 2 of 3 · Scroll')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Twice a month' })).toBeOnTheScreen();
    expect(screen.getByText('Ravi Menon is on it')).toBeOnTheScreen();
  });

  it('says nothing about people where there is nobody, and has no people line in a thread about one thing', async () => {
    const view = await render(sheet(three[2]));
    expect(screen.getByText('Nobody yet')).toBeOnTheScreen();
    const alone = one();
    await view.rerender(sheet(alone, { standing: standingOf([alone]), places: [], others: [ravi], total: 1 }));
    expect(screen.getByText('A Scroll')).toBeOnTheScreen();
    expect(screen.queryByTestId('part-people')).toBeNull();
  });

  it('closes before it reads, watches or shares a moment of the part', async () => {
    const view = await render(sheet());
    await fireEvent.press(screen.getByRole('link', { name: 'Read Part 2' }));
    expect(did.onClose).toHaveBeenCalledTimes(1);
    expect(did.onOpen).toHaveBeenCalledWith(three[1]);

    const reel = part(2, { kind: 'reel' });
    await view.rerender(sheet(reel));
    await fireEvent.press(screen.getByRole('button', { name: 'Watch Part 2' }));
    expect(did.onOpen).toHaveBeenLastCalledWith(reel);
    expect(screen.getByText('Open Part 2 and pick a bit to post.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Share a moment' }));
    expect(did.onMoment).toHaveBeenCalledWith(reel);
    expect(did.onClose).toHaveBeenCalledTimes(3);
  });

  it('opens the call before the part while it has one', async () => {
    const open = { part: 2, stage: 'open' } as unknown as ThreadCall;
    const view = await render(sheet(three[1], { call: open }));
    await fireEvent.press(screen.getByRole('button', { name: /^Call it/ }));
    expect(did.onCall).toHaveBeenCalledWith(2);
    await view.rerender(sheet());
    expect(screen.queryByRole('button', { name: /^Call it/ })).toBeNull();
  });

  it('says that the part was updated', async () => {
    await render(sheet(part(2, { state: 'corrected' }), { places: [at(asha, 1)] }));
    expect(screen.getByText(/You will see the current version/)).toBeOnTheScreen();
  });
});
