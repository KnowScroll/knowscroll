import { act, type ReactNode } from 'react';
// ReactDOM is already an app dependency. This narrow test-only facade avoids adding a types dependency.
const { createRoot } = jest.requireActual<{
  createRoot: (container: HTMLElement) => { render: (children: ReactNode) => void; unmount: () => void };
}>('react-dom/client');
import { LevelRail } from '../features/universe/voyage/level-rail';
import { SpaceChip } from '../features/universe/space-chip';

// The UI barrel loads the SVG adapter, whose numeric asset lookup is absent in web Jest. This fixture renders no image assets.
jest.mock(
  '@react-native/assets-registry/registry',
  () => ({
    getAssetByID: () => {
      throw new Error('This DOM fixture must not load numeric image assets');
    },
  }),
  { virtual: true },
);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** react-native-web ignores `hitSlop`, so the web's press area is a box inside the control that reaches past its edge (#932). */
describe('48 px press areas on the web (DOM)', () => {
  const draw = (node: ReactNode) => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(node));
    return { container, done: () => act(() => root.unmount()) };
  };
  const reach = (button: Element) => {
    const box = button.querySelector<HTMLElement>('[data-testid="press-reach"]');
    expect(box).not.toBeNull();
    const style = getComputedStyle(box!);
    return { box: box!, style };
  };

  it('gives a chip a hidden box that reaches 2 px past its top and bottom, and draws nothing', () => {
    const { container, done } = draw(
      <SpaceChip label="List view" testID="chip" variant="solid" onPress={() => undefined} />,
    );
    const { box, style } = reach(container.querySelector('[data-testid="chip"]')!);
    expect(box.getAttribute('aria-hidden')).toBe('true');
    expect(style.position).toBe('absolute');
    expect(style.top).toBe('-2px');
    expect(style.bottom).toBe('-2px');
    expect(style.backgroundColor === '' || style.backgroundColor === 'rgba(0, 0, 0, 0)').toBe(true);
    done();
  });

  it('starts a ghost chip’s box inside its hairline border, so it still reaches 2 px past the drawing', () => {
    const { container, done } = draw(<SpaceChip label="Lately" testID="chip" onPress={() => undefined} />);
    const { style } = reach(container.querySelector('[data-testid="chip"]')!);
    expect(style.top).toBe('-3px');
    expect(style.bottom).toBe('-3px');
    done();
  });

  it('reaches 2 px every way from a rail stop', () => {
    const { container, done } = draw(
      <LevelRail
        stops={[{ stop: 'star', name: 'Star', current: true }]}
        height={800}
        desktop={false}
        onGo={() => undefined}
      />,
    );
    const { style } = reach(container.querySelector('[data-testid="voyage-rail-star"]')!);
    expect([style.top, style.bottom, style.left, style.right]).toEqual(['-2px', '-2px', '-2px', '-2px']);
    done();
  });
});
