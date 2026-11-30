import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Animated } from 'react-native';
import { EMPTY_LINE, EMPTY_NUDGE, EMPTY_TITLE, EmptySky, SPARK_NAME } from './empty-sky';
import { SPARK_KICKER, SPARK_LINE } from './spark-sheet';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate, push: jest.fn() }) }));

/** The core is only a picture: queries that look at it must say they may see hidden things. */
const hidden = { includeHiddenElements: true } as const;

async function stand(props: Partial<Parameters<typeof EmptySky>[0]> = {}) {
  const view = await render(<EmptySky reducedMotion bottomInset={96} {...props} />);
  await fireEvent(screen.getByTestId('universe-empty-sky'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  return view;
}

beforeEach(() => mockNavigate.mockReset());
afterEach(() => jest.restoreAllMocks());

describe('the empty sky', () => {
  it('says the two quiet sentences and the one nudge, and nothing else: no stirring, no count', async () => {
    await stand();
    expect(screen.getByText('Your universe starts quiet.')).toBeOnTheScreen();
    expect(screen.getByText('It takes shape from what you watch and read.')).toBeOnTheScreen();
    expect(EMPTY_TITLE).toBe('Your universe starts quiet.');
    expect(EMPTY_LINE).toBe('It takes shape from what you watch and read.');
    expect(screen.getByText('Three sparks are drifting nearby: tap one.')).toBeOnTheScreen();
    expect(EMPTY_NUDGE).toBe('Three sparks are drifting nearby: tap one.');
    expect(screen.queryByText(/stirring/i)).toBeNull();
    expect(screen.queryByText(/\d/)).toBeNull();
  });

  it('draws a sleeping core that is no button, has no name and is out of reach of assistive technology', async () => {
    await stand();
    const core = screen.getByTestId('universe-empty-core', hidden);
    expect(core.props['aria-hidden']).toBe(true);
    expect(core.props.pointerEvents).toBe('none');
    expect(screen.queryByRole('button', { name: /core/i })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('offers three sparks, each a button named "A spark", and a title for none', async () => {
    await stand();
    const sparks = screen.getAllByRole('button', { name: SPARK_NAME });
    expect(sparks).toHaveLength(3);
    expect(SPARK_NAME).toBe('A spark');
    for (const spark of sparks) expect(spark.props.accessibilityLabel).toBe('A spark');
  });

  it('opens a sheet on a tap: the kicker, the line and one Open button, and puts the words away while it is open', async () => {
    await stand();
    await fireEvent.press(screen.getAllByRole('button', { name: 'A spark' })[1]!);
    const sheet = screen.getByTestId('universe-spark-sheet');
    expect(sheet.props.role).toBe('dialog');
    expect(sheet.props.accessibilityLabel).toBe('A spark');
    expect(SPARK_KICKER).toBe('A spark');
    expect(SPARK_LINE).toBe('An invitation, not something you have. Opening it is how your universe begins.');
    expect(screen.getByText(SPARK_LINE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Open' })).toBeOnTheScreen();
    expect(screen.queryByText(EMPTY_TITLE)).toBeNull();
    // The tapped spark says it is open.
    expect(screen.getAllByRole('button', { name: 'A spark' })[1]!.props.accessibilityState).toMatchObject({
      expanded: true,
    });
    // Nothing has gone anywhere before Open.
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('goes to Explore on Open, and only then; the sheet is put away so it is not there when the person comes back', async () => {
    await stand();
    await fireEvent.press(screen.getAllByRole('button', { name: 'A spark' })[0]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/explore');
    expect(screen.queryByTestId('universe-spark-sheet')).toBeNull();
    expect(screen.getByText(EMPTY_TITLE)).toBeOnTheScreen();
  });

  it('closes the sheet with its close button and writes and navigates nowhere', async () => {
    await stand();
    await fireEvent.press(screen.getAllByRole('button', { name: 'A spark' })[2]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('universe-spark-sheet')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('never stacks two sheets: a spark tells the screen to put its own away, and the screen’s own puts a spark’s away', async () => {
    const onSparkOpen = jest.fn();
    const view = await stand({ onSparkOpen });
    await fireEvent.press(screen.getAllByRole('button', { name: SPARK_NAME })[0]!);
    expect(onSparkOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByText(SPARK_LINE)).toBeOnTheScreen();
    await view.rerender(<EmptySky reducedMotion bottomInset={96} onSparkOpen={onSparkOpen} quiet />);
    expect(screen.queryByText(SPARK_LINE)).toBeNull();
    expect(screen.queryByText(EMPTY_TITLE)).toBeNull();
    await view.rerender(<EmptySky reducedMotion bottomInset={96} onSparkOpen={onSparkOpen} />);
    expect(screen.queryByText(SPARK_LINE)).toBeNull();
    expect(screen.getByText(EMPTY_TITLE)).toBeOnTheScreen();
  });

  it('stirs while dust gathers: specks falling into the core, a picture only', async () => {
    await stand({ stirring: true });
    const dust = screen.getByTestId('universe-empty-dust', hidden);
    expect(dust.props['aria-hidden']).toBe(true);
    expect(dust.props.pointerEvents).toBe('none');
  });

  it('is not there past the rim, among other universes', async () => {
    await render(<EmptySky reducedMotion bottomInset={96} hidden />);
    expect(screen.queryByTestId('universe-empty-sky')).toBeNull();
    expect(screen.queryByRole('button', { name: 'A spark' })).toBeNull();
  });

  it('draws nothing of the sparks or the core until the stage has a size, but the words are there', async () => {
    await render(<EmptySky reducedMotion bottomInset={96} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText(EMPTY_TITLE)).toBeOnTheScreen();
  });

  it('runs no clock under reduced motion: a still frame', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    await stand({ reducedMotion: true });
    expect(loop).not.toHaveBeenCalled();
  });

  it('drifts on a clock otherwise, and stops it when it goes', async () => {
    const stop = jest.fn();
    const loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop, reset: jest.fn() });
    const view = await stand({ reducedMotion: false });
    expect(loop).toHaveBeenCalledTimes(1);
    await act(() => view.unmount());
    expect(stop).toHaveBeenCalled();
  });
});
