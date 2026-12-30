import { LETTER_BORDER, type Pen, type Rgb, type SpriteBox, type TextStyle } from './pen.js';

const short = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};
const safe = (words: string): string => words.replace(/[&<>"']/gu, (letter) => `&#${letter.charCodeAt(0)};`);

/** The end of an arc, for the paths of SVG, which know arcs only by where they end. */
const onCircle = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  turn: number,
  angle: number,
): readonly [number, number] => {
  const ax = Math.cos(angle) * rx;
  const ay = Math.sin(angle) * ry;
  return [x + ax * Math.cos(turn) - ay * Math.sin(turn), y + ax * Math.sin(turn) + ay * Math.cos(turn)];
};

/**
 * Writes a drawing as SVG. It is for the places without a canvas: Android, a picture for a shared link, and the stills that the server
 * looks at before it releases a Scroll. The same drawing gives the same text every time.
 */
export class SvgPen implements Pen {
  private readonly body: string[] = [];
  private readonly defs: string[] = [];
  private readonly sprites = new Map<string, string>();
  /** How many groups each `save` has to close. */
  private readonly open: number[] = [0];
  private readonly fades: number[] = [1];
  private path = '';
  private names = 0;

  constructor(private readonly fonts: { readonly display: string; readonly text: string }) {}

  /** The whole picture. `width` and `height` are stage units; the ground is `above` units under the top. */
  toString(width: number, height: number, above: number): string {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${short(-above)} ${short(width)} ${short(height)}">` +
      `<defs>${this.defs.join('')}</defs>${this.body.join('')}${'</g>'.repeat(this.openGroups())}</svg>`
    );
  }
  private openGroups(): number {
    return this.open.reduce((total, groups) => total + groups, 0);
  }
  private group(attributes: string): void {
    this.body.push(`<g ${attributes}>`);
    this.open[this.open.length - 1] = (this.open.at(-1) ?? 0) + 1;
  }
  private name(): string {
    this.names += 1;
    return `s${this.names}`;
  }

  save(): void {
    this.open.push(0);
    this.fades.push(this.fades.at(-1) ?? 1);
  }
  restore(): void {
    if (this.open.length === 1) throw new Error('restore without save');
    this.body.push('</g>'.repeat(this.open.pop() ?? 0));
    this.fades.pop();
  }
  translate(x: number, y: number): void {
    this.group(`transform="translate(${short(x)} ${short(y)})"`);
  }
  scale(x: number, y = x): void {
    this.group(`transform="scale(${Math.round(x * 1e4) / 1e4} ${Math.round(y * 1e4) / 1e4})"`);
  }
  rotate(radians: number): void {
    this.group(`transform="rotate(${short((radians * 180) / Math.PI)})"`);
  }
  fade(alpha: number): void {
    this.fades[this.fades.length - 1] = (this.fades.at(-1) ?? 1) * Math.min(1, Math.max(0, alpha));
  }
  private opacity(): string {
    const alpha = this.fades.at(-1) ?? 1;
    return alpha >= 0.999 ? '' : ` opacity="${short(alpha)}"`;
  }

  beginPath(): void {
    this.path = '';
  }
  moveTo(x: number, y: number): void {
    this.path += `M${short(x)} ${short(y)}`;
  }
  lineTo(x: number, y: number): void {
    this.path += `${this.path === '' ? 'M' : 'L'}${short(x)} ${short(y)}`;
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.path += `Q${short(cx)} ${short(cy)} ${short(x)} ${short(y)}`;
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void {
    this.path += `C${short(ax)} ${short(ay)} ${short(bx)} ${short(by)} ${short(x)} ${short(y)}`;
  }
  arc(x: number, y: number, radius: number, from: number, to: number, reversed = false): void {
    this.turn(x, y, radius, radius, 0, from, to, reversed);
  }
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number): void {
    this.turn(x, y, rx, ry, turn, from, to, false);
  }
  private turn(
    x: number,
    y: number,
    rx: number,
    ry: number,
    tilt: number,
    from: number,
    to: number,
    reversed: boolean,
  ): void {
    const whole = Math.PI * 2;
    let sweep = reversed ? from - to : to - from;
    sweep = Math.abs(sweep) >= whole ? whole : ((sweep % whole) + whole) % whole;
    const direction = reversed ? -1 : 1;
    this.lineTo(...onCircle(x, y, rx, ry, tilt, from));
    // Two halves, because one arc command cannot go all the way round.
    for (const share of [0.5, 1]) {
      const [endX, endY] = onCircle(x, y, rx, ry, tilt, from + direction * sweep * share);
      this.path += `A${short(rx)} ${short(ry)} ${short((tilt * 180) / Math.PI)} 0 ${reversed ? 0 : 1} ${short(endX)} ${short(endY)}`;
    }
  }
  rect(x: number, y: number, width: number, height: number): void {
    this.path += `M${short(x)} ${short(y)}h${short(width)}v${short(height)}h${short(-width)}Z`;
  }
  closePath(): void {
    this.path += 'Z';
  }
  fill(colour: string): void {
    if (this.path !== '') this.body.push(`<path d="${this.path}" fill="${colour}"${this.opacity()}/>`);
  }
  stroke(colour: string, width: number, dash?: readonly number[]): void {
    if (this.path === '') return;
    const dashes = dash === undefined || dash.length === 0 ? '' : ` stroke-dasharray="${dash.map(short).join(' ')}"`;
    this.body.push(
      `<path d="${this.path}" fill="none" stroke="${colour}" stroke-width="${short(width)}" stroke-linecap="round" stroke-linejoin="round"${dashes}${this.opacity()}/>`,
    );
  }
  clip(): void {
    const name = this.name();
    this.defs.push(`<clipPath id="${name}"><path d="${this.path}"/></clipPath>`);
    this.group(`clip-path="url(#${name})"`);
  }

  glow(x: number, y: number, radius: number, colour: Rgb, alpha: number): void {
    const name = this.name();
    const stop = (offset: number, strength: number): string =>
      `<stop offset="${offset}" stop-color="rgb(${colour.join(',')})" stop-opacity="${short(strength)}"/>`;
    this.defs.push(
      `<radialGradient id="${name}">${stop(0, alpha)}${stop(0.45, alpha * 0.35)}${stop(1, 0)}</radialGradient>`,
    );
    this.body.push(
      `<circle cx="${short(x)}" cy="${short(y)}" r="${short(radius)}" fill="url(#${name})"${this.opacity()}/>`,
    );
  }
  haze(x: number, y: number, width: number, height: number, colour: Rgb, alpha: number): void {
    const name = this.name();
    const stop = (offset: number, strength: number): string =>
      `<stop offset="${offset}" stop-color="rgb(${colour.join(',')})" stop-opacity="${short(strength)}"/>`;
    this.defs.push(
      `<linearGradient id="${name}" x1="0" y1="0" x2="0" y2="1">${stop(0, Math.max(0, -alpha))}${stop(1, Math.max(0, alpha))}</linearGradient>`,
    );
    this.body.push(
      `<rect x="${short(x)}" y="${short(y)}" width="${short(width)}" height="${short(height)}" fill="url(#${name})"${this.opacity()}/>`,
    );
  }

  text(words: string, x: number, y: number, style: TextStyle): void {
    const anchor = { left: 'start', center: 'middle', right: 'end' }[style.align];
    const outline =
      style.outline === undefined
        ? ''
        : ` stroke="${style.outline}" stroke-width="${short(style.size * LETTER_BORDER * 2)}" stroke-linejoin="round" paint-order="stroke"`;
    this.body.push(
      `<text x="${short(x)}" y="${short(y)}" font-family="${safe(this.fonts[style.face])}" font-weight="${style.face === 'display' ? 800 : 600}" font-size="${short(style.size)}" text-anchor="${anchor}" fill="${style.colour}"${outline}${this.opacity()}>${safe(words)}</text>`,
    );
  }

  /** A drawing that is used twice is written once. */
  sprite(key: string, _box: SpriteBox, _detail: number, draw: (pen: Pen) => void): void {
    let name = this.sprites.get(key);
    if (name === undefined) {
      name = this.name();
      this.sprites.set(key, name);
      const sheet = new SvgPen(this.fonts);
      sheet.names = this.names;
      draw(sheet);
      this.names = sheet.names;
      this.defs.push(...sheet.defs, `<g id="${name}">${sheet.body.join('')}${'</g>'.repeat(sheet.openGroups())}</g>`);
    }
    this.body.push(`<use href="#${name}"${this.opacity()}/>`);
  }
}
