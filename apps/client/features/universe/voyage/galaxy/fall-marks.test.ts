import {
  diveDark,
  edgeShip,
  fallCaptions,
  fallRings,
  fallSmear,
  fallStreaks,
  fallVignette,
  fallAnnouncement,
  fallWords,
  plungeFadeIn,
  pullShips,
  shipSize,
  reddened,
  STREAKS,
} from './fall-marks';
import type { FallMoment } from './fall-run';

const moment = (step: FallMoment['step'], q: number, seconds = q): FallMoment => ({ step, seconds, q });

describe('what the fall writes', () => {
  it('writes the two captions of the flight in at their own times, each rising and falling by a sine', () => {
    expect(fallCaptions(moment('in', 0.05), 'Machine learning')).toEqual([]);
    const early = fallCaptions(moment('in', 0.4), 'Machine learning');
    expect(early.map((caption) => caption.text)).toEqual([
      'Time slows for you.',
      'Out there, Machine learning turns faster.',
    ]);
    const mid = fallCaptions(moment('in', 0.52), 'Machine learning');
    expect(mid[0]!.alpha).toBeCloseTo(Math.sin(Math.PI * 0.5), 1);
    expect(fallCaptions(moment('in', 0.95), 'X')).toEqual([]);
    expect(fallCaptions(moment('in', 0.4), 'X')[1]!.place).toEqual({ of: 'screen', heightShare: 0.75, px: 17 });
  });

  it('writes "The event horizon" and then "Nothing that crosses it comes back." under the hole at the edge', () => {
    expect(fallCaptions(moment('edge', 0, 0.2), 'X')).toEqual([]);
    expect(fallCaptions(moment('edge', 0.5, 1), 'X').map((caption) => caption.text)).toEqual([
      'The event horizon',
      'Nothing that crosses it comes back.',
    ]);
    expect(fallCaptions(moment('edge', 0.5, 0.6), 'X').map((caption) => caption.text)).toEqual(['The event horizon']);
    expect(fallCaptions(moment('edge', 0.5, 1), 'X')[0]!.place).toEqual({ of: 'hole', holes: 2.25, px: 0 });
  });

  it('writes "Gravity wins." through the pull and nothing in the dive or the plunge', () => {
    expect(fallCaptions(moment('pull', 0.5), 'X').map((caption) => caption.text)).toEqual(['Gravity wins.']);
    expect(fallCaptions(moment('dive', 0.5), 'X')).toEqual([]);
    expect(fallCaptions(moment('plunge', 0.5), 'X')).toEqual([]);
  });

  it('says where you are in the header: the heart, then the horizon, then the question inside', () => {
    const galaxy = { name: 'Machine learning', question: 'Can a machine come to understand?' };
    expect(fallWords(moment('in', 0.5), galaxy)).toEqual({
      title: 'The heart of Machine learning',
      line: 'Falling toward it',
      back: 'Machine learning',
    });
    expect(fallWords(moment('pull', 0.5), galaxy)?.line).toBe('At the event horizon');
    expect(fallWords(moment('inside', 1, 5), galaxy)).toEqual({
      title: 'Can a machine come to understand?',
      line: 'Inside the black hole of Machine learning · drag to look round',
      back: 'Machine learning',
    });
    expect(fallWords(moment('out', 1, 0), galaxy)).toBeNull();
  });

  it('names the hole in the title inside where the galaxy has no question (a person’s own, until the catalogue’s can be read)', () => {
    expect(fallWords(moment('inside', 1, 5), { name: 'Machine learning', question: null })).toEqual({
      title: 'The heart of Machine learning',
      line: 'Inside the black hole of Machine learning · drag to look round',
      back: 'Machine learning',
    });
  });
});

