import { spiralPoints, galaxyShape } from './galaxy-shape';
import {
  cloudsOf,
  FIRST_LOOK,
  fieldCamera,
  fieldCloud,
  insideNote,
  insideQuestions,
  insideVisibility,
  lookAt,
  lookByDrag,
  lookByKey,
  LOOK_PER_POINT,
  OVERHEAD,
  PITCH_LIMIT,
  placeQuestions,
  projectedFieldFor,
  projectField,
  questionDirection,
  seen,
  unfoldAt,
  wayOutAt,
  wrapped,
  wrapQuestion,
  type FieldView,
  type InsideStar,
} from './inside-field';

const PHONE: FieldView = { width: 390, height: 844, desktop: false };
const DESKTOP: FieldView = { width: 1440, height: 900, desktop: true };

const STARS: InsideStar[] = [
  { id: 'a', name: 'Training', question: 'How does a model learn from its mistakes?' },
  { id: 'b', name: 'Efficiency', question: 'How do you make a huge model cheap enough to use?' },
  { id: 'c', name: 'Attention', question: 'How does a model decide what to look at?' },
  { id: 'd', name: 'Transformers', question: 'Why did one design take over almost every language model?' },
];

describe('the words inside', () => {
  it('has the note exactly: only questions, one for each star, drag to look round, the way out is overhead', () => {
    expect(insideNote('Machine learning')).toBe(
      'Inside, there are only questions. One for each star of Machine learning. Drag to look round; the way out is overhead.',
    );
  });

  it('claims no question where none is written: it says where you are and what to do', () => {
    expect(insideNote('Machine learning', false)).toBe(
      'Inside the black hole of Machine learning. Drag to look round; the way out is overhead.',
    );
    expect(insideQuestions([{ id: 'a', name: 'A', question: null }])).toEqual([]);
  });
});

describe('looking round', () => {
  it('is a finger: left and right turn the view by 0.0062 radians a point, and the pitch stays within 71.6 degrees', () => {
    expect(lookByDrag(FIRST_LOOK, -100, 0).yaw).toBeCloseTo(FIRST_LOOK.yaw + 100 * LOOK_PER_POINT);
    expect(lookByDrag(FIRST_LOOK, 0, 1000).pitch).toBe(PITCH_LIMIT);
    expect(lookByDrag(FIRST_LOOK, 0, -1000).pitch).toBe(-PITCH_LIMIT);
    expect(lookByDrag(FIRST_LOOK, 1, 1).touched).toBe(true);
  });

  it('has a key for every way: the arrows, or J L round and I K up and down', () => {
    const right = lookByKey(FIRST_LOOK, 'ArrowRight')!;
    expect(right.yaw).toBeGreaterThan(FIRST_LOOK.yaw);
    expect(lookByKey(FIRST_LOOK, 'l')!.yaw).toBeCloseTo(right.yaw);
    expect(lookByKey(FIRST_LOOK, 'L')!.yaw).toBeCloseTo(right.yaw);
    const left = lookByKey(FIRST_LOOK, 'ArrowLeft')!;
    expect(left.yaw).toBeLessThan(FIRST_LOOK.yaw);
    expect(lookByKey(FIRST_LOOK, 'j')!.yaw).toBeCloseTo(left.yaw);
    expect(lookByKey(FIRST_LOOK, 'ArrowUp')!.pitch).toBeCloseTo(PITCH_LIMIT);
    const level = { yaw: 0, pitch: 0, touched: false };
    expect(lookByKey(level, 'ArrowUp')!.pitch).toBeGreaterThan(0);
    expect(lookByKey(level, 'i')!.pitch).toBeGreaterThan(0);
    expect(lookByKey(level, 'ArrowDown')!.pitch).toBeLessThan(0);
    expect(lookByKey(level, 'k')!.pitch).toBeLessThan(0);
  });

  it('ignores any other key, and looking right brings what is on the right toward the middle', () => {
    expect(lookByKey(FIRST_LOOK, 'x')).toBeNull();
    expect(lookByKey(FIRST_LOOK, '+')).toBeNull();
    const east = [Math.sin(0.3), 0.2, Math.cos(0.3)] as const;
    const before = seen([...east], { yaw: 0, pitch: 0 }, PHONE)!;
    const after = seen([...east], lookByKey({ yaw: 0, pitch: 0, touched: true }, 'ArrowRight')!, PHONE)!;
    expect(Math.abs(after.x - 195)).toBeLessThan(Math.abs(before.x - 195));
  });

  it('comes down from the window you came in by to near the horizon, between 0.5 and 3.5 seconds, until it is touched', () => {
    expect(lookAt(FIRST_LOOK, 0, true).pitch).toBeCloseTo(1.2);
    expect(lookAt(FIRST_LOOK, 3.5, true).pitch).toBeCloseTo(0.16);
    expect(lookAt(FIRST_LOOK, 2, true).pitch).toBeGreaterThan(0.16);
    expect(lookAt({ ...FIRST_LOOK, pitch: 0.9, touched: true }, 3.5, true).pitch).toBe(0.9);
  });

  it('drifts round at 0.03 rad/s, and not at all under reduced motion, where it shows the settled look', () => {
    expect(lookAt(FIRST_LOOK, 10, true).yaw).toBeCloseTo(FIRST_LOOK.yaw + 0.3);
    expect(lookAt(FIRST_LOOK, 10, false)).toEqual({ yaw: FIRST_LOOK.yaw, pitch: 0.16 });
  });
});

