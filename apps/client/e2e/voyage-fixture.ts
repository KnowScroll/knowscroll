import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { COLLECTION_READS, fixtureAccount, fixtureId, sceneFixture } from '../features/universe/universe.fixture';
import { answerAccess } from './access-answer';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { serveRoom } from './rooms-fixture';

/**
 * Opens the Universe with the Round 7.3 trial ("Try the new Universe") over authored HTTP fixtures: three systems, and
 * a planet with four formed regions ("CI region 4" to "CI region 7") among land not reached yet. Shared by the trial's
 * browser specs so each one sees the same world.
 */
/** Every read the Universe may send while a person only looks at it; anything else would be a write. */
export const VOYAGE_READS: ReadonlySet<string> = new Set([
  '/v1/universe/geography/read',
  '/v1/universe/geography/deltas/read',
  '/v1/universe/scenes/sky/read',
  '/v1/universe/scenes/manifest/read',
  '/v1/universe/scenes/chunks/read',
  '/v1/universe/emerging/read',
  '/v1/experience/region/preview',
  '/v1/universe/formation/read',
  '/v1/universe/places/groups/read',
  // The moment a star becomes a galaxy: what waits (a read). Its claim and finish are the person's one deliberate writes.
  '/v1/universe/galaxy-moments/read',
  '/v1/rooms/stations',
  '/v1/account/access',
  // The banner reads the app's own notices (D-494) and Talk's two lists (D-508) on every screen.
  '/v1/notices/read',
  '/v1/social/conversations/inbox',
  '/v1/social/threads/inbox',
  ...COLLECTION_READS,
]);

/** The id of the room a member of {@link VOYAGE_ROOMS} sees: its station stands beside CI system 0. */
export const MEMBER_ROOM_ID = '0199d000-0000-7000-8000-1111aaaa0001';
/** The id of a second room the person is in, whose station stands beside the same system. A station's place round its system comes from its id, so the two ids differ where that is read. */
export const SECOND_ROOM_ID = '0199d000-0000-7000-8000-9999bbbb0002';

const roomOf = (roomId: string, name: string, accent: string) => ({
  roomId,
  name,
  description: 'A room about the first system.',
  topic: { kind: 'system', id: 'ci-topic', label: 'CI topic' },
  kind: 'engine',
  status: 'open',
  identity: {
    kit: {
      version: 'station-kit.v1',
      palette: { ground: 'midnight', accent, ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'ringed-planet' },
      motif: 'constellation',
      motion: 'twinkle',
      cast: { explainer: 'star', skeptic: 'atom' },
    },
  },
});

/**
 * Two room stations beside CI system 0 (authored for CI, never product data), both of rooms the person is in: one with a sky of
 * three stars lit in seven, the other with one lit.
 */
export const VOYAGE_ROOMS = [
  {
    room: roomOf(MEMBER_ROOM_ID, 'CI room', 'mint'),
    placement: { systemId: fixtureId(10) },
    sky: { lit: 3, of: 7, state: 'forming', finished: 0 },
  },
  {
    room: roomOf(SECOND_ROOM_ID, 'CI second room', 'sun'),
    placement: { systemId: fixtureId(10) },
    sky: { lit: 1, of: 7, state: 'forming', finished: 0 },
  },
] as const;

