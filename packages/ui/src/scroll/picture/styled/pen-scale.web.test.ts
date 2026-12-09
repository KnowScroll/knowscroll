import { startPen } from './pen';
import { defineStyle } from './styles/style';

/**
 * The pen measures at plate scale (the header of `pen.ts`): while a drawing is made the svg is one CSS px per plate unit,
 * following `finish`, so the boxes the placement reads are the boxes the audit reads. jsdom is enough to see the sizes.
 */
const NS = 'http://www.w3.org/2000/svg';

const start = (): { svg: SVGSVGElement; k: ReturnType<typeof startPen> } => {
  const svg = document.createElementNS(NS, 'svg');
  return { svg, k: startPen(svg, { style: defineStyle({ id: 'ink' }), dark: false, seed: 'scale' }) };
};

describe('the size of the svg while a drawing is made', () => {
  it("is the plate at one px per unit from the start: 360 wide and the pen's first height tall", () => {
    const { svg } = start();
    expect(svg.getAttribute('viewBox')).toBe('0 0 360 300');
    expect(svg.style.width).toBe('360px');
    expect(svg.style.height).toBe('300px');
  });

  it('follows the viewBox when the drawing says how tall it is, clamped to a plate: 220 to 360', () => {
    const { svg, k } = start();
    expect(k.finish(262.4)).toBe(263);
    expect(svg.getAttribute('viewBox')).toBe('0 0 360 263');
    expect(svg.style.width).toBe('360px');
    expect(svg.style.height).toBe('263px');
    k.finish(100);
    expect(svg.style.height).toBe('220px');
    k.finish(900);
    expect(svg.style.height).toBe('360px');
  });
});
