import { act, render, renderHook, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import type { SpaceAnchor } from '../space/space-surface';
import { useScreenEffects } from './screen-layers';
import { VoyageOverlay } from './voyage-overlay';

const size = { width: 390, height: 844 };

const system = (id: string, x: number, y: number): SpaceAnchor => ({
  id,
  kind: 'system',
  name: id,
  systemId: id,
  x,
  y,
  radiusPx: 20,
  visible: true,
});

beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
afterEach(() => jest.restoreAllMocks());

/** The overlay over a few stars: where each one stands decides whether its button is a tab stop (#995). */
async function overlayOf(anchors: readonly SpaceAnchor[]) {
  const { result } = await renderHook(() => useScreenEffects());
  await act(async () => {
    await render(
      <VoyageOverlay
        anchors={anchors}
        written={['system']}
        keepOff={[]}
        room={null}
        railHits={[]}
        calm={new Set()}
        size={size}
        effects={result.current}
        stop="universe"
        visitor={false}
        desktop={false}
        focusId={null}
        hereId={null}
        hereAt={null}
        ground={false}
        litId={null}
        fadedNames={new Set()}
        onLight={jest.fn()}
        onPlace={jest.fn()}
        onStation={jest.fn()}
        onDust={jest.fn()}
        stationLooks={new Map()}
        reducedMotion
        landmarks={[]}
        pennantScale={1}
      />,
    );
  });
}

const button = (id: string) => screen.getByTestId(`voyage-system-${id}`, { includeHiddenElements: true });

describe('which places are a tab stop (#995)', () => {
  it('leaves a star on the stage to Tab, and takes a star far off it out of the tab order, still named', async () => {
    await overlayOf([system('near', 195, 400), system('far', 5000, -3000)]);
    expect(button('near').props.focusable).not.toBe(false);
    expect(button('near').props.tabIndex).toBeUndefined();
    expect(button('far').props.focusable).toBe(false);
    expect(button('far').props.tabIndex).toBe(-1);
    expect(screen.getByRole('button', { name: 'far, a star' })).toBe(button('far'));
  });

  it('does the same for the button of forming dust', async () => {
    const dust = (id: string, x: number, y: number): SpaceAnchor => ({
      ...system(id, x, y),
      kind: 'dust',
      name: '',
      systemId: null,
    });
    await overlayOf([dust('near', 195, 400), dust('far', 5000, -3000)]);
    const cue = (id: string) => screen.getByTestId(`voyage-dust-${id}`, { includeHiddenElements: true });
    expect(cue('near').props.focusable).not.toBe(false);
    expect(cue('far').props.focusable).toBe(false);
    expect(cue('far').props.tabIndex).toBe(-1);
  });

  it('keeps a star that the stage’s edge only cuts in the tab order', async () => {
    await overlayOf([system('edge', -20, 400)]);
    expect(button('edge').props.focusable).not.toBe(false);
  });
});