export interface VoyageOptions {
  readonly size?: { width: number; height: number };
  readonly trial?: boolean;
  readonly calm?: boolean;
  /** The app's appearance; the Universe must look the same in both (D-400). */
  readonly appearance?: 'light' | 'dark';
  /** Stamp every frame the scene draws, for {@link frameStamps}. */
  readonly stamps?: boolean;
  /** Count the shader programs WebGL links and frees, for {@link programCounts}. */
  readonly programs?: boolean;
  /** Keep every line the flight line shows, for {@link flightLines}. */
  readonly flightLines?: boolean;
  /**
   * Two room stations beside CI system 0 ({@link VOYAGE_ROOMS}): two rooms the person is in, each with a sky. `'live'`
   * has a Reel on in the member's room (D-268).
   */
  readonly rooms?: boolean | 'live';
  /** Two landmarks earned on CI planet 2 (a gold and a plain), so its pennants stand on its globe. */
  readonly landmarks?: boolean;
  /** A region's preview also holds the same explanation in the other format (a Scroll), as it does when asked for it. */
  readonly alternate?: boolean;
  /** CI system 0 has had nothing new for a month: Lately calms it. */
  readonly quiet?: boolean;
  /** How many unlabelled dust cues the emerging read returns: each is a forming cloud past the systems. */
  readonly dust?: number;
  /** Eight more systems, close together on a grid, so their groups meet on screen (a crowded sky). */
  readonly crowded?: boolean;
  /** An account that has read nothing: the geography is empty (the empty universe); dust gathers only if `dust` says so. */
  readonly empty?: boolean;
  /**
   * The groups read answers with a CI-fixture grouping of the fixture's three systems (#871): "CI supercluster A" holds
   * "CI cluster A1" (CI system 0) and "CI cluster A2" (CI system 2); "CI supercluster B" holds "CI cluster B1" (CI system 3).
   * Without it the read answers as the server does for an account with no groups: empty, so the ladder is as it was.
   */
  readonly groups?: boolean;
  /**
   * With `groups`: CI system 0 has become a galaxy (#975): the groups read names it. Its topics are CI planet 2 and CI planet 3,
   * and CI region 4 to CI region 7 are facets of the first (planets of its star).
   */
  readonly galaxy?: boolean;
  /**
   * With `groups` and `galaxy`: CI system 0's moment (the star it was becoming a galaxy) waits for the person. The moments read
   * lists it until a finish is sent, a claim is granted once, and a finish is recorded as asked; after that the read lists
   * nothing, as the server's does, so a reload does not play it again. Without it the read lists nothing.
   */
  readonly moment?: boolean;
  /**
   * How the person left the Universe a moment ago, as this device remembers it, so a test that is about a place does not
   * fly there first. `'at CI system 0'`: it opens there (at its star or, with `galaxy`, at the galaxy).
   * `'above CI system 0'`: it opens at the whole universe or, with `groups`, at CI supercluster A, which holds that star.
   */
  readonly left?: 'at CI system 0' | 'above CI system 0';
}

/**
 * Stores the view this device remembers, as if the person had left the Universe `daysAgo` days ago with their ship at CI system 0.
 * It is there for the first opening only, so a reload reads what the app itself stored. `'every opening'` puts it back each time.
 */
export const storeLeftView = (
  page: Page,
  daysAgo: number,
  looking: 'at it' | 'at everything',
  before: 'the first opening' | 'every opening' = 'the first opening',
) =>
  page.addInitScript(
    ([key, placeId, days, focusId, always]) => {
      if (!always && window.sessionStorage.getItem('ks-e2e-left') !== null) return;
      window.sessionStorage.setItem('ks-e2e-left', '1');
      window.localStorage.setItem(
        key,
        JSON.stringify({
          focusId,
          landed: false,
          frame: { x: 0, y: 0, scale: 1 },
          lately: false,
          simple: false,
          lastPlace: { id: placeId, label: 'CI system 0', kind: 'system' },
          seenAt: Date.now() - days * 24 * 60 * 60 * 1000,
        }),
      );
    },
    [
      `ks.scope.${fixtureAccount.accountId}:${String(fixtureAccount.privacyEpoch)}.universe.view.v1`,
      fixtureId(10),
      daysAgo,
      looking === 'at it' ? fixtureId(10) : null,
      before === 'every opening',
    ] as const,
  );

/** The ids of the fixture's three systems, as the groups read and the map name them. */
const GROUP_FIXTURE_SYSTEMS = [fixtureId(10), fixtureId(20_000), fixtureId(20_010)] as const;
/** The CI-fixture grouping: the ids and names of its groups. Never product data. */
const GROUP_FIXTURE = {
  superclusters: [
    { id: fixtureId(60_001), name: 'CI supercluster A' },
    { id: fixtureId(60_002), name: 'CI supercluster B' },
  ],
  clusters: [
    { id: fixtureId(60_011), name: 'CI cluster A1', superclusterId: fixtureId(60_001) },
    { id: fixtureId(60_012), name: 'CI cluster A2', superclusterId: fixtureId(60_001) },
    { id: fixtureId(60_021), name: 'CI cluster B1', superclusterId: fixtureId(60_002) },
  ],
  stars: [
    { systemId: GROUP_FIXTURE_SYSTEMS[0], clusterId: fixtureId(60_011) },
    { systemId: GROUP_FIXTURE_SYSTEMS[1], clusterId: fixtureId(60_012) },
    { systemId: GROUP_FIXTURE_SYSTEMS[2], clusterId: fixtureId(60_021) },
  ],
} as const;