describe('the matter spiralling in', () => {
  it('is sixty arcs at most, brighter and faster as the flight goes on', () => {
    const early = fallStreaks(0, 3, 40);
    const late = fallStreaks(1, 3, 40);
    expect(early.length).toBeLessThanOrEqual(STREAKS);
    expect(late.length).toBeLessThanOrEqual(STREAKS);
    const strongest = (arcs: readonly { alpha: number }[]) => Math.max(...arcs.map((arc) => arc.alpha));
    expect(strongest(late)).toBeGreaterThan(strongest(early));
  });

  it('keeps every arc between 1.2 and 7.2 hole radii, in cream, warm or ember', () => {
    for (const arc of fallStreaks(0.6, 5, 62)) {
      expect(arc.radius).toBeGreaterThanOrEqual(62 * 1.2 - 1e-6);
      expect(arc.radius).toBeLessThanOrEqual(62 * 7.2 + 1e-6);
      expect(['#FFFDF2', '#FFC98A', '#FF8A5C']).toContain(arc.colour);
      expect(arc.alpha).toBeGreaterThan(0);
      expect(arc.alpha).toBeLessThanOrEqual(0.9);
      expect(arc.width).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('puts half of them before the hole and half behind it', () => {
    const arcs = fallStreaks(0.5, 2, 50);
    expect(arcs.some((arc) => arc.front)).toBe(true);
    expect(arcs.some((arc) => !arc.front)).toBe(true);
  });

  it('is the same every time for the same moment', () => {
    expect(fallStreaks(0.3, 1.5, 20)).toEqual(fallStreaks(0.3, 1.5, 20));
  });

  it('bends the sky into three arcs of light round the hole, each dimmer than the one before', () => {
    const rings = fallRings(0.8, 2, 60);
    expect(rings).toHaveLength(3);
    [2.5, 2.66, 2.82].forEach((holes, index) => expect(rings[index]!.radius).toBeCloseTo(60 * holes, 6));
    expect(rings[0]!.alpha).toBeGreaterThan(rings[1]!.alpha);
    expect(rings[1]!.alpha).toBeGreaterThan(rings[2]!.alpha);
  });

  it('goes red in the middle of the flight and a little at its end', () => {
    expect(fallVignette(0, 0).dark).toBe(0);
    expect(fallVignette(0.5, 0).dark).toBeGreaterThan(fallVignette(0.05, 0).dark);
    expect(fallVignette(1, 0).dark).toBeLessThanOrEqual(0.8);
  });
});

describe('the smear and the dark', () => {
  it('smears the frame faintly in the middle of the flight in and in the dive, and not otherwise', () => {
    expect(fallSmear(moment('in', 0.01))).toBeNull();
    expect(fallSmear(moment('in', 0.6))!.scales).toEqual([1.035, 1.08, 1.14]);
    expect(fallSmear(moment('in', 0.6))!.alpha).toBeLessThanOrEqual(0.2);
    expect(fallSmear(moment('in', 1))).toBeNull();
    expect(fallSmear(moment('dive', 0.5))).toEqual({ scales: [1.04, 1.1, 1.18], alpha: 0.12 });
    expect(fallSmear(moment('edge', 0.5))).toBeNull();
    expect(fallSmear(moment('pull', 0.5))).toBeNull();
  });

  it('goes dark through the last 0.6 of the dive, and the plunge comes out of that dark', () => {
    expect(diveDark(0.4)).toBe(0);
    expect(diveDark(1)).toBe(1);
    expect(plungeFadeIn(0)).toBe(1);
    expect(plungeFadeIn(0.14)).toBe(0);
  });
});

describe('the ship', () => {
  it('comes in from 6.5 hole radii to 2.6 in the first 0.9 s of the edge, and holds there', () => {
    const far = edgeShip(0, 62, 0);
    const held = edgeShip(1.5, 62, 0);
    expect(Math.hypot(far.dx, far.dy / 0.85)).toBeCloseTo(62 * 6.5, 0);
    expect(Math.hypot(held.dx, held.dy / 0.85)).toBeCloseTo(62 * 2.6, 0);
    expect(far.alpha).toBe(0);
    expect(held.alpha).toBe(1);
    expect(held.size).toBe(shipSize(62));
  });

  it('shakes harder as the pull nears, and not at all at first', () => {
    const still = edgeShip(0.5, 62, 0.05);
    const shaking = edgeShip(2, 62, 0.05);
    const rest = edgeShip(0.5, 62, 0);
    expect(Math.abs(still.dx - rest.dx)).toBeLessThan(0.5);
    expect(Math.abs(shaking.dx - edgeShip(2, 62, 0).dx)).toBeGreaterThan(0.5);
  });

  it('is lit behind by an engine glow at the edge, and not in the pull', () => {
    expect(edgeShip(1, 62, 0).glow).not.toBeNull();
    expect(pullShips(0.5, 62, 0)[0]!.glow).toBeNull();
  });

  it('is stretched along the way in, squeezed across, reddened and followed by three fainter copies', () => {
    const ships = pullShips(0.6, 62, 1);
    expect(ships).toHaveLength(4);
    const lead = ships[ships.length - 1]!;
    expect(lead.stretch).toBeCloseTo(1 + 2.8 * 0.36);
    expect(lead.squeeze).toBeCloseTo(1 - 0.5 * 0.6);
    expect(lead.redden).toBeCloseTo(0.6);
    expect(ships[0]!.alpha).toBeLessThan(lead.alpha);
    [0.07, 0.12, 0.17].forEach((alpha, index) => expect(ships[index]!.alpha).toBeCloseTo(alpha, 6));
  });

  it('is as large as the hole is wide, never under 36 points nor over 96', () => {
    expect(shipSize(10)).toBe(36);
    expect(shipSize(60)).toBeCloseTo(57);
    expect(shipSize(500)).toBe(96);
    expect(pullShips(0.2, 60, 0).at(-1)!.size).toBeLessThan(shipSize(60));
  });

  it('turns as a solid: the tail tips away and the roll grows through the pull, the hole lighting it more as it nears', () => {
    const early = pullShips(0.2, 62, 0).at(-1)!;
    const late = pullShips(0.7, 62, 0).at(-1)!;
    expect(late.pitch).toBeLessThan(early.pitch);
    expect(late.roll).toBeGreaterThan(early.roll);
    expect(late.lit).toBeGreaterThan(early.lit);
    expect(edgeShip(1.5, 62, 0).pitch).toBeGreaterThan(0);
  });

  it('is gone by the end of the pull; only the faintest trace of the copies is left', () => {
    for (const ship of pullShips(1, 62, 1)) expect(ship.alpha).toBeLessThan(0.06);
  });

  it('draws the ship in its own colours until it reddens', () => {
    expect(reddened('#FAF8F0', 0)).toBe('#FAF8F0');
    const red = reddened('#FAF8F0', 1);
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(red.slice(at, at + 2), 16));
    expect(r).toBeGreaterThan(g!);
    expect(g).toBeGreaterThan(b!);
    expect(Math.max(r!, g!, b!)).toBeLessThan(0xfa);
  });

  it('reddens each colour to the same value as before it was worked out without temporary lists', () => {
    const colours = ['#FAF8F0', '#FF8A3D', '#3D8BEA', '#1F2A44', '#000000'];
    const got = colours.flatMap((colour) => [0, 0.2, 0.5, 1].map((amount) => reddened(colour, amount)));
    expect(got).toEqual([
      '#FAF8F0',
      '#e4dcd4',
      '#c2978a',
      '#8a4d40',
      '#FF8A3D',
      '#e67c38',
      '#b65d36',
      '#75382b',
      '#3D8BEA',
      '#3f7ccd',
      '#695d78',
      '#74372a',
      '#1F2A44',
      '#24273c',
      '#4f2829',
      '#5e2114',
      '#000000',
      '#080201',
      '#3b1007',
      '#54170a',
    ]);
  });
});

describe('what a screen reader is told', () => {
  it('says nothing in the first moments (the region stands empty), then the words of each step with captions, and nothing in the steps with none', () => {
    expect(fallAnnouncement(moment('edge', 0.05, 0.1), 'X')).toBe('');
    expect(fallAnnouncement(moment('edge', 0.5, 1), 'X')).toBe(
      'The event horizon. Nothing that crosses it comes back.',
    );
    expect(fallAnnouncement(moment('pull', 0.5, 0.9), 'X')).toBe('Gravity wins.');
    expect(fallAnnouncement(moment('in', 0.5, 2), 'X')).toBe('Time slows for you. Out there, X turns faster.');
    for (const step of ['dive', 'plunge', 'inside', 'jet', 'out'] as const)
      expect(fallAnnouncement(moment(step, 0.5, 1), 'X')).toBe('');
  });
});
