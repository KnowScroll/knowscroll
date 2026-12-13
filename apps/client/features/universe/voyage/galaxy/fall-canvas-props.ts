/** What a fall canvas is given: a function that paints it, and the pixel ratio cap. */
export interface FallCanvasProps {
  /** Paints one frame. The context is scaled to layout points, so `width` and `height` are the screen's. */
  readonly paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  readonly testID: string;
}