/** The galaxy whose moment waits in the fixture (`VoyageOptions.moment`): CI system 0. */
const MOMENT_SYSTEM = GROUP_FIXTURE_SYSTEMS[0];
const MOMENT_SCOPE = { universeId: fixtureAccount.universeId, privacyEpoch: 1 } as const;
const MOMENT_AT = '2026-12-01T10:00:00.000Z';
const MOMENT_CLAIM = {
  id: fixtureId(70_001),
  at: '2026-12-14T09:00:00.000Z',
  until: '2026-12-14T09:00:30.000Z',
} as const;

/** What the server answers to the moments' read, claim and finish; `waiting` says whether CI system 0's moment still waits. */
function momentReply(path: string, body: Record<string, unknown>, waiting: boolean): unknown {
  const base = { version: 'galaxy-moment.v1', scope: MOMENT_SCOPE };
  if (path.endsWith('/read'))
    return {
      ...base,
      readId: body['readId'],
      recordedAt: MOMENT_AT,
      awaiting: waiting ? [{ systemId: MOMENT_SYSTEM, formedAt: MOMENT_AT }] : [],
    };
  if (path.endsWith('/claim'))
    return {
      ...base,
      systemId: body['systemId'],
      recordedAt: MOMENT_CLAIM.at,
      ...(waiting && body['systemId'] === MOMENT_SYSTEM
        ? {
            outcome: 'claimed',
            claimId: MOMENT_CLAIM.id,
            claimedAt: MOMENT_CLAIM.at,
            expiresAt: MOMENT_CLAIM.until,
            replayed: false,
          }
        : { outcome: 'not_claimed', reason: 'finished' }),
    };
  return {
    ...base,
    systemId: body['systemId'],
    claimId: body['claimId'],
    recordedAt: MOMENT_CLAIM.at,
    requestedDisposition: body['disposition'],
    disposition: body['disposition'],
    outcome: 'recorded',
  };
}

/**
 * Stamps each frame the scene draws with the time the browser gave its animation-frame callback (the stamp the 30 fps
 * cap is decided on). A frame is seen through WebGL's `clear`; the ship's layer clears depth again in the same frame,
 * so a frame is counted once per stamp.
 */
export function stampFrames(): void {
  const frames: number[] = [];
  (window as unknown as { __ksFrames: number[] }).__ksFrames = frames;
  let frameStamp: number | null = null;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called back with the right `this` below
  const request = window.requestAnimationFrame;
  window.requestAnimationFrame = (callback) =>
    request.call(window, (stamp) => {
      frameStamp = stamp;
      try {
        callback(stamp);
      } finally {
        frameStamp = null;
      }
    });
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called back with the right `this` below
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, mask: number): void {
    const stamp = frameStamp ?? performance.now();
    if (frames[frames.length - 1] !== stamp) frames.push(stamp);
    clear.call(this, mask);
  };
}

/**
 * Counts the shader programs linked and freed. three.js frees a program when no material uses it any more, so a scene
 * rebuilt in the middle of a flight shows here as programs freed and linked again: a stall of hundreds of milliseconds.
 */
function countPrograms(): void {
  const counts = { linked: 0, deleted: 0 };
  (window as unknown as { __ksPrograms: typeof counts }).__ksPrograms = counts;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called back with the right `this` below
  const link = WebGL2RenderingContext.prototype.linkProgram;
  WebGL2RenderingContext.prototype.linkProgram = function (this: WebGL2RenderingContext, program: WebGLProgram): void {
    counts.linked += 1;
    link.call(this, program);
  };
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called back with the right `this` below
  const remove = WebGL2RenderingContext.prototype.deleteProgram;
  WebGL2RenderingContext.prototype.deleteProgram = function (
    this: WebGL2RenderingContext,
    program: WebGLProgram | null,
  ): void {
    counts.deleted += 1;
    remove.call(this, program);
  };
}

/** The shader programs linked and freed so far (see {@link VoyageOptions.programs}). */
export const programCounts = (page: Page): Promise<{ linked: number; deleted: number }> =>
  page.evaluate(() => ({
    ...(window as unknown as { __ksPrograms: { linked: number; deleted: number } }).__ksPrograms,
  }));

