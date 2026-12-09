import { catmull, handPen, reached } from './pen';
import { hash, rng } from './util';

/**
 * The pen is a port of the prototype's `kit.js`: the same seed draws the same paths. The expected values were made by
 * running the prototype's own `KIT.pen`, `KIT.hash` and `KIT.rng` (round 6, `tmp/step7/looks6/kit.js`) with the calls
 * below, in this order on one pen (each call advances the seeded generator), so a change that drifts from the prototype
 * fails here before it changes how a picture looks.
 */
const golden = {
  hash: 2543135642,
  rng: [0.9498909888789058, 0.07608804851770401, 0.026259300531819463],
  line: 'M10.2 19.7Q105.1 28.6 199.1 40.7',
  rect: 'M120.6 10.3C127.3 10.7 125.6 11.5 127.2 12.8C128.8 14.2 129.8 13.8 130.1 18.5C130.5 23.1 129.9 35.9 129.5 40.7C129 45.5 128.7 45.5 127.3 47.2C126 48.8 128.2 50.2 121.4 50.7C114.7 51.2 98.4 50.5 87 50.4C75.7 50.4 64.7 50.4 53.3 50.4C41.9 50.3 25.3 50.7 18.6 50.2C11.9 49.7 14.5 48.7 13.1 47.3C11.7 45.9 10.8 46.3 10.3 41.6C9.8 36.9 9.6 23.8 10 18.9C10.4 14 11.1 13.6 12.6 12.1C14 10.5 12.2 9.8 18.9 9.4C25.7 8.9 41.8 9.2 53 9.4C64.3 9.5 75.3 10.2 86.6 10.4C97.9 10.5 113.8 9.9 120.6 10.3Z',
  circle:
    'M86.6 95.2C87.5 93 89.1 90.8 90.9 89.3C92.7 87.7 95.1 86.3 97.4 86C99.7 85.6 102.4 86.2 104.6 87C106.9 87.8 109.2 89 110.8 90.8C112.4 92.5 113.8 95.1 114.2 97.4C114.5 99.7 113.9 102.4 113.1 104.7C112.3 106.9 110.9 109.2 109.2 110.8C107.4 112.3 104.9 113.4 102.5 113.9C100.2 114.3 97.4 114.3 95.2 113.5C93 112.8 90.9 110.9 89.3 109.1C87.8 107.2 86.3 104.9 85.8 102.6C85.4 100.3 85.8 97.5 86.6 95.2Z',
  arc: 'M160 100C159.9 102.3 160.4 109.3 159.3 113.7C158.3 118.1 156.1 122.4 153.8 126.3C151.4 130.1 148 133.1 145.2 136.7C142.4 140.3 140.5 144.9 137.1 147.6C133.7 150.4 128.9 151.3 124.8 153.4C120.7 155.5 117 159.5 112.7 160.4C108.4 161.4 103.4 159.5 98.8 159.2C94.2 158.9 89.5 159.7 85.2 158.6C80.8 157.6 76.5 155.4 72.7 153.1C68.9 150.7 65.8 147.4 62.3 144.5C58.9 141.7 53.7 137.3 51.9 135.9',
  curve: 'M0 0C6.7 3.3 26.7 19.1 39.9 19.9C53.2 20.8 66.3 1.6 79.7 4.9C93 8.3 113.3 34.2 120 40',
  blob: 'M27 63.9C22.3 60.5 17.1 55.1 17.2 50.8C17.4 46.6 23.3 41.7 27.8 38.5C32.3 35.3 38.3 32.4 44.1 31.7C49.9 31 57.2 32.4 62.4 34.3C67.6 36.2 73 39.5 75.5 43.1C78 46.7 79.2 52.1 77.4 55.9C75.6 59.6 70 63 64.7 65.6C59.4 68.1 51.9 71.4 45.6 71.1C39.4 70.9 31.7 67.3 27 63.9Z',
  poly: 'M0.1 -0.4C4.4 -2.9 16.8 0.1 25.1 0.2C33.3 0.2 45.7 -2.6 49.8 -0.1C53.9 2.3 49.7 9.8 49.7 14.9C49.7 20 53.9 27.7 49.7 30.2C45.6 32.7 33.2 29.9 24.9 29.9C16.7 29.9 4.4 32.7 0.2 30.2C-4 27.7 -0.3 20.1 -0.3 15C-0.3 9.9 -4.1 2.1 0.1 -0.4Z',
  arrow: {
    shaft: 'M10 10C18.4 13.4 43.6 30.3 60.3 30.6C76.9 30.9 101.7 15.1 110 12',
    head: 'M104.7 17.5L110 12L101.6 10.6',
    angle: -0.3455555805817121,
  },
  ellipse:
    'M119.9 101.5C121.9 97.6 125.4 95 128 91.6C130.6 88.3 132.7 84.5 135.3 81.3C138 78.1 140.7 74.6 143.8 72.2C146.9 69.9 150.7 68.8 154.1 67.2C157.6 65.6 160.9 63.6 164.4 62.5C168 61.4 171.6 61.1 175.3 60.6C178.9 60.1 182.6 59.2 186.3 59.4C190 59.6 193.8 60.4 197.2 61.8C200.7 63.3 203.8 66.3 207.2 68.1C210.6 69.9 214.7 70.2 217.7 72.7C220.8 75.1 223.1 79.3 225.7 82.7C228.2 86.1 230.6 89.6 232.9 93.2C235.1 96.8 237 100.7 239.1 104.5C241.3 108.3 243.9 111.9 245.6 116.1C247.2 120.3 248.1 125.1 248.9 129.7C249.8 134.3 250.3 139.1 250.5 143.8C250.7 148.6 250.4 153.3 250 158.1C249.7 162.8 249.3 167.5 248.4 172.1C247.5 176.7 246.1 181.1 244.5 185.4C242.9 189.6 240.9 193.5 238.9 197.6C237 201.6 235.3 205.8 233 209.5C230.8 213.2 228.4 217 225.5 220C222.6 222.9 219.1 224.7 215.9 227.1C212.7 229.5 209.7 232.6 206.3 234.2C202.9 235.9 199.1 236 195.5 237C191.9 238 188.4 239.5 184.8 240.2C181.1 240.8 177.4 241.1 173.7 240.8C170 240.6 166.2 239.9 162.7 238.5C159.2 237.1 155.9 234.6 152.6 232.4C149.4 230.2 146.3 227.8 143.2 225.4C140 223 136.7 221 133.8 218.1C130.9 215.2 128.3 211.8 125.9 208.2C123.5 204.6 121.2 200.7 119.4 196.6C117.7 192.5 116.8 187.8 115.4 183.4C114 179 112 174.8 111.2 170.2C110.4 165.7 110.8 160.8 110.5 156.1C110.2 151.4 109.2 146.6 109.4 141.9C109.6 137.2 110.6 132.4 111.7 127.9C112.8 123.4 114.6 119.3 115.9 114.8C117.3 110.4 117.9 105.4 119.9 101.5Z',
} as const;

