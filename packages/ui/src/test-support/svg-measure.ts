/**
 * Gives jsdom what it lacks for the styled picture drawers: a text measure and boxes. jsdom has no layout, so a drawer
 * that reads `getComputedTextLength` or `getBBox` would see nothing. Here a character is `CHAR` of its font size wide and a
 * line is 1.2 times its font size tall, which is close enough to a hand lettering to test where the drawers put things
 * (padding, wrapping, what is printed) without a browser. What the browser draws is checked in the gallery specs.
 */

/** The width of one character, in font sizes. */
const CHAR = 0.5;
const LINE = 1.2;

const sizeOf = (element: Element): number => parseFloat(element.getAttribute('font-size') ?? '16') || 16;

/** The text a `<text>` element holds, its rows included. */
const wordsOf = (element: Element): string => element.textContent ?? '';

/** Installs the measuring on every svg element for one test file; call it once, at the top. */
export function installSvgMeasure(): void {
  const proto = SVGElement.prototype as unknown as Record<string, unknown>;
  proto.getComputedTextLength = function (this: SVGElement): number {
    return wordsOf(this).length * sizeOf(this) * CHAR;
  };
  proto.getBBox = function (this: SVGElement): { x: number; y: number; width: number; height: number } {
    if (this.tagName.toLowerCase() === 'text') {
      const size = sizeOf(this);
      const rows = this.querySelectorAll('tspan');
      const lines = rows.length > 0 ? [...rows].map(wordsOf) : [wordsOf(this)];
      const width = Math.max(...lines.map((line) => line.length)) * size * CHAR;
      const x = parseFloat(this.getAttribute('x') ?? '0');
      const y = parseFloat(this.getAttribute('y') ?? '0');
      const anchor = this.getAttribute('text-anchor');
      const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
      return { x: left, y: y - size * 0.9, width, height: lines.length * size * LINE };
    }
    const numbers = (this.getAttribute('d') ?? '').match(/-?\d+(?:\.\d+)?/gu)?.map(Number) ?? [];
    const xs = numbers.filter((_, index) => index % 2 === 0);
    const ys = numbers.filter((_, index) => index % 2 === 1);
    if (xs.length === 0 || ys.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  };
  proto.getTotalLength = (): number => 100;
  proto.getPointAtLength = (): { x: number; y: number } => ({ x: 0, y: 0 });
}
