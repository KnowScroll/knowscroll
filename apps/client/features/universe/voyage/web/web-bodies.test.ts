import type { BuiltSpace } from '../../space/scene/build-scene';
import { drawBodies, NO_SYSTEM } from './web-bodies';

/** A space that notes how each place and the far field were drawn. */
function spaceOf() {
  const grown = new Map<string, number>();
  const far: number[] = [];
  const shown: (string | null)[] = [];
  const space = {
    places: { ids: ['near', 'far'] },
    anchors: [],
    grow: (id: string, scale: number) => (grown.set(id, scale), id === 'near' ? 'drawn' : 'far'),
    scaleFar: (scale: number) => void far.push(scale),
    showOnly: (id: string | null) => void shown.push(id),
  } as unknown as BuiltSpace;
  return { space, grown, far, shown };
}

describe('the stars’ bodies shrinking away toward the web', () => {
  it('draws the suns and the far field’s points at the same share, so none stands full size beside a shrinking one', () => {
    const { space, grown, far } = spaceOf();
    drawBodies(space, 0.4);
    expect(grown.get('near')).toBe(0.4);
    expect(far).toEqual([0.4]);
  });

  it('puts everything back at a share of 1', () => {
    const { space, grown, far } = spaceOf();
    drawBodies(space, 0.4);
    drawBodies(space, 1);
    expect(grown.get('near')).toBe(1);
    expect(far.at(-1)).toBe(1);
  });

  it('draws nothing once they are gone, the far field included', () => {
    const { space, grown, shown } = spaceOf();
    drawBodies(space, 0);
    expect(shown).toEqual([NO_SYSTEM]);
    expect(grown.size).toBe(0);
  });
});
