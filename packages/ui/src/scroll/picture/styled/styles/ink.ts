import { clamp } from '../util';
import type { Palette, PictureStyle } from '../types';
import { FONT_SERIF, basePalette, defineStyle } from './style';

/**
 * "Ink" (round 4's look A, kept as its own style in round 6, #895). After Ralph Ammer: clean solid ink shapes on paper,
 * lots of air, a pale dotted ground, exactly one accent colour for what the paragraph is about, dotted ghost outlines for
 * what is not reached yet, serif labels beside the shape they name. The highlight is a thin accent underline, not a marker.
 */
export const ink: PictureStyle = defineStyle({
  id: 'ink',
  name: 'Ink',
  short: 'Ink',
  blurb:
    'After Ralph Ammer: clean solid ink on paper with a dotted ground, one accent colour for the piece the paragraph is about, dotted outlines for what is still to come, serif words beside the shapes.',
  suits: ['ideas', 'society', 'economics', 'history', 'machine learning'],
  font: { hand: FONT_SERIF, serif: FONT_SERIF },
  fonts: ['Source Serif 4'],
  fontLoad: ['16px "Source Serif 4"', '600 16px "Source Serif 4"'],
  wobble: 0,
  accent: 'blue',
  accents: ['blue', 'red'],
  palette: (dark, accent): Palette => ({
    ...basePalette(dark, accent),
    ...(dark ? { dot: '#2A261C', well: '#26221A' } : { dot: '#E7DEC5', well: '#EDE6D0' }),
  }),
  halo: 3.2,
  part: (pal, _o, c) => ({ ghost: { stroke: pal.pencil, width: c.line ? 2.4 : 2.2, dash: '0.1 6', opacity: 1 } }),
  // The highlight: a thin accent line under the label, drawn left to right.
  swipe(k, box, o) {
    const y = box.y + box.height * 0.96;
    const x0 = box.x - 1;
    const x1 = box.x + box.width + 1;
    const line = k.el(
      'path',
      {
        d: `M${x0.toFixed(1)} ${y.toFixed(1)}L${x1.toFixed(1)} ${y.toFixed(1)}`,
        fill: 'none',
        stroke: o.color ?? k.pal.acc,
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        pathLength: 1,
        'stroke-dasharray': '1 1',
        'stroke-dashoffset': 1,
        'data-swipe': '1',
      },
      k.layer(o.layer ?? 'back'),
    );
    let last = -1;
    return {
      el: line,
      set(value) {
        const v = clamp(value);
        if (Math.abs(v - last) < 1e-3) return;
        last = v;
        line.setAttribute('stroke-dashoffset', (1 - v).toFixed(3));
      },
    };
  },
});
