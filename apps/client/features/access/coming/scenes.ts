import { circle, down, ellipse, fill, glow, line, outline, rect, roundRect, type Shape } from './shapes';

/** One moment of a drawing. `open` goes from 0, waiting, to 1, the light is in. `pull` is where the finger holds the light, -1 to 1. */
export interface Moment {
  readonly width: number;
  readonly height: number;
  /** Seconds. */
  readonly time: number;
  readonly open: number;
  readonly pull: number;
}

export type Scene = (moment: Moment) => readonly Shape[];
export type SceneName = 'universe' | 'talk' | 'reels' | 'rooms';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ease = (t: number) => 1 - (1 - t) ** 3;
/** What the drawings are measured in: a phone's width, and on a wide page as much of it as fits the height. */
const sizeOf = ({ width, height }: Moment) => Math.min(width, height * 0.75);

interface Star {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly alpha: number;
  readonly phase: number;
  readonly warm: boolean;
}

/** The same sky each time. */
const sky: readonly Star[] = (() => {
  let seed = 77;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 170 }, () => ({
    x: next(),
    y: next(),
    r: 0.4 + next() ** 4 * 1.5,
    alpha: 0.25 + next() * 0.6,
    phase: next() * Math.PI * 2,
    warm: next() < 0.3,
  }));
})();

const stars = (width: number, height: number, time: number, shift: number, bright: number): readonly Shape[] =>
  sky.map((star) => ({
    kind: 'dot',
    x: (star.x * width + shift * star.r + width) % width,
    y: star.y * height,
    r: star.r,
    colour: star.warm ? '#ffd9b0' : '#e8ecff',
    alpha: star.alpha * bright * (0.78 + 0.22 * Math.sin(time * 0.7 + star.phase)),
  }));

const rocket: readonly Shape[] = [
  ...[-1, 1].map((side) =>
    fill(line('M', side * 11, -38, 'Q', side * 27, -24, side * 24, 0, 'L', side * 9, -11, 'z'), '#c94a35'),
  ),
  fill('M0 -100C20 -76 18 -32 10 -9L-10 -9C-18 -32 -20 -76 0 -100z', {
    from: [-16, 0],
    to: [16, 0],
    stops: [
      [0, '#b9ae93', 1],
      [0.45, '#fff8e4', 1],
      [1, '#e8dcc0', 1],
    ],
  }),
  fill('M0 -100Q11 -88 14 -74Q0 -69 -14 -74Q-11 -88 0 -100z', '#FF684C'),
  fill(circle(0, -54, 6.5), '#1b2b4d', { stroke: { paint: { colour: '#d5c7a4' }, width: 2.2 } }),
  fill(rect(-7, -9, 14, 5), '#6d5a4b'),
];

