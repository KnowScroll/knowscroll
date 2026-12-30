import type { Pen, Rgb, SpriteBox, TextStyle } from './pen.js';

/** The canvas calls the pen needs. A `CanvasRenderingContext2D` has them all, and so does an offscreen one. */
export type Canvas2D = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'translate'
  | 'scale'
  | 'rotate'
  | 'globalAlpha'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'quadraticCurveTo'
  | 'bezierCurveTo'
  | 'arc'
  | 'ellipse'
  | 'rect'
  | 'closePath'
  | 'fill'
  | 'stroke'
  | 'clip'
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
  | 'setLineDash'
  | 'createRadialGradient'
  | 'createLinearGradient'
  | 'fillRect'
  | 'fillText'
  | 'strokeText'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'drawImage'
  | 'imageSmoothingQuality'
>;

export interface Sheet {
  readonly context: Canvas2D;
  readonly image: CanvasImageSource;
}

/** What the page gives the pen: new sheets to draw sprites on, and the names of its two typefaces. */
export interface CanvasTools {
  readonly sheet: (width: number, height: number) => Sheet;
  readonly fonts: { readonly display: string; readonly text: string };
}

interface Sprite {
  readonly image: CanvasImageSource;
  readonly detail: number;
  usedAt: number;
}

/** A sheet larger than this is not worth its memory: 2,048 by 2,048 device pixels. */
const LARGEST_SHEET = 2048;
/** How far the border around letters reaches, in parts of their size. */
const EDGE = 0.15;
/**
 * From this size on the border is made of copies of the letters. A browser draws the outline of very large letters on a slow way of its own:
 * the first frame with a number took 50 ms on a slow phone. A copy of a filled letter costs nothing.
 */
const LARGE_LETTERS = 50;
/** The outer ring is the border; the inner one closes the gap that a thin part of a letter leaves. */
const RINGS = [
  { copies: 32, reach: EDGE },
  { copies: 6, reach: EDGE / 2 },
] as const;
/** Sprites that no frame has used for this many frames are let go. */
const KEEP_FRAMES = 240;

/** The drawings that were made once and are copied after that. One cache serves one canvas. */
export class SpriteCache {
  private readonly sprites = new Map<string, Sprite>();
  private frame = 0;

  /** `pixels` is the number of device pixels in one stage unit. */
  constructor(
    private readonly tools: CanvasTools,
    private readonly pixels: number,
  ) {}

  nextFrame(): void {
    this.frame += 1;
    if (this.frame % KEEP_FRAMES !== 0) return;
    for (const [key, sprite] of this.sprites) if (this.frame - sprite.usedAt > KEEP_FRAMES) this.sprites.delete(key);
  }

  get size(): number {
    return this.sprites.size;
  }

  find(key: string, box: SpriteBox, detail: number, draw: (pen: Pen) => void): Sprite {
    const known = this.sprites.get(key);
    // A sprite is drawn again only when it is seen much larger than before: 1.4 times is not visible, twice is.
    if (known !== undefined && known.detail * 1.4 >= detail) {
      known.usedAt = this.frame;
      return known;
    }
    const wanted = this.pixels * detail;
    const scale = Math.min(wanted, LARGEST_SHEET / box.width, LARGEST_SHEET / box.height);
    const { context, image } = this.tools.sheet(Math.ceil(box.width * scale), Math.ceil(box.height * scale));
    context.scale(scale, scale);
    context.translate(-box.left, -box.top);
    draw(new CanvasPen(context, this, this.tools.fonts));
    const sprite = { image, detail, usedAt: this.frame };
    this.sprites.set(key, sprite);
    return sprite;
  }
}

const rgba = ([red, green, blue]: Rgb, alpha: number): string => `rgba(${red},${green},${blue},${alpha})`;

/** Draws on a canvas. */
export class CanvasPen implements Pen {
  constructor(
    private readonly canvas: Canvas2D,
    private readonly sprites: SpriteCache,
    private readonly fonts: CanvasTools['fonts'],
  ) {
    canvas.lineCap = 'round';
    canvas.lineJoin = 'round';
  }

