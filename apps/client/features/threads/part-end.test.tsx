import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { PartEnd, type PartEndProps } from './part-end';
import { asha, at, part, places, three } from './thread-test-people';

const did = { onFinished: jest.fn<Promise<boolean>, []>(), onNext: jest.fn(), onBack: jest.fn() };
beforeEach(() => {
  Object.values(did).forEach((each) => each.mockReset());
  did.onFinished.mockResolvedValue(true);
});
const end = (over: Partial<PartEndProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <PartEnd
      assetId={three[1]!.assetId}
      part={2}
      episodes={three}
      places={places}
      hidden={false}
      hrefOf={(episode) => (episode.kind === 'reel' ? undefined : `/read/${episode.assetId}`)}
      {...did}
      {...over}
    />
  </DisplayProvider>
);
const finish = () => fireEvent.press(screen.getByRole('button', { name: 'I’ve finished this part' }));

describe('the end of a part that is read in its thread (D-509)', () => {
  it('asks first: a Scroll cannot tell that it was read', async () => {
    await render(end());
    expect(screen.getByText('Finished Part 2?')).toBeOnTheScreen();
    expect(screen.getByText('Twice a month')).toBeOnTheScreen();
    expect(screen.queryByRole('link')).toBeNull();
    await finish();
    expect(did.onFinished).toHaveBeenCalledTimes(1);
  });

  it('then says so, who else is here, and offers the next part and the way back', async () => {
    await render(end());
    await finish();
    expect(screen.getByText('You finished')).toBeOnTheScreen();
    expect(screen.getByText('Part 2 · Twice a month')).toBeOnTheScreen();
    expect(screen.getByText('Ravi Menon is here too. The thread can see you finished Part 2.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Read Part 3' }));
    expect(did.onNext).toHaveBeenCalledWith(three[2]);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to the thread' }));
    expect(did.onBack).toHaveBeenCalledTimes(1);
  });

  it('does not ask a person again who finished this part', async () => {
    await render(end({ places: [at(asha, 2, 'finished')] }));
    expect(screen.getByText('You finished')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'I’ve finished this part' })).toBeNull();
  });

  it('says that the thread is not told, when the person hides where they are', async () => {
    did.onFinished.mockResolvedValue(false);
    await render(end({ hidden: true, places: [] }));
    await finish();
    expect(screen.getByText('You hide where you are, so the thread isn’t told you finished Part 2.')).toBeOnTheScreen();
  });

  it('claims nothing until the thread was told', async () => {
    let answer: (told: boolean) => void = () => undefined;
    did.onFinished.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await render(end());
    await finish();
    expect(screen.getByText('You finished')).toBeOnTheScreen();
    expect(screen.getByText('Ravi Menon is here too.')).toBeOnTheScreen();
    expect(screen.queryByText(/can see/)).toBeNull();
    await act(() => answer(true));
    expect(screen.getByText('Ravi Menon is here too. The thread can see you finished Part 2.')).toBeOnTheScreen();
  });

  it('says when the thread could not be told, and tries again', async () => {
    did.onFinished.mockResolvedValueOnce(false);
    await render(end({ places: [] }));
    await finish();
    expect(screen.queryByText(/can see/)).toBeNull();
    expect(screen.getByText('The thread couldn’t be told. Check your connection, then try again.')).toBeOnTheScreen();
    // What comes next is there all the same.
    expect(screen.getByRole('link', { name: 'Read Part 3' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(did.onFinished).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText('The thread can see you finished Part 2.')).toBeOnTheScreen();
  });

  it('goes by the part that the thread says it is, and not by its address', async () => {
    await render(end({ part: 7 }));
    expect(screen.getByText('Finished Part 2?')).toBeOnTheScreen();
    await finish();
    expect(did.onFinished).toHaveBeenCalledWith(2);
    expect(screen.getByRole('link', { name: 'Read Part 3' })).toBeOnTheScreen();
  });

  it('watches a Reel that comes next, and passes over a part that is gone', async () => {
    const reel = part(4, { kind: 'reel' });
    await render(end({ episodes: [part(1), part(2), part(3, { state: 'unavailable' }), reel] }));
    await finish();
    await fireEvent.press(screen.getByRole('button', { name: 'Watch Part 4' }));
    expect(did.onNext).toHaveBeenCalledWith(reel);
  });

  it('has only the way back after the last part', async () => {
    await render(end({ assetId: three[2]!.assetId, part: 3, places: [] }));
    await finish();
    expect(screen.getByText(/That was the last part\.$/)).toBeOnTheScreen();
    expect(screen.queryByText(/^(Read|Watch)/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to the thread' })).toBeOnTheScreen();
  });

  it('does its work without the thread’s parts, which could not be read', async () => {
    await render(end({ episodes: undefined, places: [] }));
    await finish();
    expect(screen.getByText('Part 2')).toBeOnTheScreen();
    expect(screen.getByText('The thread can see you finished Part 2.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to the thread' })).toBeOnTheScreen();
  });
});