/** A dark planet with a light about to rise behind it. */
const universe: Scene = (moment) => {
  const { width: W, height: H, time, open, pull } = moment;
  const S = sizeOf(moment);
  const R = Math.max(S * 1.35, W * 0.75);
  const cx = W * 0.5;
  const top = H * 0.43;
  const cy = top + R;
  const breath = 0.5 + 0.5 * Math.sin(time * 0.55);
  const angle = -Math.PI / 2 + (0.21 + pull * 0.2) * ((S * 1.35) / R);
  const lx = cx + Math.cos(angle) * R;
  const ly = cy + Math.sin(angle) * R;
  const up = ease(open);
  const globe = circle(cx, cy, R);
  const drift = 8 * Math.sin(time * 0.05);
  const lands = (
    [
      [0.1, 0.1, 0.3, 0.035, -0.12],
      [0.52, 0.07, 0.19, 0.022, 0.05],
      [0.85, 0.13, 0.34, 0.05, 0.2],
      [0.3, 0.24, 0.22, 0.045, -0.06],
      [0.68, 0.28, 0.3, 0.06, 0.1],
    ] as const
  ).map(([x, y, w, h, turn]) => ellipse(x * W + drift - 20, top + y * H, w * W * 0.5, h * H, turn));
  const stand = -Math.PI / 2 - 0.15 * ((S * 1.35) / R);
  const rx = cx + Math.cos(stand) * R;
  const ry = cy + Math.sin(stand) * R;
  return [
    fill(
      rect(0, 0, W, H),
      down(0, H, [
        [0, '#020308', 1],
        [0.6, '#0a1230', 1],
        [1, '#050812', 1],
      ]),
    ),
    ...stars(W, H * 0.62, time, pull * 6, 1 - open * 0.8),
    glow(lx, ly - up * 60, S * (0.75 + 0.05 * breath + up * 1.3), '#ff965c', 0.5 + 0.06 * breath + up * 0.5),
    glow(lx, ly - up * 60, S * (0.34 + 0.03 * breath + up * 0.5), '#ffd68c', 0.8 + up * 0.2),
    glow(lx, ly - up * 60, S * (0.1 + up * 0.3), '#fffae1', 1),
    ...(open > 0 ? [fill(circle(lx, ly + 34 - up * 104, 30 * up + 4), '#fff6d2')] : []),
    {
      kind: 'group',
      within: globe,
      shapes: [
        fill(
          rect(0, top - 2, W, H),
          down(top, top + H * 0.4, [
            [0, '#16264d', 1],
            [0.25, '#0b1532', 1],
            [1, '#040713', 1],
          ]),
        ),
        fill(lands.join(''), { colour: '#425c78', alpha: 0.24 }),
        glow(lx, ly, S * (0.5 + up * 0.6), '#ff8454', 0.42 + up * 0.3),
      ],
    },
    ...(
      [
        [9, 0.1],
        [4, 0.28],
        [1.6, 0.95],
      ] as const
    ).map(([width, alpha]) =>
      outline(globe, width, {
        centre: [lx, ly],
        radius: S * (0.62 + up * 0.7),
        stops: [
          [0, '#fff0cd', alpha],
          [0.4, '#ffa06e', alpha * 0.7],
          [1, '#6e96ff', 0],
        ],
      }),
    ),
    fill(ellipse(rx - 13, ry + 5, 22, 3, -0.24), { colour: '#020308', alpha: 0.5 }),
    { kind: 'group', at: { x: rx, y: ry + 2, turn: stand + Math.PI / 2, scale: 0.62 }, shapes: rocket },
  ];
};

/** A speech bubble around 0,0 with its tail on `side`. */
function bubble(rx: number, ry: number, side: 1 | -1, light: string, middle: string, dark: string): readonly Shape[] {
  const paint = {
    from: [-side * rx, -ry * 0.3],
    to: [side * rx, ry * 0.5],
    stops: [
      [0, light, 1],
      [0.32, middle, 1],
      [1, dark, 1],
    ],
  } as const;
  const tail = side * rx;
  return [
    fill(
      line('M', tail * 0.84, ry * 0.3, 'Q', tail * 0.84, ry * 1.1, tail * 1.02, ry * 1.32) +
        line('Q', tail * 0.5, ry * 1.34, tail * 0.1, ry * 0.8, 'z'),
      paint,
    ),
    fill(ellipse(0, 0, rx, ry), paint),
  ];
}