describe('the view', () => {
  it('has the short side times 0.62 for its focal length and the middle at 0.46 of the height on a phone, 0.5 on a desktop', () => {
    expect(fieldCamera(PHONE)).toEqual({ cx: 195, cy: 844 * 0.46, focal: 390 * 0.62 });
    expect(fieldCamera(DESKTOP)).toEqual({ cx: 720, cy: 450, focal: 900 * 0.62 });
  });

  it('puts what is straight ahead in the middle, and drops what is behind', () => {
    const ahead = seen([0, 0, 1], { yaw: 0, pitch: 0 }, PHONE)!;
    expect(ahead.x).toBeCloseTo(195);
    expect(ahead.y).toBeCloseTo(844 * 0.46);
    expect(seen([0, 0, -1], { yaw: 0, pitch: 0 }, PHONE)).toBeNull();
  });

  it('has the heart of the galaxy straight overhead, and the rim 150 degrees away', () => {
    expect(wrapped(0, 0, 1)).toEqual([0, 1, 0]);
    const rim = wrapped(1, 0, 1);
    expect(Math.acos(rim[1])).toBeCloseTo(2.62);
    expect((Math.acos(rim[1]) * 180) / Math.PI).toBeCloseTo(150.1, 0);
    expect(wrapped(0.5, 0.5, 0)).toEqual([0, 1, 0]);
  });

  it('unfolds over the first 2.4 seconds, and is whole at once under reduced motion', () => {
    expect(unfoldAt(-1, true)).toBe(0);
    expect(unfoldAt(2.4, true)).toBe(1);
    expect(unfoldAt(0, false)).toBe(1);
  });
});

