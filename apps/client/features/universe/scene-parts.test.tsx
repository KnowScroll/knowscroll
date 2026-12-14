import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { content, universe } from '@knowscroll/design-tokens';
import { BodyTarget, GROUND_LABEL, groundLabelWidth, LABEL_HEIGHT, labelWidth, MapLabel } from './scene-parts';

const placed = (width: number, height: number) => ({ id: 'r', x: 20, y: 30, width, height });
const textStyle = (node: ReturnType<typeof screen.getByText>) =>
  StyleSheet.flatten(node.props.style) as Record<string, unknown>;

describe('a name on the ground', () => {
  it('is heavier and larger than a name on land from orbit, with a stronger halo', async () => {
    await render(<MapLabel label={placed(120, 24)} text="CI region 7" variant="land" />);
    const land = textStyle(screen.getByText('CI region 7'));
    await screen.unmount();
    await render(<MapLabel label={placed(120, 24)} text="CI region 7" variant="ground" />);
    const copies = screen.getAllByText('CI region 7', { includeHiddenElements: true });
    // The name and a second copy under it that carries the wider halo, hidden from assistive technology.
    expect(copies).toHaveLength(2);
    expect(screen.getAllByText('CI region 7')).toHaveLength(1);
    const [halo, ground] = copies.map(textStyle) as [Record<string, number>, Record<string, number>];
    expect(Number(ground['fontSize'])).toBeGreaterThan(Number(land['fontSize'] ?? 13));
    expect(ground['fontWeight']).toBe('800');
    expect(Number(ground['fontWeight'])).toBeGreaterThan(Number(land['fontWeight']));
    expect(Number(ground['textShadowRadius'])).toBeGreaterThan(Number(land['textShadowRadius']));
    expect(Number(halo['textShadowRadius'])).toBeGreaterThan(Number(ground['textShadowRadius']));
    expect(ground['fontSize']).toBe(GROUND_LABEL.fontSize);
  });

  it('leaves a name on land from orbit as it was: one copy, no pill', async () => {
    await render(<MapLabel label={placed(80, 20)} text="CI region 7" variant="land" />);
    expect(screen.getAllByText('CI region 7', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('has a box wider and taller than a plain name’s, so the heavier type is never cut', () => {
    for (const text of ['CI region 7', 'Machine learning', 'W', 'The Great Western Wall of Mirrors']) {
      expect(groundLabelWidth(text)).toBeGreaterThan(labelWidth(text));
    }
    expect(GROUND_LABEL.height).toBeGreaterThan(LABEL_HEIGHT);
    expect(GROUND_LABEL.height).toBeGreaterThanOrEqual(GROUND_LABEL.lineHeight);
    // 16 px Bricolage 800 sets "CI region 7" 82 px wide (measured in the browser): the box holds it with room to spare.
    expect(groundLabelWidth('CI region 7')).toBeGreaterThanOrEqual(82 + 12);
  });
});

describe('a place’s button lights its place while it is touched', () => {
  const target = async (onLight: jest.Mock, onPress: jest.Mock = jest.fn()) => {
    await render(
      <BodyTarget x={50} y={60} label="Attention" kind="system" onPress={onPress} onLight={onLight} testID="t" />,
    );
  };
  const touch = (x: number, y: number) => ({
    persist: () => {},
    nativeEvent: {
      touches: [{ identifier: 0, pageX: x, pageY: y, locationX: x, locationY: y, timestamp: 1 }],
      changedTouches: [{ identifier: 0, pageX: x, pageY: y, locationX: x, locationY: y, timestamp: 1 }],
      identifier: 0,
      pageX: x,
      pageY: y,
      locationX: x,
      locationY: y,
      timestamp: 1,
      target: 1,
    },
  });

  it('lights when a finger comes down and stops when it lifts, and then presses', async () => {
    const onLight = jest.fn();
    const onPress = jest.fn();
    await target(onLight, onPress);
    const button = screen.getByTestId('t');
    await fireEvent(button, 'pressIn');
    expect(onLight).toHaveBeenLastCalledWith(true);
    await fireEvent(button, 'pressOut');
    expect(onLight).toHaveBeenLastCalledWith(false);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('stops when the finger slides off and is taken from the button, and presses nothing', async () => {
    const onLight = jest.fn();
    const onPress = jest.fn();
    await target(onLight, onPress);
    const button = screen.getByTestId('t');
    // A real touch: down on the button, dragged well off it, and the responder system takes it away (a scroll, a pinch, the
    // finger leaving the press region): the press ends without a press.
    await fireEvent(button, 'responderGrant', touch(50, 60));
    expect(onLight).toHaveBeenLastCalledWith(true);
    await fireEvent(button, 'responderMove', touch(400, 600));
    await fireEvent(button, 'responderTerminate', touch(400, 600));
    await waitFor(() => expect(onLight).toHaveBeenLastCalledWith(false));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('lights under a mouse and goes dark as it leaves', async () => {
    const onLight = jest.fn();
    await target(onLight);
    const button = screen.getByTestId('t');
    await fireEvent(button, 'hoverIn');
    await fireEvent(button, 'hoverOut');
    expect(onLight.mock.calls).toEqual([[true], [false]]);
  });

  it('lights when the keyboard reaches it, and not when a press focuses it', async () => {
    const onLight = jest.fn();
    await target(onLight);
    const button = screen.getByTestId('t');
    await fireEvent(button, 'focus', { target: { matches: () => true } });
    expect(onLight).toHaveBeenLastCalledWith(true);
    await fireEvent(button, 'blur');
    expect(onLight).toHaveBeenLastCalledWith(false);
    onLight.mockClear();
    await fireEvent(button, 'focus', { target: { matches: () => false } });
    expect(onLight).not.toHaveBeenCalled();
  });

  it('stays lit while any one source is on: a click lets go under the pointer, a pointer leaves under the keyboard', async () => {
    const onLight = jest.fn();
    await target(onLight);
    const button = screen.getByTestId('t');
    // The mouse is over it and clicks: letting go leaves it lit, still under the pointer.
    await fireEvent(button, 'hoverIn');
    await fireEvent(button, 'pressIn');
    await fireEvent(button, 'pressOut');
    expect(onLight.mock.calls).toEqual([[true]]);
    // The keyboard comes too, then the pointer leaves: still lit under the keyboard.
    await fireEvent(button, 'focus', { target: { matches: () => true } });
    await fireEvent(button, 'hoverOut');
    expect(onLight.mock.calls).toEqual([[true]]);
    // The last source going is what darkens it, once.
    await fireEvent(button, 'blur');
    expect(onLight.mock.calls).toEqual([[true], [false]]);
  });

  it('goes dark when its button goes while a finger is on it, so a light never sticks on a place that is gone', async () => {
    const onLight = jest.fn();
    await target(onLight);
    await fireEvent(screen.getByTestId('t'), 'pressIn');
    expect(onLight).toHaveBeenLastCalledWith(true);
    await screen.unmount();
    expect(onLight.mock.calls).toEqual([[true], [false]]);
  });

  it('says nothing for a button that was never lit when it goes', async () => {
    const onLight = jest.fn();
    await target(onLight);
    await screen.unmount();
    expect(onLight).not.toHaveBeenCalled();
  });

  it('is as it was where nothing asks to be told: it still presses', async () => {
    const onPress = jest.fn();
    await render(<BodyTarget x={50} y={60} label="Attention" onPress={onPress} testID="t" />);
    const button = screen.getByTestId('t');
    await fireEvent(button, 'pressIn');
    await fireEvent(button, 'hoverIn');
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('a touched place’s name', () => {
  /** The label's box, the nearest parent that is placed (it has the label's `left`). */
  const boxOf = (text: ReturnType<typeof screen.getByText>): Record<string, unknown> => {
    for (let node = text.parent; node !== null; node = node.parent) {
      const style = StyleSheet.flatten(node.props.style) as Record<string, unknown> | undefined;
      if (style !== undefined && style['left'] !== undefined) return style;
    }
    throw new Error('no label box');
  };

  it('comes forward: whole, brighter and a little larger, even when it was faint or calm', async () => {
    await render(<MapLabel label={placed(120, 20)} text="Attention" calm fade={0.4} />);
    const faint = screen.getByText('Attention');
    expect(boxOf(faint)['opacity']).toBe(0.4);
    expect(boxOf(faint)['transform']).toBeUndefined();
    const faintColour = textStyle(faint)['color'];
    await screen.unmount();
    await render(<MapLabel label={placed(120, 20)} text="Attention" calm fade={0.4} lit />);
    const lit = screen.getByText('Attention');
    expect(boxOf(lit)['opacity']).toBe(1);
    const [lift] = boxOf(lit)['transform'] as { scale: number }[];
    expect(lift!.scale).toBeGreaterThan(1);
    expect(lift!.scale).toBeLessThan(1.3);
    expect(textStyle(lit)['color']).not.toBe(faintColour);
  });
});

describe('a place’s button off the stage is no tab stop (#995)', () => {
  it('is reached by Tab by default, and by a screen reader either way', async () => {
    await render(<BodyTarget x={50} y={60} label="Attention" onPress={jest.fn()} testID="near" />);
    expect(screen.getByTestId('near').props.focusable).not.toBe(false);
    expect(screen.getByTestId('near').props.tabIndex).toBeUndefined();
    await screen.unmount();
    await render(<BodyTarget x={5000} y={60} label="Attention" tabbable={false} onPress={jest.fn()} testID="far" />);
    const far = screen.getByTestId('far');
    expect(far.props.focusable).toBe(false);
    expect(far.props.tabIndex).toBe(-1);
    expect(screen.getByRole('button', { name: 'Attention' })).toBe(far);
  });
});

describe('the "you are here" pill reads in either appearance (#1016)', () => {
  const colourOf = async (variant: 'here' | 'selected' | 'plain') => {
    await render(
      <MapLabel label={placed(200, 20)} text="Second sample supercluster · you are here" variant={variant} />,
    );
    const colour = textStyle(screen.getByText('Second sample supercluster · you are here'))['color'];
    await screen.unmount();
    return colour;
  };

  it('writes its words in the fixed ink of its fixed paper, not in the ink that follows Appearance', async () => {
    // `content.ink` is the dark appearance's cream on the web, which on the pill's cream paper is no text at all.
    expect(await colourOf('here')).toBe(universe.ink);
    expect(await colourOf('here')).not.toBe(content.ink);
  });

  it('does the same for the picked pill, whose yellow is as fixed', async () => {
    expect(await colourOf('selected')).toBe(universe.ink);
  });

  it('leaves a plain name in the sky’s own light', async () => {
    expect(await colourOf('plain')).not.toBe(universe.ink);
  });
});
