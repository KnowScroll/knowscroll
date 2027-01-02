import type { SceneBeat } from '../language.js';
import type { PlaceName, Setting } from '../places.js';
import type { Camera, Support } from './frame.js';
import { kindIn, type Kind, type Kinds } from './kind.js';
import { clamp, MIDDLE, STAGE_WIDTH, THINGS_HEIGHT, THINGS_HEIGHT_UNDER_NUMBER, USABLE_WIDTH } from './measure.js';
import { fitRow, spread, type RowRoom } from './row.js';

/** One thing where a shot puts it. A counted thing has several, one for each copy. */
export interface Standing {
  readonly key: string;
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly flipped: boolean;
}

/** One picture, still: what a shot makes of its slots. */
export interface Composition {
  readonly things: readonly Standing[];
  readonly supports: readonly Omit<Support, 'alpha'>[];
  readonly camera: Camera;
  /** The thing that travels, when the shot is about a journey. */
  readonly journey: string | null;
  readonly hushed: boolean;
  readonly share: number | null;
}

export const STILL_CAMERA: Camera = { x: STAGE_WIDTH / 2, y: MIDDLE, zoom: 1 };
const CENTRE = STAGE_WIDTH / 2;
const TABLE_HEIGHT = 58;
const SUPPORT_HEIGHT = { quay: 20, rock: 24, bank: 12 } as const;

interface Item {
  readonly id: string;
  readonly kind: Kind;
  readonly least: number;
}
interface Scene {
  readonly place: PlaceName;
  readonly setting: Setting;
  readonly kinds: Kinds;
  readonly count: (id: string) => number;
  readonly state: (id: string) => string;
}

const kindNow = (scene: Scene, id: string): Kind => {
  const kind = scene.kinds.get(id);
  if (kind === undefined) throw new Error(`no thing ${id} in this stage`);
  return kindIn(kind, scene.state(id));
};
const item = (scene: Scene, id: string, least = 44): Item => ({ id, kind: kindNow(scene, id), least });

const onTable = (scene: Scene, kind: Kind): boolean => scene.setting === 'indoors' && kind.rest === 'table';

/** What a thing stands on: nothing, a table, or dry ground at the edge of the water. */
function supportFor(scene: Scene, kind: Kind): Support['kind'] | null {
  if (onTable(scene, kind)) return 'table';
  if (scene.setting !== 'water' || kind.rest === 'water' || kind.rest === 'air') return null;
  if (scene.place === 'harbour') return 'quay';
  return scene.place === 'river' ? 'bank' : 'rock';
}
const heightOf = (kind: Support['kind'] | null): number =>
  kind === null || kind === 'palm' ? 0 : kind === 'table' ? TABLE_HEIGHT : SUPPORT_HEIGHT[kind];

function footOf(scene: Scene, kind: Kind, height: number): number {
  if (scene.setting === 'floating') return MIDDLE + height / 2;
  if (kind.rest === 'air') return clamp(-THINGS_HEIGHT * 0.6 + height / 2, -THINGS_HEIGHT + height - 20, -34);
  return -heightOf(supportFor(scene, kind));
}

/** Neighbours that need the same support share one: two keepers on one rock, three cups on one table. */
function supportsUnder(scene: Scene, items: readonly Item[], standings: readonly Standing[]): Composition['supports'] {
  const supports: { kind: Support['kind']; left: number; right: number }[] = [];
  let open: (typeof supports)[number] | null = null;
  standings.forEach((standing, index) => {
    const kind = items[index]?.kind;
    if (kind === undefined || kind.rest === 'air') return;
    const needs = scene.setting === 'floating' ? null : supportFor(scene, kind);
    const half = (kind.width * standing.scale) / 2 + (needs === 'table' ? 26 : 20);
    if (needs === null) {
      open = null;
    } else if (open?.kind === needs) {
      open.right = standing.x + half;
    } else {
      open = { kind: needs, left: standing.x - half, right: standing.x + half };
      supports.push(open);
    }
  });
  return supports.map(({ kind, left, right }) => ({
    kind,
    x: (left + right) / 2,
    width: right - left,
    height: heightOf(kind),
  }));
}

interface RowOptions {
  readonly room: RowRoom;
  /** Which things look to the left. */
  readonly facesLeft?: (index: number, x: number) => boolean;
}