describe('the questions', () => {
  it('is one for each star that has one, in the order the stars formed, with the star under it', () => {
    const questions = insideQuestions(STARS);
    expect(questions.map((question) => question.text)).toEqual(STARS.map((star) => star.question));
    expect(questions.map((question) => question.star)).toEqual(['Training', 'Efficiency', 'Attention', 'Transformers']);
    expect(questions.map((question) => question.ordinal)).toEqual([0, 1, 2, 3]);
  });

  it("shows none for a star with no question, and moves no other: a place round the horizon is the star's own", () => {
    const missing = insideQuestions([STARS[0]!, { ...STARS[1]!, question: null }, STARS[2]!, STARS[3]!]);
    expect(missing).toHaveLength(3);
    const all = insideQuestions(STARS);
    expect(missing[1]!.direction).toEqual(all[2]!.direction);
    expect(insideQuestions([])).toEqual([]);
  });

  it('stands evenly round the horizon, alternately 17 and 34 degrees up', () => {
    const [a, b, c] = [0, 1, 2].map((ordinal) => questionDirection(ordinal, 4));
    expect((Math.asin(a![1]) * 180) / Math.PI).toBeCloseTo(17.2, 0);
    expect((Math.asin(b![1]) * 180) / Math.PI).toBeCloseTo(34.4, 0);
    expect(Math.asin(c![1])).toBeCloseTo(Math.asin(a![1]));
    for (const direction of [a!, b!, c!]) expect(Math.hypot(...direction)).toBeCloseTo(1);
    const round = (ordinal: number) => Math.atan2(questionDirection(ordinal, 4)[0], questionDirection(ordinal, 4)[2]);
    expect(Math.abs(round(1) - round(0))).toBeCloseTo(Math.PI / 2);
  });

  it('wraps the words to three lines of about 21 letters, as the prototype does', () => {
    expect(wrapQuestion('How does a model decide what to look at?')).toEqual([
      'How does a model',
      'decide what to look',
      'at?',
    ]);
    expect(wrapQuestion('Why?')).toEqual(['Why?']);
    expect(wrapQuestion('Why did one design take over almost every language model?')).toHaveLength(3);
  });

  it('places each in front of you on the screen, with the ring breathing by 2 points and still under reduced motion', () => {
    const questions = insideQuestions(STARS);
    const look = { yaw: 0.5, pitch: 0.16 };
    const placed = placeQuestions(questions, look, PHONE, 1);
    expect(placed.length).toBeGreaterThan(0);
    for (const each of placed) {
      expect(each.radius).toBeGreaterThanOrEqual(12);
      expect(each.radius).toBeLessThanOrEqual(16);
      expect(each.x).toBeGreaterThan(-70);
      expect(each.x).toBeLessThan(460);
    }
    for (const each of placeQuestions(questions, look, PHONE, null)) expect(each.radius).toBe(14);
  });

  it('leaves out those behind you, and a star looked away from has its question put away', () => {
    const questions = insideQuestions(STARS);
    const everywhere = [0, 1.57, 3.14, 4.71].flatMap((yaw) =>
      placeQuestions(questions, { yaw, pitch: 0.16 }, PHONE, null),
    );
    // Each of the four is in front of a view turned toward it, and not in all of them.
    expect(new Set(everywhere.map((each) => each.question.id)).size).toBe(4);
    expect(placeQuestions(questions, { yaw: 0.5, pitch: 0.16 }, PHONE, null).length).toBeLessThan(4);
  });

  it("writes a question's words only inside the band under the header and over the buttons, and never over another's", () => {
    const questions = insideQuestions(STARS);
    const placed = placeQuestions(questions, { yaw: 0.5, pitch: 0.16 }, PHONE, null);
    for (const each of placed) {
      if (each.written) {
        expect(each.y + each.radius + 7).toBeGreaterThanOrEqual(200);
        expect(each.y + each.radius + 7 + each.lines.length * 15.5 + 14).toBeLessThanOrEqual(844 - 150);
      }
    }
    // Two on the same spot: only the first is written.
    const twin = { ...questions[0]!, id: 'twin' };
    const pair = placeQuestions([questions[0]!, twin], { yaw: 0.5, pitch: 0.16 }, PHONE, null);
    if (pair.length === 2 && pair[0]!.written) expect(pair[1]!.written).toBe(false);
  });
});

