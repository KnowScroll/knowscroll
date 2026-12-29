import { describe, expect, it } from 'vitest';
import { jpegSize } from './jpeg-size.js';

const START = [0xff, 0xd8];
const END = [0xff, 0xd9];
/** A segment of six bytes that says nothing of the size, and a frame of 1200 by 630. */
const OTHER = [0xff, 0xe0, 0x00, 0x06, 1, 2, 3, 4];
const FRAME = [0xff, 0xc0, 0x00, 0x0b, 8, 0x02, 0x76, 0x04, 0xb0, 1, 0, 0, 0];
const sizeOf = (...parts: readonly (readonly number[])[]) => jpegSize(Buffer.from(parts.flat()));

describe('the size a JPEG says it has', () => {
  it('is read from its frame, behind what comes before it', () => {
    expect(sizeOf(START, FRAME, END)).toEqual({ width: 1200, height: 630 });
    expect(sizeOf(START, OTHER, OTHER, FRAME, END)).toEqual({ width: 1200, height: 630 });
  });

  it('is unknown for anything that is cut off, has no frame or is no JPEG', () => {
    expect(sizeOf(START, FRAME)).toBeUndefined();
    expect(sizeOf(START, OTHER, END)).toBeUndefined();
    expect(sizeOf(START, FRAME.slice(0, 6), END)).toBeUndefined();
    expect(jpegSize(Buffer.from('no picture'))).toBeUndefined();
    expect(jpegSize(Buffer.alloc(0))).toBeUndefined();
  });
});
