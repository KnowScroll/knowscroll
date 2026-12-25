import { focusRing, space, talkThemes } from '@knowscroll/design-tokens';
import { talkListLook } from './talk-list-look';

function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

describe('the Talk list look', () => {
  it('rings focus in yellow on the sky and cobalt in Daylight, and each ring is 3:1 on its own ground (1.4.11)', () => {
    const sky = talkListLook('sky');
    const daylight = talkListLook('daylight');
    expect(sky.focusTone).toBe('onDark');
    expect(daylight.focusTone).toBe('onLight');
    for (const ground of talkThemes.sky.ground)
      expect(contrast(focusRing[sky.focusTone].color, ground)).toBeGreaterThanOrEqual(3);
    for (const ground of talkThemes.daylight.ground)
      expect(contrast(focusRing[daylight.focusTone].color, ground)).toBeGreaterThanOrEqual(3);
    // The light ring on the sky is what this replaces: it falls under 3:1.
    expect(contrast(focusRing.onLight.color, space.s0)).toBeLessThan(3);
  });

  it('draws text in cream on the sky and ink in Daylight', () => {
    expect(talkListLook('sky').text).toBe(talkThemes.sky.text);
    expect(talkListLook('daylight').text).toBe(talkThemes.daylight.text);
  });
});