  save(): void {
    this.canvas.save();
  }
  restore(): void {
    this.canvas.restore();
  }
  translate(x: number, y: number): void {
    this.canvas.translate(x, y);
  }
  scale(x: number, y = x): void {
    this.canvas.scale(x, y);
  }
  rotate(radians: number): void {
    this.canvas.rotate(radians);
  }
  fade(alpha: number): void {
    this.canvas.globalAlpha *= Math.min(1, Math.max(0, alpha));
  }

  beginPath(): void {
    this.canvas.beginPath();
  }
  moveTo(x: number, y: number): void {
    this.canvas.moveTo(x, y);
  }
  lineTo(x: number, y: number): void {
    this.canvas.lineTo(x, y);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.canvas.quadraticCurveTo(cx, cy, x, y);
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void {
    this.canvas.bezierCurveTo(ax, ay, bx, by, x, y);
  }
  arc(x: number, y: number, radius: number, from: number, to: number, reversed = false): void {
    this.canvas.arc(x, y, Math.max(0, radius), from, to, reversed);
  }
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number): void {
    this.canvas.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, from, to);
  }
  rect(x: number, y: number, width: number, height: number): void {
    this.canvas.rect(x, y, width, height);
  }
  closePath(): void {
    this.canvas.closePath();
  }
  fill(colour: string): void {
    this.canvas.fillStyle = colour;
    this.canvas.fill();
  }
  stroke(colour: string, width: number, dash: readonly number[] = []): void {
    this.canvas.strokeStyle = colour;
    this.canvas.lineWidth = width;
    this.canvas.setLineDash([...dash]);
    this.canvas.stroke();
  }
  clip(): void {
    this.canvas.clip();
  }

  glow(x: number, y: number, radius: number, colour: Rgb, alpha: number): void {
    const light = this.canvas.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, rgba(colour, alpha));
    light.addColorStop(0.45, rgba(colour, alpha * 0.35));
    light.addColorStop(1, rgba(colour, 0));
    this.canvas.fillStyle = light;
    this.canvas.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  haze(x: number, y: number, width: number, height: number, colour: Rgb, alpha: number): void {
    const band = this.canvas.createLinearGradient(0, y, 0, y + height);
    band.addColorStop(0, rgba(colour, Math.max(0, -alpha)));
    band.addColorStop(1, rgba(colour, Math.max(0, alpha)));
    this.canvas.fillStyle = band;
    this.canvas.fillRect(x, y, width, height);
  }

  text(words: string, x: number, y: number, style: TextStyle): void {
    this.canvas.font = `${style.face === 'display' ? 800 : 600} ${style.size}px ${this.fonts[style.face]}`;
    this.canvas.textAlign = style.align;
    this.canvas.textBaseline = 'alphabetic';
    if (style.outline !== undefined) this.edge(words, x, y, style.size, style.outline);
    this.canvas.fillStyle = style.colour;
    this.canvas.fillText(words, x, y);
  }

  /** A border of this colour around the letters, which are drawn over it afterwards. */
  private edge(words: string, x: number, y: number, size: number, colour: string): void {
    if (size < LARGE_LETTERS) {
      this.canvas.strokeStyle = colour;
      this.canvas.lineWidth = size * EDGE * 2;
      this.canvas.setLineDash([]);
      this.canvas.strokeText(words, x, y);
      return;
    }
    const alpha = this.canvas.globalAlpha;
    // The copies lie over each other, so while the letters fade in the border has to be fainter than they are, or it would come first.
    this.canvas.globalAlpha = alpha * alpha;
    this.canvas.fillStyle = colour;
    for (const { copies, reach } of RINGS)
      for (let copy = 0; copy < copies; copy += 1) {
        const turn = (copy / copies) * Math.PI * 2;
        this.canvas.fillText(words, x + Math.cos(turn) * size * reach, y + Math.sin(turn) * size * reach);
      }
    this.canvas.globalAlpha = alpha;
  }

  sprite(key: string, box: SpriteBox, detail: number, draw: (pen: Pen) => void): void {
    const { image } = this.sprites.find(key, box, detail, draw);
    this.canvas.drawImage(image, box.left, box.top, box.width, box.height);
  }
}
