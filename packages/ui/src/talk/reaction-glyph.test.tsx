import { screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { renderOn } from '../test-support/render';
import { ReactionGlyph } from './reaction-glyph';
import { REACTION_KINDS } from './reaction-kinds';

type Drawn = { readonly type: string; readonly props: Record<string, unknown>; readonly children: unknown };

/** Every host element of the screen, outermost first. */
function drawn(): Drawn[] {
  const found: Drawn[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== 'object' || node === null) return;
    found.push(node as Drawn);
    walk((node as Drawn).children);
  };
  walk(screen.toJSON());
  return found;
}

const gradients = () => drawn().filter((node) => node.type === 'RNSVGRadialGradient');
/** The gradients the shapes ask for by name. */
const asked = () =>
  drawn().flatMap((node) => {
    const fill = node.props.fill as { readonly brushRef?: string } | undefined;
    return typeof fill?.brushRef === 'string' ? [fill.brushRef] : [];
  });

describe('ReactionGlyph', () => {
  it.each(REACTION_KINDS)('draws %s as a glossy drawing at every size it is used at', async (kind) => {
    for (const size of [16, 24, 44]) {
      const { unmount } = await renderOn(<ReactionGlyph kind={kind} size={size} />);
      const [svg] = drawn().filter((node) => node.type === 'RNSVGSvgView');
      expect(svg?.props).toMatchObject({ bbWidth: size, bbHeight: size, vbWidth: 48, vbHeight: 48 });
      expect(gradients().length).toBeGreaterThan(0);
      await unmount();
    }
  });

  it('keeps each drawing to its own colours when the same reaction is on a page twice', async () => {
    await renderOn(
      <View>
        <ReactionGlyph kind="mind_blown" />
        <ReactionGlyph kind="mind_blown" />
      </View>,
    );
    const names = gradients().map((node) => String(node.props.name));
    expect(names).toHaveLength(4);
    expect(new Set(names).size).toBe(4);
    expect([...asked()].sort()).toEqual([...names].sort());
    // A web address fragment ends at a space, a bracket or a colon in some browsers.
    for (const name of names) expect(name).toMatch(/^[\w-]+$/);
  });

  it('is never read out: the control that holds it carries the name', async () => {
    await renderOn(<ReactionGlyph kind="heart" />);
    const [box] = drawn();
    expect(box?.props).toMatchObject({ accessible: false, importantForAccessibility: 'no-hide-descendants' });
  });
});
