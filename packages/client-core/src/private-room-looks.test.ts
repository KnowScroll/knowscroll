import { describe, expect, it } from 'vitest';
import { ROOM_SWATCHES, RoomKitDraftSchema, type RoomSwatch } from '@knowscroll/contracts';
import { PRIVATE_ROOM_LOOKS, lookOfKit } from './private-room-looks';

function luminance(swatch: RoomSwatch): number {
  const rgb = Number.parseInt(ROOM_SWATCHES[swatch].slice(1), 16);
  const channel = (value: number) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb >> 16) + 0.7152 * channel((rgb >> 8) & 255) + 0.0722 * channel(rgb & 255);
}
const contrast = (first: RoomSwatch, second: RoomSwatch) => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
};

describe('the looks a private room can wear', () => {
  it('offers five, each a kit of the closed vocabulary that the server will accept', () => {
    expect(PRIVATE_ROOM_LOOKS).toHaveLength(5);
    for (const { name, kit } of PRIVATE_ROOM_LOOKS) {
      expect(RoomKitDraftSchema.safeParse(kit).success, name).toBe(true);
      const { ground, accent, ink } = kit.palette;
      // The server's contrast rule (backend `kitProblem`): ink reads as text, an accent as a large mark, no swatch twice.
      expect(ground, name).not.toBe(ink);
      expect(ground, name).not.toBe(accent);
      expect(contrast(ground, ink), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ground, accent), name).toBeGreaterThanOrEqual(3);
    }
  });

  it('names each look differently, and draws each differently', () => {
    expect(new Set(PRIVATE_ROOM_LOOKS.map((look) => look.name)).size).toBe(5);
    expect(new Set(PRIVATE_ROOM_LOOKS.map((look) => JSON.stringify(look.kit.palette))).size).toBe(5);
  });

  it('finds the look a room wears from its kit, and none for a kit it does not know', () => {
    const [first, second] = PRIVATE_ROOM_LOOKS;
    expect(lookOfKit(second!.kit)).toBe(second);
    const other = {
      ...first!.kit,
      palette: { ground: 'soot' as const, accent: 'sun' as const, ink: 'cream' as const },
    };
    expect(lookOfKit(other)).toBeUndefined();
  });
});