describe('the seeded pen', () => {
  it('hashes and generates random numbers as the prototype does', () => {
    expect(hash('p1:ring')).toBe(golden.hash);
    const random = rng('seed');
    expect([random(), random(), random()]).toEqual(golden.rng);
  });

  it('draws every kind of path as the prototype does', () => {
    const p = handPen('p1:ring', 1.5);
    expect(p.line(10, 20, 200, 40)).toBe(golden.line);
    expect(p.rect(10, 10, 120, 40, 9, 0.8)).toBe(golden.rect);
    expect(p.circle(100, 100, 14, 0.8)).toBe(golden.circle);
    expect(p.arc(100, 100, 60, 0, 2.5)).toBe(golden.arc);
    expect(
      p.curve(
        [
          [0, 0],
          [40, 20],
          [80, 5],
          [120, 40],
        ],
        0.5,
      ),
    ).toBe(golden.curve);
    expect(p.blob(50, 50, 30, 20)).toBe(golden.blob);
    expect(
      p.poly(
        [
          [0, 0],
          [50, 0],
          [50, 30],
          [0, 30],
        ],
        true,
        0.4,
      ),
    ).toBe(golden.poly);
    expect(
      p.arrow(
        [
          [10, 10],
          [60, 30],
          [110, 12],
        ],
        { head: 8 },
      ),
    ).toEqual(golden.arrow);
    expect(p.ellipse(180, 150, 70, 90, 0.6)).toBe(golden.ellipse);
  });

  it('draws the same picture for the same seed and another for another seed', () => {
    expect(handPen('a', 1).circle(10, 10, 5)).toBe(handPen('a', 1).circle(10, 10, 5));
    expect(handPen('a', 1).circle(10, 10, 5)).not.toBe(handPen('b', 1).circle(10, 10, 5));
  });

  it('does not wobble at wobble 0 (the Ink style): the same lines whatever the seed', () => {
    expect(handPen('a', 0).line(0, 0, 100, 0)).toBe(handPen('z', 0).line(0, 0, 100, 0));
    expect(handPen('a', 0).rect(0, 0, 100, 40)).toBe(handPen('z', 0).rect(0, 0, 100, 40));
  });
});

describe('catmull', () => {
  it('is empty for fewer than two points, and Z closes a closed path only', () => {
    expect(catmull([[0, 0]], false)).toBe('');
    expect(
      catmull(
        [
          [0, 0],
          [10, 0],
          [10, 10],
        ],
        true,
      ).endsWith('Z'),
    ).toBe(true);
    expect(
      catmull(
        [
          [0, 0],
          [10, 0],
          [10, 10],
        ],
        false,
      ).endsWith('Z'),
    ).toBe(false);
  });
});

describe('reached', () => {
  it('shows every item when the state counts none, and moves between two counts', () => {
    expect(reached(null, 5)).toBe(5);
    expect(reached({}, 5)).toBe(5);
    expect(reached({ upTo: 2 }, 5)).toBe(2);
    expect(reached({ upTo: 2, upToNext: 4, t: 0 }, 5)).toBe(2);
    expect(reached({ upTo: 2, upToNext: 4, t: 1 }, 5)).toBe(4);
    expect(reached({ upTo: 2, upToNext: 4, t: 1, reduced: true }, 5)).toBe(2);
  });
});
