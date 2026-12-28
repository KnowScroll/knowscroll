/** What the picture shows now. */
export interface PictureView {
  readonly position: number;
  /** How far it has gone from the first share to the second, 0 to 1. */
  readonly share: number;
  /** The ground line, in pixels from the top of the screen. */
  readonly ground: number;
  /** Seconds since the Scroll was opened. It stays 0 for a reader who wants still pictures. */
  readonly time: number;
}

/** What a drawn picture lets its reader do. */
export interface PictureHandle {
  readonly draw: (view: PictureView) => void;
}
