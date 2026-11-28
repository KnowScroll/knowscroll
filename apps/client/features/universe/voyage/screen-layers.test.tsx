import { act, render, renderHook, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, type Animated } from 'react-native';
import { SceneEffects, StageEffects, useScreenEffects, type ScreenEffects } from './screen-layers';
import type { Stop } from './ladder';

const size = { width: 390, height: 844 };
/** The layers are hidden from assistive technology, so a query must say it may look at hidden things too. */
const find = (testID: string) => screen.queryByTestId(testID, { includeHiddenElements: true });
const opacityOf = (testID: string): number =>
  (StyleSheet.flatten(find(testID)!.props.style) as { opacity: number }).opacity;
const valueOf = (value: Animated.Value): number => (value as unknown as { __getValue: () => number }).__getValue();

// On the web there is no native driver: the animations run in JavaScript, where a test can step them.
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const effectsHook = async (): Promise<ScreenEffects> => (await renderHook(() => useScreenEffects())).result.current;

describe('the effects the controller drives', () => {
  it('sets the thrust and the pale veil from each frame’s motion, without a render', async () => {
    let renders = 0;
    const { result } = await renderHook(() => {
      renders += 1;
      return useScreenEffects();
    });
    const drawn = renders;
    await act(() => result.current.onMotion({ thrust: 0.8, entry: 0.4 }));
    expect(valueOf(result.current.thrust)).toBe(0.8);
    expect(valueOf(result.current.pale)).toBeCloseTo(0.2, 10);
    await act(() => result.current.onMotion({ thrust: 0, entry: 0 }));
    expect(valueOf(result.current.thrust)).toBe(0);
    expect(valueOf(result.current.pale)).toBe(0);
    expect(renders).toBe(drawn);
  });

  it('hands the same values every render', async () => {
    const { result, rerender } = await renderHook(() => useScreenEffects());
    const first = result.current;
    await rerender({});
    expect(result.current).toBe(first);
  });

  it('drops the veil to 0.7 on a skip and to 1 on a cut, then lifts it to nothing', async () => {
    jest.useFakeTimers();
    const effects = await effectsHook();
    await act(() => effects.onCut('skip'));
    expect(valueOf(effects.veil)).toBeCloseTo(0.7, 5);
    await act(() => jest.advanceTimersByTime(100));
    // 0.7 · 0.004^0.1 is about 0.40.
    expect(valueOf(effects.veil)).toBeGreaterThan(0.3);
    expect(valueOf(effects.veil)).toBeLessThan(0.5);
    await act(() => jest.advanceTimersByTime(1000));
    expect(valueOf(effects.veil)).toBe(0);
    await act(() => effects.onCut('cut'));
    expect(valueOf(effects.veil)).toBe(1);
  });

  it('starts a new cut from its full strength even while the last one is lifting', async () => {
    jest.useFakeTimers();
    const effects = await effectsHook();
    await act(() => effects.onCut('skip'));
    await act(() => jest.advanceTimersByTime(300));
    const lifting = valueOf(effects.veil);
    expect(lifting).toBeLessThan(0.7);
    await act(() => effects.onCut('skip'));
    expect(valueOf(effects.veil)).toBeCloseTo(0.7, 5);
  });
});

describe('the layers over the whole stage', () => {
  const stage = async (reducedMotion: boolean) => {
    const effects = await effectsHook();
    return render(<StageEffects effects={effects} size={size} desktop={false} reducedMotion={reducedMotion} />);
  };

  it('are hidden from assistive technology and take no touch', async () => {
    await stage(false);
    const layers = find('voyage-effects')!;
    expect(layers.props['aria-hidden']).toBe(true);
    expect(layers.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(layers.props.pointerEvents).toBe('none');
    expect(find('voyage-vignette')!.props.pointerEvents).toBe('none');
    expect(find('voyage-cut-veil')!.props.pointerEvents).toBe('none');
    expect(screen.queryByTestId('voyage-vignette')).toBeNull();
  });

  it('draws the vignette with no opacity at rest, and the veil too', async () => {
    await stage(false);
    expect(opacityOf('voyage-vignette')).toBe(0);
    expect(StyleSheet.flatten(find('voyage-cut-veil')!.props.style)).toMatchObject({
      opacity: 0,
      backgroundColor: '#020308',
    });
  });

  it('draws no vignette under reduced motion, but still the veil of a cut', async () => {
    await stage(true);
    expect(find('voyage-vignette')).toBeNull();
    expect(find('voyage-cut-veil')).not.toBeNull();
  });
});

describe('the layers over the scene and under the names', () => {
  const scene = async (stop: Stop, visitor: boolean) => {
    const effects = await effectsHook();
    return render(<SceneEffects effects={effects} size={size} stop={stop} visitor={visitor} desktop={false} />);
  };

  it('are hidden from assistive technology and take no touch', async () => {
    await scene('universe', true);
    const layers = find('voyage-scene-effects')!;
    expect(layers.props['aria-hidden']).toBe(true);
    expect(layers.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(layers.props.pointerEvents).toBe('none');
    for (const id of ['voyage-shades', 'voyage-pale-veil', 'voyage-friend-tint'])
      expect(find(id)!.props.pointerEvents).toBe('none');
  });

  it('are there at the star and beyond with the shades full, and at the planet with none', async () => {
    const star = await scene('star', false);
    expect(opacityOf('voyage-shades')).toBe(1);
    await star.unmount();
    await scene('planet', false);
    expect(opacityOf('voyage-shades')).toBe(0);
  });

  it('tint only a friend’s Universe', async () => {
    const own = await scene('universe', false);
    expect(find('voyage-friend-tint')).toBeNull();
    await own.unmount();
    await scene('universe', true);
    expect(find('voyage-friend-tint')).not.toBeNull();
  });

  it('ease the shades with the stop: not at once', async () => {
    jest.useFakeTimers();
    const effects = await effectsHook();
    const view = await render(
      <SceneEffects effects={effects} size={size} stop="star" visitor={false} desktop={false} />,
    );
    await view.rerender(<SceneEffects effects={effects} size={size} stop="planet" visitor={false} desktop={false} />);
    await act(() => jest.advanceTimersByTime(100));
    const opacity = opacityOf('voyage-shades');
    expect(opacity).toBeLessThan(1);
    expect(opacity).toBeGreaterThan(0);
  });
});