/** Two speech bubbles that nearly touch, and the light between them. */
const talk: Scene = (moment) => {
  const { width: W, height: H, time, open, pull } = moment;
  const S = sizeOf(moment);
  const u = S / 360;
  const up = ease(open);
  const gap = lerp(16 + 5 * Math.sin(time * 0.8), 0, up) * u;
  const mx = W * 0.5 + S * 0.025 + pull * 20;
  const my = H * 0.325;
  const sway = Math.sin(time * 0.8) * 4 * u;
  return [
    fill(
      rect(0, 0, W, H),
      down(0, H, [
        [0, '#0a0d2e', 1],
        [0.5, '#1b2470', 1],
        [1, '#070a1f', 1],
      ]),
    ),
    ...stars(W, H * 0.3, time, pull * 5, 0.5),
    glow(mx, my, S * (0.62 + up * 0.8), '#ff8a5c', 0.55 + up * 0.45),
    glow(mx, my, S * 0.28, '#ffe296', 0.75),
    {
      kind: 'group',
      at: { x: mx - gap - 74 * u, y: my - 22 * u + sway, turn: -0.06, scale: 1 },
      shapes: bubble(76 * u, 62 * u, -1, '#fffdf2', '#e9dcc0', '#75698c'),
    },
    {
      kind: 'group',
      at: { x: mx + gap + 61 * u, y: my + 30 * u - sway, turn: 0.07, scale: 1 },
      shapes: bubble(63 * u, 51 * u, 1, '#ffb08c', '#f0573d', '#6d2350'),
    },
    glow(mx, my + 3 * u, S * (0.12 + up * 0.5), '#fff4cd', 0.85),
    ...[0, 1, 2].map((dot) =>
      fill(circle(mx - gap - (97 - dot * 21) * u, my - 22 * u + sway, 5.5 * u), {
        colour: '#15302a',
        alpha: 0.3 + 0.35 * Math.max(0, Math.sin(time * 2 - dot * 0.8)),
      }),
    ),
  ];
};

/** The three pictures on the film: a sea, a hill and a city. */
const film = [
  ['#ffcf9a', '#e8604f', '#4b1d4d'],
  ['#8fd0d8', '#2f6f93', '#12233f'],
  ['#5a4bb0', '#2a1d5e', '#0d0a24'],
] as const;
const TOWERS = [0.3, 0.46, 0.36, 0.55, 0.4, 0.5, 0.33] as const;

function picture(which: 0 | 1 | 2, x: number, y: number, w: number, h: number, u: number): readonly Shape[] {
  const [high, middle, low] = film[which];
  const ground = fill(
    rect(x, y, w, h + 1),
    down(y, y + h, [
      [0, high, 1],
      [0.55, middle, 1],
      [1, low, 1],
    ]),
  );
  switch (which) {
    case 0:
      return [
        ground,
        fill(circle(x + w / 2 + 18 * u, y + h * 0.5, 24 * u), '#fff0c4'),
        fill(rect(x, y + h * 0.57, w, h * 0.43 + 1), low),
      ];
    case 1:
      return [
        ground,
        fill(
          line('M', x, y + h, 'L', x, y + h * 0.62, 'Q', x + w * 0.3, y + h * 0.3, x + w * 0.52, y + h * 0.56) +
            line('Q', x + w * 0.76, y + h * 0.42, x + w, y + h * 0.66, 'L', x + w, y + h, 'z'),
          low,
        ),
      ];
    case 2: {
      const towers = TOWERS.map((part, tower) => rect(x + (tower * w) / 7, y + h - part * h, w / 7 + 1, part * h));
      const windows = TOWERS.flatMap((part, tower) =>
        [0, 1, 2, 3, 4]
          .filter((row) => (row * 7 + tower * 3) % 4 < 2)
          .map((row) => rect(x + ((tower + 0.3) * w) / 7, y + h - part * h + (row + 1) * 16 * u, 4 * u, 6 * u)),
      );
      return [ground, fill(towers.join(''), low), fill(windows.join(''), '#ffce7a')];
    }
  }
}

/** How far the film has rolled: it rests on a picture, then moves on to the next. */
function rolled(time: number): number {
  const beat = time * 0.3;
  const step = clamp(((beat % 1) - 0.72) / 0.28, 0, 1);
  return (Math.floor(beat) + step * step * (3 - 2 * step)) % 3;
}

