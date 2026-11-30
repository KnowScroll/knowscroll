import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { BURST_ENDS_AT } from './birth-curve';
import { CoreBurst } from './core-burst';

const hidden = { includeHiddenElements: true } as const;
const CENTRE = { x: 195, y: 420 };

/** How many drawn shapes (circles, paths, polygons) are in the tree: the picture's cost. */
function shapes(node: unknown): number {
  if (node === null || typeof node !== 'object') return 0;
  if (Array.isArray(node)) return node.reduce((all: number, one) => all + shapes(one), 0);
  const { type, children } = node as { type?: string; children?: unknown };
  return (/^RNSVG(Circle|Path|Polygon)$/.test(type ?? '') ? 1 : 0) + shapes(children);
}

describe('the burst', () => {
  it('is a picture only: no touch, hidden from assistive technology, placed by its centre', async () => {
    await render(<CoreBurst centre={CENTRE} radius={44} t={1.3} />);
    const burst = screen.getByTestId('universe-core-burst', hidden);
    expect(burst.props.pointerEvents).toBe('none');
    expect(burst.props['aria-hidden']).toBe(true);
    expect(burst.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(burst.props.accessibilityElementsHidden).toBe(true);
    const { left, top, width, height } = StyleSheet.flatten(burst.props.style) as Record<
      'left' | 'top' | 'width' | 'height',
      number
    >;
    expect(left + width / 2).toBeCloseTo(CENTRE.x);
    expect(top + height / 2).toBeCloseTo(CENTRE.y);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('draws nothing before it begins and nothing once the last plate has faded', async () => {
    const before = await render(<CoreBurst centre={CENTRE} radius={44} t={-0.1} />);
    expect(screen.queryByTestId('universe-core-burst', hidden)).toBeNull();
    await before.unmount();
    const after = await render(<CoreBurst centre={CENTRE} radius={44} t={BURST_ENDS_AT} />);
    expect(screen.queryByTestId('universe-core-burst', hidden)).toBeNull();
    await after.unmount();
    await render(<CoreBurst centre={CENTRE} radius={44} t={BURST_ENDS_AT - 0.5} />);
    expect(screen.getByTestId('universe-core-burst', hidden)).toBeTruthy();
  });

  it('keeps to about 120 shapes at its busiest and draws the sleeping core, plain, at t = 0', async () => {
    let most = 0;
    for (const t of [0, 0.6, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5, 1.6, 2, 3, 4]) {
      const view = await render(<CoreBurst centre={CENTRE} radius={44} t={t} />);
      most = Math.max(most, shapes(view.toJSON()));
      if (t === 0) expect(shapes(view.toJSON())).toBeLessThan(12);
      await view.unmount();
    }
    expect(most).toBeLessThanOrEqual(125);
    expect(most).toBeGreaterThan(60);
  });
});
