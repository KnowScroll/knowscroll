import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import type { UniverseOnScreen } from '../voyage-control';
import { HERE_BUTTON_NAME, HERE_WORDS, WebHere, type WebSource } from './web-here';

const viewport = { width: 390, height: 844 };
const knot = (over: Partial<UniverseOnScreen> = {}): UniverseOnScreen => ({
  x: 195,
  y: 384,
  radiusPx: 168,
  fade: 0,
  web: 1,
  bodies: 0,
  ...over,
});
const sourceOf = (sighting: UniverseOnScreen | null): WebSource => ({
  web: () => sighting,
  subscribe: () => () => undefined,
});
const styleOf = (node: { props: { style?: Parameters<typeof StyleSheet.flatten>[0] } }): Record<string, number> =>
  StyleSheet.flatten(node.props.style) as unknown as Record<string, number>;
/** The words are hidden from assistive technology, so a query must say it may look at hidden things too. */
const hidden = { includeHiddenElements: true } as const;

const props = (over: Partial<Parameters<typeof WebHere>[0]> = {}): Parameters<typeof WebHere>[0] => ({
  source: sourceOf(knot()),
  atStop: true,
  viewport,
  keepOff: [],
  reducedMotion: false,
  onHere: () => undefined,
  ...over,
});

describe('"You are here" at the web stop', () => {
  afterEach(() => jest.restoreAllMocks());

  it('draws nothing while none of the web is in, and nothing without a sighting', async () => {
    await render(<WebHere {...props({ source: sourceOf(null) })} />);
    expect(screen.queryByTestId('web-here-layer', hidden)).toBeNull();
    await screen.unmount();
    await render(<WebHere {...props({ source: sourceOf(knot({ web: 0 })) })} />);
    expect(screen.queryByTestId('web-here-layer', hidden)).toBeNull();
  });

  it('is one button named for the whole of it, 48 points wide and tall, centred on the knot, and the words are not read out', async () => {
    await render(<WebHere {...props()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName(HERE_BUTTON_NAME);
    expect(HERE_BUTTON_NAME).toBe('You are here: your first stars');
    const style = styleOf(buttons[0]!);
    expect(style.width).toBeGreaterThanOrEqual(48);
    expect(style.height).toBeGreaterThanOrEqual(48);
    expect(style.left! + style.width! / 2).toBeCloseTo(195, 0);
    expect(style.top! + style.height! / 2).toBeCloseTo(384, 0);
    // The words hang under the glow, in the drawing that assistive technology skips.
    expect(screen.getByText(HERE_WORDS, hidden)).toBeOnTheScreen();
    expect(screen.queryByText(HERE_WORDS)).toBeNull();
    expect(screen.queryByRole('button', { name: HERE_WORDS })).toBeNull();
  });

  it('is no tab stop on the web while the knot is far off the stage (#995)', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<WebHere {...props()} />);
    expect(screen.getByRole('button').props.focusable).not.toBe(false);
    await screen.unmount();
    await render(<WebHere {...props({ source: sourceOf(knot({ x: 5000 })) })} />);
    expect(screen.getByRole('button').props.focusable).toBe(false);
    expect(screen.getByRole('button').props.tabIndex).toBe(-1);
  });

  it('flies in when pressed', async () => {
    const onHere = jest.fn();
    await render(<WebHere {...props({ onHere })} />);
    await fireEvent.press(screen.getByRole('button'));
    expect(onHere).toHaveBeenCalledTimes(1);
  });

  it('has the button only at the stop and once the web is well in, so a flight or a half-made pinch never takes the tap', async () => {
    await render(<WebHere {...props({ atStop: false })} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByTestId('web-here-layer', hidden)).toBeOnTheScreen();
    await screen.unmount();
    await render(<WebHere {...props({ source: sourceOf(knot({ web: 0.4 })) })} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('is gone past the web stop, as the friends come in: at the outer stop your universe is a bubble among theirs', async () => {
    await render(<WebHere {...props({ source: sourceOf(knot({ fade: 1 })) })} />);
    expect(screen.queryByTestId('web-here-layer', hidden)).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    await screen.unmount();
    await render(<WebHere {...props({ source: sourceOf(knot({ fade: 0.5 })) })} />);
    expect(styleOf(screen.getByTestId('web-here-layer', hidden)).opacity).toBeCloseTo(0.5);
    // The button waits for the friends to be wholly out.
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    await screen.unmount();
    await render(<WebHere {...props({ source: sourceOf(knot({ fade: 1 })), reducedMotion: true })} />);
    expect(screen.queryByTestId('web-here-layer', hidden)).toBeNull();
  });

  it('fades with the web, and under reduced motion is wholly there or not', async () => {
    await render(<WebHere {...props({ source: sourceOf(knot({ web: 0.4 })) })} />);
    expect(styleOf(screen.getByTestId('web-here-layer', hidden)).opacity).toBeCloseTo(0.4);
    await screen.unmount();
    await render(<WebHere {...props({ source: sourceOf(knot({ web: 0.4 })), reducedMotion: true })} />);
    expect(styleOf(screen.getByTestId('web-here-layer', hidden)).opacity).toBe(1);
  });

  it('keeps the button off the rail, as a place’s target does', async () => {
    const rail = { x: 150, y: 340, width: 90, height: 90 };
    await render(<WebHere {...props({ keepOff: [rail] })} />);
    const style = styleOf(screen.getByRole('button'));
    const overlaps =
      style.left! < rail.x + rail.width &&
      style.left! + style.width! > rail.x &&
      style.top! < rail.y + rail.height &&
      style.top! + style.height! > rail.y;
    expect(overlaps).toBe(false);
  });
});
