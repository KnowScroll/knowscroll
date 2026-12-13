import { renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';

/** A notched phone turned on its side: 47 points taken at each side. */
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 47, right: 47 }),
}));

function renderApp(initialUrl: string, width: number) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>{children}</DisplayProvider>
  );
  return renderRouter('./app', { initialUrl, wrapper });
}

type Json = { type: string; props: Record<string, unknown>; children: (Json | string)[] | null };
const sideOf = (node: Json): { left: number; right: number } => {
  const style = StyleSheet.flatten(node.props['style'] as never) as Record<string, number | undefined> | undefined;
  return {
    left: style?.paddingLeft ?? style?.paddingHorizontal ?? 0,
    right: style?.paddingRight ?? style?.paddingHorizontal ?? 0,
  };
};

/**
 * The route's scrolling frame, once drawn: the padding of the box inside its scroll view (the frame's own content), and the
 * padding of every box above the scroll view, up to the root.
 */
interface Sides {
  readonly left: number;
  readonly right: number;
}
interface Frame {
  readonly content: Sides;
  readonly above: readonly Sides[];
}

const walk = (node: Json | string | null, above: readonly Sides[]): Frame | undefined => {
  if (node === null || typeof node === 'string') return undefined;
  if (node.type === 'RCTScrollView') {
    const content = sideOf({ ...node, props: { style: node.props['contentContainerStyle'] } });
    return content.left + content.right > 0 ? { content, above } : undefined;
  }
  const here = sideOf(node);
  for (const child of node.children ?? []) {
    const found = walk(child, here.left + here.right > 0 ? [...above, here] : above);
    if (found !== undefined) return found;
  }
  return undefined;
};

async function frameSides(): Promise<Frame> {
  return waitFor(() => {
    const found = walk(screen.toJSON(), []);
    if (found === undefined) throw new Error('not drawn yet');
    return found;
  });
}

describe('the sides of a notched phone are taken once, by the screen', () => {
  it('pads a phone’s tab screen by its gutter and the inset in the frame, and nowhere above it', async () => {
    await renderApp('/saved', 390);
    const { content, above } = await frameSides();
    // The gutter plus the inset, on both sides: the inset once each.
    expect(content.left).toBe(content.right);
    expect(content.left - 47).toBeGreaterThan(0);
    expect(content.left - 47).toBeLessThan(47);
    // Nothing between the frame and the root adds the 47 again.
    expect(above.filter((side) => side.left >= 47 || side.right >= 47)).toEqual([]);
  });

  it('stands a tablet’s screen after the rail with the left inset in its margin only, and the right in the frame', async () => {
    await renderApp('/saved', 800);
    const { content, above } = await frameSides();
    expect(content.right - 47).toBe(content.left);
    expect(above.filter((side) => side.left >= 47 || side.right >= 47)).toEqual([]);
  });
});