/** Stands things side by side on the ground, on a table or in the air, as large as the room allows. */
function row(scene: Scene, items: readonly Item[], { room, facesLeft }: RowOptions): Composition {
  // Two cups side by side are as large as one: only beside something of full size do they shrink.
  const mixed = items.length > 1 && items.some(({ kind }) => kind.inCompany === 1);
  const share = (kind: Kind): number => (mixed ? kind.inCompany : 1);
  const raised = Math.max(0, ...items.map(({ kind }) => heightOf(supportFor(scene, kind))));
  const scales = fitRow(
    items.map(({ kind, least }) => ({
      width: kind.width * share(kind),
      height: kind.height * share(kind),
      least: least * Math.max(share(kind), 0.5),
    })),
    { ...room, height: room.height - raised },
  ).map((scale, index) => scale * (mixed ? (items[index]?.kind.inCompany ?? 1) : 1));
  const widths = items.map(({ kind }, index) => kind.width * (scales[index] ?? 1));
  const xs = spread(widths, CENTRE, room.width, room.gap);
  const things = items.map(({ id, kind }, index): Standing => {
    const scale = scales[index] ?? 1;
    const x = xs[index] ?? CENTRE;
    return {
      key: id,
      id,
      x,
      y: footOf(scene, kind, kind.height * scale),
      scale,
      flipped: kind.turns && (facesLeft?.(index, x) ?? false),
    };
  });
  return {
    things,
    supports: supportsUnder(scene, items, things),
    camera: STILL_CAMERA,
    journey: null,
    hushed: false,
    share: null,
  };
}

/** Rows of copies, the last row at the back. As many rows as make each copy largest. */
function copies(scene: Scene, id: string, height: number): Composition {
  const kind = kindNow(scene, id);
  const count = Math.max(1, Math.round(scene.count(id)));
  const STEP = 0.4;
  let best = { rows: 1, scale: 0 };
  for (let rows = 1; rows <= 7; rows += 1) {
    const across = Math.ceil(count / rows) + (rows > 1 ? 0.5 : 0);
    const scale = Math.min(
      USABLE_WIDTH / (across * kind.width * 1.05),
      height / (kind.height * (1 + STEP * (rows - 1))),
      2.4,
    );
    if (scale > best.scale) best = { rows, scale };
  }
  const across = Math.ceil(count / best.rows);
  const stride = kind.width * best.scale * 1.05;
  const foot = footOf(scene, kind, kind.height * best.scale);
  const things = Array.from({ length: count }, (_, index): Standing => {
    const line = Math.floor(index / across);
    const inLine = Math.min(across, count - line * across);
    // A row that is one, three or five short stands in the gaps already, by being centred: moved as well, it would stand on the heads.
    const inGaps = (across - inLine) % 2 === 1;
    const side = (line % 2 === 1) === inGaps ? -0.25 : 0.25;
    const shift = best.rows > 1 ? side : 0;
    return {
      key: index === 0 ? id : `${id}#${index}`,
      id,
      x: CENTRE + ((index % across) - (inLine - 1) / 2 + shift) * stride,
      y: foot - line * STEP * kind.height * best.scale,
      scale: best.scale,
      flipped: false,
    };
  }).reverse();
  const support = supportFor(scene, kind);
  return {
    things,
    supports:
      support === null
        ? []
        : [{ kind: support, x: CENTRE, width: Math.min(STAGE_WIDTH, across * stride + 40), height: heightOf(support) }],
    camera: STILL_CAMERA,
    journey: null,
    hushed: false,
    share: null,
  };
}

const EMPTY: Composition = {
  things: [],
  supports: [],
  camera: STILL_CAMERA,
  journey: null,
  hushed: false,
  share: null,
};

/** Whether it takes more room to the side now than it does upright: somebody lies, falls or bends. */
const isWide = (scene: Scene, { id, kind }: Item): boolean => scene.state(id) in kind.wideWhen;

/**
 * Moves the picture close to one point of a thing. The ground may leave the picture, but no gap may open under it. The parts are where they are
 * on somebody upright, so of somebody who lies or bends all is shown, from side to side.
 */