/**
 * Keeps every line the flight line shows, as it appears. A flight lasts a second or two, so a test reads what was said
 * after landing instead of trying to catch it in the air.
 */
function keepFlightLines(): void {
  const lines: string[] = [];
  (window as unknown as { __ksFlightLines: string[] }).__ksFlightLines = lines;
  let before = '';
  new MutationObserver(() => {
    const text = document.querySelector('[data-testid="voyage-flight-line"]')?.textContent ?? '';
    // The line is empty between flights, so two flights to one place in a row are two lines.
    if (text !== '' && before !== text) lines.push(text);
    before = text;
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** The lines the flight line has shown so far (see {@link VoyageOptions.flightLines}). */
export const flightLines = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...(window as unknown as { __ksFlightLines: string[] }).__ksFlightLines]);

/**
 * Keeps every note the note line shows, as it appears. A note stands five seconds, and the browser draws in software, so a
 * test reads what was said afterwards instead of trying to catch it while it stands. Add it with `page.addInitScript`
 * before the page is opened.
 */
export function keepNoteLines(): void {
  const notes: string[] = [];
  (window as unknown as { __ksNotes: string[] }).__ksNotes = notes;
  new MutationObserver(() => {
    const text = document.querySelector('[data-testid="universe-note"]')?.textContent ?? '';
    if (text !== '' && notes[notes.length - 1] !== text) notes.push(text);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** The notes the note line has shown so far, in order (see {@link keepNoteLines}). */
export const notesSeen = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window as unknown as { __ksNotes?: string[] }).__ksNotes ?? [])]);

/** The frame stamps recorded so far (see {@link VoyageOptions.stamps}). */
export const frameStamps = (page: Page): Promise<number[]> =>
  page.evaluate(() => [...(window as unknown as { __ksFrames: number[] }).__ksFrames]);

/**
 * One line about the frames drawn between two stamps' indices, in the readout's terms: frames a second, the share of
 * gaps of at most 51 ms (one missed refresh at the 30 fps cap) and the longest gap. Reported, never asserted: this
 * browser draws in software.
 */
export function frameLine(stamps: readonly number[]): string {
  const gaps = stamps.slice(1).map((stamp, index) => stamp - stamps[index]!);
  if (gaps.length === 0) return 'no frames';
  const seconds = (stamps[stamps.length - 1]! - stamps[0]!) / 1000;
  const onTime = gaps.filter((gap) => gap <= 51).length / gaps.length;
  return `${(gaps.length / seconds).toFixed(0)} fps · ${(onTime * 100).toFixed(0)}% on time · longest ${Math.max(...gaps).toFixed(0)} ms`;
}