/** A small lit screen in a dark hall, its film out of reach. */
const reels: Scene = (moment) => {
  const { width: W, height: H, time, open, pull } = moment;
  const S = sizeOf(moment);
  const u = S / 360;
  const up = ease(open);
  const flicker = 0.93 + 0.07 * Math.sin(time * 9) * Math.sin(time * 2.3);
  const lx = W * 0.5 + pull * 24;
  const ly = -20 * u;
  const sx = W * 0.5;
  const sy = H * 0.335;
  const w = lerp(150, 330, up) * u;
  const h = lerp(238, 640, up) * u;
  const x = sx - w / 2;
  const y = sy - h / 2 + up * H * 0.15;
  const screen = roundRect(x, y, w, h, 20 * u);
  const roll = rolled(time);
  const dust = Array.from({ length: 16 }, (_, grain): Shape => {
    const fallen = (grain * 0.137 + time * 0.018) % 1;
    return {
      kind: 'dot',
      x: lerp(lx, x + w * ((grain * 0.37) % 1), fallen) + Math.sin(time * 0.6 + grain * 2) * 14,
      y: lerp(0, y + h * 0.8, fallen),
      r: 0.8 + (grain % 3) * 0.5,
      colour: '#ffe9cd',
      alpha: 0.4 * Math.sin(fallen * Math.PI),
    };
  });
  return [
    fill(rect(0, 0, W, H), '#0c0509'),
    fill(
      line('M', lx - 7, ly, 'L', lx + 7, ly, 'L', x + w + 26 * u, y + h, 'L', x - 26 * u, y + h, 'z'),
      down(ly, y + h, [
        [0, '#ffc496', 0.36 * flicker],
        [1, '#ff785a', 0.03],
      ]),
      { light: true },
    ),
    glow(lx, ly, S * 0.5, '#ffd6aa', 0.8 * flicker),
    glow(sx, sy, S * 0.66, '#d63c46', 0.3),
    {
      kind: 'group',
      within: screen,
      shapes: [
        ...[0, 1].flatMap((place) =>
          picture(((Math.floor(roll) + place) % 3) as 0 | 1 | 2, x, y + (place - (roll % 1)) * h, w, h, u),
        ),
        fill(rect(x, y, w, h), { colour: '#0c0509', alpha: lerp(0.44, 0, up) }),
        fill(
          rect(x, y, w, h),
          down(y, y + h, [
            [0, '#ffdcbe', 0.35],
            [0.4, '#ffdcbe', 0],
          ]),
        ),
      ],
    },
    outline(screen, 1.5, { colour: '#ffdec4', alpha: 0.55 }),
    ...dust,
  ];
};

