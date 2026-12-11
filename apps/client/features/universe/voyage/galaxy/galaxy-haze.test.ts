import { galaxyShape } from './galaxy-shape';
import { galaxyHaze } from './galaxy-haze';

describe('a galaxy’s glow', () => {
  const haze = galaxyHaze(galaxyShape('Machine learning'), 96);
  const pixel = (column: number, row: number) => haze.data.slice((row * 96 + column) * 4, (row * 96 + column) * 4 + 4);

  it('is brightest and warm at its heart', () => {
    const [red, green, blue, alpha] = pixel(48, 48);
    expect(alpha).toBeGreaterThan(200);
    expect(red).toBeGreaterThan(blue!);
    expect(green).toBeGreaterThan(150);
  });

  it('is nothing at the corners, past the rim', () => {
    expect(Array.from(pixel(0, 0))).toEqual([0, 0, 0, 0]);
    expect(Array.from(pixel(95, 95))).toEqual([0, 0, 0, 0]);
  });

  it('is the same picture every time', () => {
    expect(galaxyHaze(galaxyShape('Machine learning'), 96).data).toEqual(haze.data);
  });
});