/** Screenshots are written only when `KS_UNIVERSE_SHOTS` names a folder (outside the repository). */
export async function shot(page: Page, name: string): Promise<void> {
  const folder = process.env['KS_UNIVERSE_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

/**
 * Routes every read to the fixture, records each `/v1` path the page sends into `paths`, and opens `/universe`.
 * `trial: false` leaves the switch off; `calm` turns on reduced motion.
 */
export async function openVoyage(page: Page, paths: string[], options: VoyageOptions = {}): Promise<void> {
  // Three systems, and a planet with four formed regions.
  const world =
    options.empty === true
      ? sceneFixture(0, options.dust ?? 0)
      : options.crowded === true
        ? sceneFixture(5, options.dust ?? 0, 3, 8, { columns: 3, spacing: 330 })
        : sceneFixture(5, options.dust ?? 0, 3, 2);
  if (options.landmarks === true) {
    const earned = { revision: 1, earnedAt: '2026-11-01T00:00:00.000Z', topicId: 'earth.seasons' };
    world.collection.landmarks = [
      { ...earned, key: 'the-leaning-axis', name: 'The Leaning Axis', tier: 'gold', assetId: fixtureId(500) },
      { ...earned, key: 'the-turning-halves', name: 'The Turning Halves', tier: 'plain', assetId: fixtureId(501) },
    ];
    world.collection.planets = [{ id: fixtureId(12), topicId: 'earth.seasons' }];
  }
  if (options.groups === true) {
    world.groups.superclusters.push(...GROUP_FIXTURE.superclusters);
    world.groups.clusters.push(...GROUP_FIXTURE.clusters);
    world.groups.stars.push(...GROUP_FIXTURE.stars);
    if (options.galaxy === true)
      world.groups.galaxies.push({ systemId: GROUP_FIXTURE_SYSTEMS[0], formedAt: '2026-12-01T10:00:00.000Z' });
  }
  if (options.quiet === true)
    for (const place of world.descriptors)
      if (place.kind === 'system') place.activity = { availability: 'available', state: 'quiet' };
  if (options.rooms !== undefined && options.rooms !== false) {
    const [member, second] = VOYAGE_ROOMS;
    const rooms = options.rooms === 'live' ? [{ ...member, live: 'reel' }, second] : [member, second];
    world.stations.push(...(rooms as unknown as typeof world.stations));
  }
  await page.setViewportSize(options.size ?? { width: 390, height: 844 });
  if (options.calm === true) await page.emulateMedia({ reducedMotion: 'reduce' });
  const preferences = {
    universeTrial: options.trial !== false,
    universeFrameRate: options.trial !== false,
    ...(options.appearance ? { appearance: options.appearance } : {}),
  };
  await page.addInitScript(
    (stored) => window.localStorage.setItem('ks.device.preferences', stored),
    JSON.stringify(preferences),
  );
  if (options.left !== undefined)
    await storeLeftView(page, 0, options.left === 'at CI system 0' ? 'at it' : 'at everything');
  if (options.stamps === true) await page.addInitScript(stampFrames);
  if (options.programs === true) await page.addInitScript(countPrograms);
  if (options.flightLines === true) await page.addInitScript(keepFlightLines);
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account: fixtureAccount, client: 'web', expiresAt: '2099-10-21T00:00:00.000Z' } }),
  );
  // The person's moments, as the server keeps them: one waits until it is finished on this device.
  let momentFinished = false;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (path === '/v1/privacy/recording/read')
      return route.fulfill({
        json: {
          ...body,
          scope: { accountId: fixtureAccount.accountId, privacyEpoch: 1 },
          revision: 0,
          policy: { on: true, generation: 1 },
        },
      });
    if (!isInboxPath(path) || path === '/v1/rooms/stations') paths.push(path);
    if (path.startsWith('/v1/universe/galaxy-moments/')) {
      const reply = momentReply(path, body, options.moment === true && !momentFinished);
      if (path.endsWith('/finish')) momentFinished = true;
      return route.fulfill({ json: reply });
    }
    if (path === '/v1/rooms/stations') return route.fulfill({ json: world.reply(path, body) });
    if (isInboxPath(path)) return route.fulfill({ json: emptyInbox(path, body, fixtureAccount.accountId) });
    if (path.endsWith('/region/preview'))
      return route.fulfill({
        json: {
          // The request's `alternate: true` asks for a twin; echoing it back is not one.
          ...Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'alternate')),
          scope: { universeId: fixtureAccount.universeId, privacyEpoch: 1, personalWatermark: 40 },
          recordedAt: '2026-10-22T00:00:00.000Z',
          geographyRevision: 3,
          status: 'available',
          encounter: {
            assetId: '0199a000-0000-7000-8000-000000000500',
            assetRevision: 1,
            metadata: {
              kind: 'reel',
              title: 'CI card title',
              summary: 'Authored fixture text, not generated content.',
              language: 'en',
            },
          },
          ...(options.alternate === true && body['alternate'] === true
            ? {
                alternate: {
                  assetId: '0199a000-0000-7000-8000-000000000501',
                  assetRevision: 1,
                  metadata: {
                    kind: 'scroll',
                    title: 'CI card title, as a Scroll',
                    summary: 'Authored fixture text, not generated content.',
                    language: 'en',
                  },
                },
              }
            : {}),
        },
      });
    if (path.endsWith('/formation/read'))
      return route.fulfill({
        json: {
          ...body,
          scope: { universeId: fixtureAccount.universeId, privacyEpoch: 1, personalWatermark: 40 },
          recordedAt: '2026-10-22T00:00:00.000Z',
          currentGeography: { revision: 3, structureRevision: 3, activityRevision: 0 },
          sceneRevision: 7,
          status: 'unavailable',
          reason: 'temporarily_unavailable',
        },
      });
    return route.fulfill({ json: world.reply(path, body) });
  });
  await answerAccess(page);
  await page.goto('/universe');
}