/** A door that stands ajar, with somebody in the warm light behind it. */
const rooms: Scene = (moment) => {
  const { width: W, height: H, time, open, pull } = moment;
  const S = sizeOf(moment);
  const u = S / 360;
  const left = W * 0.5 - S * 0.5;
  const floor = H * 0.53;
  const doorWide = 128 * u;
  const doorHigh = 250 * u;
  const dx = left + S * 0.54 - doorWide / 2;
  const dy = floor - doorHigh;
  const ajar = clamp(0.36 + 0.035 * Math.sin(time * 0.6) + Math.max(0, pull) * 0.22 + ease(open) * 0.7, 0, 1.03);
  const lit = doorWide * ajar;
  const lampX = dx + doorWide * 0.42;
  const panels = (
    [
      [18, 62],
      [(dx - left) / u + 150, 90],
    ] as const
  ).flatMap(([from, wide]) => [
    rect(left + from * u, floor - 118 * u, wide * u, 92 * u),
    rect(left + from * u, floor - 262 * u, wide * u, 126 * u),
  ]);
  const person = (x: number, size: number, tone: string, phase: number): Shape => {
    const s = size * u;
    const at = dx + x * doorWide + Math.sin(time * 0.9 + phase) * 2.5 * u;
    return fill(
      circle(at, floor - 104 * s, 13 * s) +
        line('M', at - 25 * s, floor, 'Q', at - 27 * s, floor - 86 * s, at, floor - 87 * s) +
        line('Q', at + 27 * s, floor - 86 * s, at + 25 * s, floor, 'z'),
      tone,
    );
  };
  const leaf = doorWide - lit;
  const slant = 13 * u * ajar;
  const door: readonly Shape[] =
    leaf <= 1
      ? []
      : [
          fill(
            line('M', dx + doorWide, dy, 'L', dx + lit, dy + slant, 'L', dx + lit, floor + slant * 0.8) +
              line('L', dx + doorWide, floor, 'z'),
            '#25346c',
          ),
          fill(rect(dx + lit - 1, dy + slant, 2.5 * u, doorHigh - slant * 0.2), { colour: '#ffb068', alpha: 0.9 }),
          outline(
            (
              [
                [0.1, 0.44],
                [0.54, 0.92],
              ] as const
            )
              .map(([from, to]) =>
                rect(dx + lit + leaf * 0.2, dy + doorHigh * from + 4 * u, leaf * 0.6, doorHigh * (to - from)),
              )
              .join(''),
            1.5,
            { colour: '#96afff', alpha: 0.22 },
          ),
          fill(circle(dx + lit + 11 * u, dy + doorHigh * 0.5, 4 * u), '#ffd08a'),
        ];
  return [
    fill(
      rect(0, 0, W, H),
      down(0, H, [
        [0, '#10162f', 1],
        [1, '#090c1c', 1],
      ]),
    ),
    outline(panels.join(''), 1.5, { colour: '#788cc8', alpha: 0.09 }),
    fill(rect(0, floor, W, H - floor), '#0a0e20'),
    fill(rect(0, floor - 12 * u, W, 12 * u), '#1a2140'),
    {
      kind: 'group',
      within: rect(dx, dy, lit, doorHigh),
      shapes: [
        fill(
          rect(dx, dy, doorWide, doorHigh),
          down(dy, floor, [
            [0, '#ffbe6b', 1],
            [0.6, '#ff9350', 1],
            [1, '#c4502f', 1],
          ]),
        ),
        { ...glow(lampX, dy + 62 * u, 120 * u, '#fff6ce', 0.95), light: false },
        fill(rect(lampX - 1, dy, 2, 40 * u), '#6b2a20'),
        fill(circle(lampX, dy + 50 * u, 12 * u), '#fffbe2'),
        person(0.8, 1.05, '#a8432c', 2),
        person(0.46, 0.94, '#8c3427', 4),
        person(0.12, 1.14, '#5f2222', 0),
      ],
    },
    fill(
      line('M', dx, floor, 'L', dx + lit, floor, 'L', dx + lit * 1.7 + 26 * u, H, 'L', dx - 96 * u, H, 'z'),
      down(floor, floor + 190 * u, [
        [0, '#ff9e54', 0.85],
        [1, '#ff7846', 0],
      ]),
    ),
    ...door,
    outline(
      line('M', dx - 4 * u, floor, 'L', dx - 4 * u, dy - 4 * u, 'L', dx + doorWide + 4 * u, dy - 4 * u) +
        line('L', dx + doorWide + 4 * u, floor),
      8 * u,
      { colour: '#2f3c70' },
    ),
    glow(dx + lit * 0.5, floor - doorHigh * 0.4, S * (0.5 + ease(open)), '#ff8c50', 0.3 + ease(open) * 0.5),
  ];
};

export const SCENES: Readonly<Record<SceneName, Scene>> = { universe, talk, reels, rooms };

/** The dark that rises under the words, and lets go when the light comes in. */
export const veil = ({ width, height, open }: Moment): Shape =>
  fill(
    rect(0, height * 0.5, width, height * 0.5),
    down(height * 0.5, height, [
      [0, '#020308', 0],
      [0.42, '#020308', 0.72 * (1 - open)],
      [1, '#020308', 0.9],
    ]),
  );