function closeTo(composition: Composition, { kind }: Item, wide: boolean, part: string | undefined): Composition {
  const main = composition.things[0];
  if (main === undefined) return composition;
  const spot = part === undefined || wide ? undefined : kind.parts[part];
  const [across, up] = spot ?? [0.5, 0.55];
  const near = spot === undefined ? 1.5 : 2.2;
  const zoom = wide ? Math.min(near, USABLE_WIDTH / (kind.width * main.scale)) : near;
  return {
    ...composition,
    camera: {
      x: main.x + (across - 0.5) * kind.width * main.scale * (main.flipped ? -1 : 1),
      y: Math.min(main.y - up * kind.height * main.scale, MIDDLE / zoom),
      zoom,
    },
  };
}

/** Turns one beat into a picture. `before` is the picture of the beat ahead of it, for the shots that keep it. */
export function compose(scene: Scene, beat: SceneBeat, before: Composition | null): Composition {
  const height = beat.number === undefined ? THINGS_HEIGHT : THINGS_HEIGHT_UNDER_NUMBER;
  const wide = { width: USABLE_WIDTH, height };
  switch (beat.shot) {
    case 'alone':
    case 'close': {
      const main = item(scene, beat.main);
      const alone = row(scene, [main], { room: { width: 330, height, gap: 0, most: 4.6 } });
      // Under a big number there is no room to come closer.
      if (beat.shot === 'close' && beat.number !== undefined) return alone;
      if (beat.shot === 'close') return closeTo(alone, main, isWide(scene, main), beat.part);
      return { ...alone, journey: beat.main };
    }
    case 'meet':
      return row(scene, [item(scene, beat.left, 70), item(scene, beat.right, 70)], {
        room: { width: 344, height, gap: 30, most: 4 },
        facesLeft: (index) => index === 1,
      });
    case 'approach':
      return {
        ...row(scene, [item(scene, beat.from, 56), item(scene, beat.main, 56)], {
          room: { ...wide, gap: 24, most: 3 },
        }),
        journey: beat.main,
      };
    case 'beside':
      return row(scene, [item(scene, beat.small, 48), item(scene, beat.main, 48)], {
        room: { ...wide, gap: 12, most: 3 },
      });
    case 'wide':
      return row(
        scene,
        beat.things.map((id) => item(scene, id, 42)),
        { room: { ...wide, gap: 12, most: 2.6 }, facesLeft: (_, x) => x > CENTRE + 30 },
      );
    case 'line-up': {
      const slot = USABLE_WIDTH / beat.things.length;
      const parts = beat.things.map((id) => item(scene, id));
      const lined = row(scene, parts, { room: { ...wide, gap: 10, most: 3.4 } });
      // In a slot as wide as the others, somebody who lies would be half as large as those who stand.
      if (parts.some((part) => isWide(scene, part))) return lined;
      return {
        ...lined,
        // In a row to be read, a cup counts as much as a house: each fills its own share of the width.
        things: lined.things.map((standing, index) => {
          const kind = parts[index]?.kind;
          if (kind === undefined) return standing;
          const scale = Math.min((slot - 12) / kind.width, 158 / kind.height, 3.4);
          return {
            ...standing,
            scale,
            x: CENTRE + (index - (parts.length - 1) / 2) * slot,
            y: footOf(scene, kind, kind.height * scale),
          };
        }),
        supports:
          scene.setting === 'floating'
            ? []
            : lined.supports.slice(0, 1).map((support) => ({ ...support, x: CENTRE, width: USABLE_WIDTH })),
      };
    }
    case 'many':
      return kindNow(scene, beat.main).holdsMany
        ? row(scene, [item(scene, beat.main)], { room: { ...wide, gap: 0, most: 3 } })
        : copies(scene, beat.main, Math.min(height, 230));
    case 'in-hand': {
      const palm = { kind: 'palm', x: CENTRE, width: 250, height: 104 } as const;
      const held = row({ ...scene, setting: 'outdoors' }, [item(scene, beat.main)], {
        room: { width: 170, height: height - palm.height, gap: 0, most: 2.8 },
      });
      return { ...held, things: held.things.map((standing) => ({ ...standing, y: -palm.height })), supports: [palm] };
    }
    case 'share':
      return { ...EMPTY, share: beat.part };
    case 'quote':
      return { ...(before ?? EMPTY), camera: STILL_CAMERA, journey: null, hushed: true };
    case 'hold':
      return { ...(before ?? EMPTY), hushed: false };
  }
}
export type { Scene };