describe('the way out', () => {
  it('is straight overhead: in sight when you look up, and out of sight when you look down', () => {
    expect(seen(OVERHEAD, { yaw: 0, pitch: 1.2 }, PHONE)).not.toBeNull();
    expect(wayOutAt({ yaw: 0, pitch: 1.2 }, PHONE, 5)).not.toBeNull();
    expect(wayOutAt({ yaw: 0, pitch: 0.05 }, PHONE, 5)).toBeNull();
  });

  it('starts 5.5 times its size and shrinks over 2.8 seconds as you watch it fall away', () => {
    const early = wayOutAt({ yaw: 0, pitch: 1.2 }, PHONE, 0)!;
    const late = wayOutAt({ yaw: 0, pitch: 1.2 }, PHONE, 2.8)!;
    expect(early.radius / late.radius).toBeCloseTo(5.5, 5);
    expect(late.radius).toBeGreaterThanOrEqual(40);
    expect(late.radius).toBeLessThanOrEqual(150);
  });

  it('comes up as the disc unfolds past half, and goes in the first half second of the jet', () => {
    expect(insideVisibility(0.4, null)).toBe(0);
    expect(insideVisibility(1, null)).toBe(1);
    expect(insideVisibility(1, 0)).toBe(1);
    expect(insideVisibility(1, 0.5)).toBe(0);
  });
});

describe('the points of the galaxy, wrapped round you', () => {
  const shape = galaxyShape('Machine learning', 0);
  const spiral = spiralPoints('Machine learning', shape);
  const cloud = fieldCloud(spiral.positions, spiral.sizes, spiral.colours);

  it('is all 3,600 points, with a soft cloud behind every 24th plain one', () => {
    expect(cloud.count).toBe(3600);
    const plain = Array.from(spiral.colours).filter((colour) => colour === 0).length;
    expect(cloud.clouds.length).toBe(Math.ceil(plain / 24));
  });

  it('puts some of them on the screen, each from 0.8 to 2.6 points across and one of three colours and four brightnesses', () => {
    const out = projectedFieldFor(cloud);
    projectField(cloud, 1, { yaw: 0.5, pitch: 0.16 }, PHONE, 2, out);
    expect(out.count).toBeGreaterThan(300);
    expect(out.count).toBeLessThan(3600);
    for (let index = 0; index < out.count; index += 1) {
      expect(out.side[index]).toBeGreaterThanOrEqual(0.8);
      expect(out.side[index]).toBeLessThanOrEqual(2.6);
      expect(out.colour[index]).toBeLessThan(3);
      expect(out.level[index]).toBeLessThan(4);
      expect(out.x[index]).toBeGreaterThanOrEqual(-2);
      expect(out.x[index]).toBeLessThanOrEqual(392);
    }
  });

  it('twinkles with the time, and holds still under reduced motion', () => {
    const a = projectedFieldFor(cloud);
    const b = projectedFieldFor(cloud);
    const c = projectedFieldFor(cloud);
    projectField(cloud, 1, { yaw: 0.5, pitch: 0.16 }, PHONE, 0, a);
    projectField(cloud, 1, { yaw: 0.5, pitch: 0.16 }, PHONE, 1.1, b);
    projectField(cloud, 1, { yaw: 0.5, pitch: 0.16 }, PHONE, null, c);
    expect(Array.from(b.level.slice(0, a.count))).not.toEqual(Array.from(a.level.slice(0, a.count)));
    const again = projectedFieldFor(cloud);
    projectField(cloud, 1, { yaw: 0.5, pitch: 0.16 }, PHONE, null, again);
    expect(Array.from(again.level.slice(0, c.count))).toEqual(Array.from(c.level.slice(0, c.count)));
  });

  it('has the heart overhead: looking straight up sees the middle of the galaxy dense and bright', () => {
    const up = projectedFieldFor(cloud);
    const level = projectedFieldFor(cloud);
    projectField(cloud, 1, { yaw: 0, pitch: 1.4 }, PHONE, null, up);
    projectField(cloud, 1, { yaw: 0, pitch: -0.5 }, PHONE, null, level);
    expect(up.count).toBeGreaterThan(level.count);
  });

  it('has clouds on the screen, 90 to 330 points wide', () => {
    const clouds = cloudsOf(cloud, 1, { yaw: 0.5, pitch: 0.8 }, PHONE);
    expect(clouds.length).toBeGreaterThan(0);
    for (const one of clouds) {
      expect(one.side).toBeGreaterThanOrEqual(90);
      expect(one.side).toBeLessThanOrEqual(330);
    }
  });
});
