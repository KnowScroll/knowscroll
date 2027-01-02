/** The size a JPEG says it has in its frame header, or `undefined` when the bytes are no whole JPEG. */
export function jpegSize(bytes: Buffer): { readonly width: number; readonly height: number } | undefined {
  const whole = bytes.length > 4 && bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
  if (!whole) return undefined;
  for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes[at + 1] ?? 0;
    // C0 to C2 are the frames a browser writes and every app reads.
    if (marker >= 0xc0 && marker <= 0xc2)
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
  }
  return undefined;
}