/**
 * Lets the member's room ({@link MEMBER_ROOM_ID}) open from its station: every read and command of the room screen (its channel list,
 * its people, General, the read marks, presence) is answered the way the room fixtures answer them. The Universe's own reads, the
 * station read and the room list stay the Universe's. Call it after {@link openVoyage}.
 */
export async function serveStationRoom(page: Page): Promise<void> {
  await serveRoom(
    page,
    { others: 1, lastMessageMinutesAgo: 5, noticeSeen: true },
    {
      room: { roomId: MEMBER_ROOM_ID, name: 'CI room' },
      passThrough: (path) => !path.startsWith('/v1/rooms/') || isInboxPath(path),
    },
  );
}

/**
 * Waits until no flight is under way: the screen says where a flight is going while it flies, and a tap then skips it
 * instead of reaching a place, so a test taps a place only once it has landed.
 */
export const landed = (page: Page): Promise<void> =>
  expect(page.getByTestId('voyage-flight')).toHaveCount(0, { timeout: 30_000 });

/**
 * Does what starts a flight, and waits until that flight has begun and has landed. The view changes before the flight starts, so
 * {@link landed} alone can answer before takeoff. That it began is read from the lines kept so far, which stay after a landing:
 * open with {@link VoyageOptions.flightLines}.
 */
export async function fly(page: Page, start: () => Promise<void>): Promise<void> {
  const before = (await flightLines(page)).length;
  await start();
  await expect.poll(async () => (await flightLines(page)).length, { timeout: 30_000 }).toBeGreaterThan(before);
  await landed(page);
}

/** The readout's two lines as one, for the pull request. */
export const readoutOf = async (page: Page): Promise<string> =>
  (await page.getByTestId('universe-frame-rate').innerText()).replace(/\s+/g, ' ');

/** The level rail at the right edge, and the stop it has current. */
export const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
export const current = (page: Page) => rail(page).locator('[aria-current="true"]');

/** Where a stop is: the rail's current stop, once the flight there has landed. */
export async function at(page: Page, stop: string): Promise<void> {
  await expect(current(page)).toHaveAttribute('aria-label', `Go to ${stop}`, { timeout: 30_000 });
  await landed(page);
}

/** A key pressed after the stage has been given the keyboard. */
export async function press(page: Page, key: string): Promise<void> {
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press(key);
}

/**
 * What the Universe screen paints, in page order, from the element that carries its appearance: the colour of each visible
 * piece of text, each background that is not transparent, each border that has a width, and each SVG shape's fill and
 * stroke. The rest of the app follows the appearance; this screen does not (D-400). The words of the frame-rate readout
 * change with time, so it is left out. A gradient's id carries React's generated part (`voyage-scene-r5-tint`, and after
 * `r9` comes `ra`), which shifts when anything else on the page mounts a moment earlier in one load than in the other, so
 * that part is dropped: the comparison is about colours, not ids (#1006).
 */
export const paintedColours = (page: Page): Promise<string[]> =>
  page.getByTestId('voyage-stage').evaluate((stage) => {
    const screen = stage.closest('[data-ks-appearance]') ?? stage;
    const painted: string[] = [];
    const withoutGeneratedIds = (paint: string) => paint.replace(/(url\("#[^"]*?)-r[0-9a-v]+-/g, '$1-r-');
    for (const element of screen.querySelectorAll<HTMLElement | SVGElement>('*')) {
      if (element.closest('[data-testid="universe-frame-rate"]')) continue;
      if (!element.checkVisibility() || element.getBoundingClientRect().width === 0) continue;
      const style = getComputedStyle(element);
      const name = element.tagName.toLowerCase();
      const ownText = [...element.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? '').trim());
      if (ownText) painted.push(`${name} "${(element.textContent ?? '').trim().slice(0, 24)}" text ${style.color}`);
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') painted.push(`${name} background ${style.backgroundColor}`);
      if (parseFloat(style.borderTopWidth) > 0) painted.push(`${name} border ${style.borderTopColor}`);
      if (element instanceof SVGElement && name !== 'svg')
        painted.push(withoutGeneratedIds(`${name} fill ${style.fill} stroke ${style.stroke}`));
    }
    return painted;
  });
