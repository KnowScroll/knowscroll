import { expect, type Page } from '@playwright/test';
import document from '@knowscroll/scroll-model/fixtures/spring-neap-tides.json';
import {
  declaredCoverSchemas,
  OFFER_COVER_V3_SCHEMA,
  type EncounterOffer,
  type ExposureContextResponse,
  type ScrollResults,
} from '@knowscroll/contracts';
import {
  beatsOfV3,
  callsOf,
  coverFrameOfV3,
  coverOf as firstPictureOf,
  readingMinutesOf,
  tallyOf,
  type LivePicture,
  type PictureStyleId,
  type Scroll,
  type ScrollDocumentV2,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';

export const id = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

export interface EncounterFixtureOptions {
  /** Compose a direct reader with a room or Talk fixture; unmatched routes pass to that fixture. */
  readonly fallback?: boolean;
  readonly viewport?: { readonly width: number; readonly height: number };
  /** Makes the current encounter Part 1 of a series, with Part 2 next and the other format ready. */
  readonly series?: boolean;
  /** A different Scroll document to serve for every Scroll offer (the labelled v2 fixture); the default is the v1 fixture. */
  readonly scrollDocument?: Record<string, unknown>;
  /** The title of the first offer, which the served Scroll document takes too (a short one and a long one lay the reader's bar out differently). */
  readonly firstTitle?: string;
  /**
   * What the context says is liked, saved and hidden, read each time the context is read: a spec that answers
   * `/v1/actions` (`answerActions`) changes it, so the reconciliation that follows an action finds the new state.
   */
  readonly actions?: { saved: boolean; liked: boolean; hidden: boolean };
  /**
   * Whether the Keep reads say the Scroll is saved (the default, as the Saved list is read) or not: a Scroll opened by
   * its address has its Save pressed or not from this.
   */
  readonly kept?: boolean;
  /**
   * Serves a Scroll or a Reel opened by its address (`/scroll/<id>`, `/reel/<id>`): a direct open and activation with no
   * session, and a series of `parts` of them that the context counts and links (each Part has the Part before and the
   * Part after it). One part is no series.
   */
  readonly direct?: { readonly parts: number };
  /**
   * Covers, as the server sends them: a Scroll offer carries one to a client that declared `offer-cover.v1` or
   * `offer-cover.v2` (the newest it named), and none to a client that did not (the server also sends none when a document
   * cannot make one). A v2 document's cover has its first stage frame; a document v3's, only under `offer-cover.v2`, its
   * first picture in the state its first beat shows. Alone, an offer is dealt as a hand of one cover. With `hand`, every
   * open of discovery (and every move to a new subject) deals a new hand: that many distinct Scrolls, the first as the
   * offer and the rest as buffered offers; each Scroll activates and serves its own document. `absent` sends Scroll
   * offers with no cover, as a server that predates covers does, so the page's fallback (a Scroll with no cover opens
   * at once) can be proven. `others` are the stories whose covers follow the first one; each needs its own drawings.
   */
  readonly covers?: { readonly hand?: number; readonly absent?: true; readonly others?: readonly object[] };
  /**
   * The picture style the server sends with each Scroll (D-455) and with a cover that carries a picture (#895), as it does
   * for a Scroll with a topic. Absent, as for a Scroll with none: the pictures are drawn as they always were.
   */
  readonly pictureStyle?: PictureStyleId;
  /**
   * The live code programs the server sends with each Scroll's document (#895, D-480), as it does in a world whose switch is on to a
   * client that declared `livePictures: 1`. Absent, as in every other world: the pictures are drawn as they always were.
   */
  readonly livePictures?: readonly LivePicture[];
  /**
   * What this device has chosen in Account, written before the page loads and only where nothing is stored yet, so
   * the app's own later writes survive a reload (`{ textSize: 'largest' }`, for instance).
   */
  readonly devicePreferences?: Record<string, unknown>;
  /**
   * What `GET /v1/account/features` says about the Scrolls made to order (D-436): on (the default, so the specs that exercise Ask
   * from here keep doing so) or off (`false`: the app shows no way into them). The answer is authored here, so this proves what the
   * screen does with it, not what the API decides.
   */
  readonly madeToOrder?: boolean;
  /** Play on the served v2 Scroll: whether recording is paused (D-083). */
  readonly play?: { readonly recordingPaused?: boolean };
  /**
   * The content-request routes (Ask from here, D1): what the status read answers for a request made on this page. The
   * answers are authored here, so this proves what the screen does with them, not what the server decides.
   */
  readonly requests?: {
    /** Where the request stands: preparing (the default), ready, or closed as could-not-prepare. */
    readonly outcome?:
      'preparing' | 'ready' | 'could_not_prepare' | 'person_cap_full' | 'world_cap_full' | 'ask_orders_off';
    /** A measured usual wait in seconds; absent, as it is until five orders have finished. */
    readonly typicalSeconds?: number;
  };
  /**
   * The Quick answer routes (V3 D2, D-253): what the ask is answered with and what the status read says. The answers are
   * authored here, so this proves what the screen does with them, not what a model says.
   */
  readonly quickAnswers?: {
    /** What the ask is answered with: accepted (the default) or an honest "not now". */
    readonly ask?: 'accepted' | 'not_available' | 'person_limit';
    /** How many status reads say "waiting" before the answer is there (default 0: the first read has it). */
    readonly waits?: number;
    /** Whether what the person has read so far covers the question (default true). */
    readonly covered?: boolean;
    /** The status read ends as unavailable instead of answered. */
    readonly fails?: boolean;
  };
}

/**
 * Opens the cover Explore is showing, as a person does: Read (or Continue, for a Scroll read part of the way). Explore
 * offers every Scroll as a cover, so a spec that wants the reader arrives on a cover first.
 */
export async function readCover(page: Page) {
  const read = page.getByTestId('essay-cover-read').or(page.getByTestId('story-cover-read'));
  await expect(read).toBeVisible();
  await read.click();
}

/** Actual production-export UI with explicitly labelled HTTP fixtures, not backend/provider acceptance. */
export async function encounterFixture(page: Page, kind: 'scroll' | 'reel', options: EncounterFixtureOptions = {}) {
  await page.setViewportSize(options.viewport ?? { width: 390, height: 844 });
  if (options.devicePreferences !== undefined)
    await page.addInitScript(
      ([key, value]) => {
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
      },
      ['ks.device.preferences', JSON.stringify(options.devicePreferences)] as const,
    );
  const series = options.series === true;
  const other = kind === 'scroll' ? 'reel' : 'scroll';
  const variantsOf = (n: number): EncounterOffer['variants'] =>
    series
      ? [{ kind: other, status: 'ready', assetId: id(500 + n), assetRevision: document.revision }]
      : [{ kind: other, status: 'unavailable' }];
  let current = 0;
  let intentRevision = 1;
  /** How many hands discovery has dealt: hand `k` is the Scrolls from `k * size` on. */
  let dealt = 0;
  const handSize = options.covers?.hand;
  let declaredCovers: ReturnType<typeof declaredCoverSchemas> = [];
  /** The Part each entry is, once a series step has been taken to it (the first is Part 1). */
  const partOf = new Map<number, number>();
  const partAt = (n: number) => partOf.get(n) ?? 1;
  let saved = options.kept ?? true;
  const commands: { path: string; body: Record<string, unknown> }[] = [];
  /** Every observation event the page sent, in order. */
  const observed: { kind: string; exposureId: string; payload: Record<string, unknown> }[] = [];
  const served = options.scrollDocument ?? document;
  // Only a v2 document has stops; the v1 fixtures have no call to play. The Final call is a call like the others.
  const playable = 'stops' in served ? (served as unknown as ScrollDocumentV2) : undefined;
  // A document v3 has beats and a picture instead.
  const pictured = 'sections' in served && 'pictures' in served ? (served as unknown as ScrollDocumentV3) : undefined;
  // A v4 has paragraphs and a staging. The server sends its title and line as the offer's own words.
  const story = 'staging' in served ? (served as unknown as Scroll) : undefined;
  const callIts = playable === undefined ? [] : callsOf(playable);
  const isFinal = (stopId: string) => callIts.find((call) => call.id === stopId)?.kind === 'final_call';
  /** The calls the play routes hold (Ask's waiting puzzle locks them), judged as the server judges a revision. */
  const kept: { stopId: string; option: number; correct: boolean }[] = [];
  const resultsFor = (assetId: unknown, revision: unknown): ScrollResults => {
    const final = kept.find((lock) => isFinal(lock.stopId));
    return {
      assetId: String(assetId),
      revision: Number(revision),
      calls: kept.map((lock) => ({ ...lock })),
      ...tallyOf(kept.map((lock) => ({ correct: lock.correct, finalCall: isFinal(lock.stopId) }))),
      ...(final === undefined || playable?.landmark === undefined
        ? {}
        : { landmark: { ...playable.landmark, tier: final.correct ? ('gold' as const) : ('plain' as const) } }),
    };
  };
  /** What the request routes answer, and what the page asked of them. */
  const requestState = { outcome: options.requests?.outcome ?? 'preparing', requestId: id(900), retried: false };
  const requestStatus = () => {
    const base = {
      version: 'content-request-status.v1',
      requestId: requestState.requestId,
      privacyEpoch: 1,
      requestRevision: requestState.retried ? 3 : 1,
      revision: 1,
      createdAt: '2026-10-20T10:00:00.000Z',
      updatedAt: '2026-10-20T10:00:00.000Z',
    };
    if (requestState.outcome === 'ready')
      return {
        ...base,
        status: 'ready',
        content: {
          assetId: id(950),
          assetRevision: document.revision,
          explanationUnitId: 'ci-ask-order',
          metadata: { kind: 'scroll', title: 'Why the far side stays cold', summary: 'CI ask order', language: 'en' },
        },
      };
    if (requestState.outcome === 'could_not_prepare' && !requestState.retried)
      return { ...base, status: 'unavailable', reason: 'could_not_prepare' };
    // The three limits that close a question asked from a Scroll (D-387).
    const limits = {
      person_cap_full: { kind: 'person', perDay: 5 },
      world_cap_full: { kind: 'world' },
      ask_orders_off: { kind: 'off' },
    } as const;
    if (requestState.outcome in limits)
      return {
        ...base,
        status: 'unavailable',
        reason: 'budget_unavailable',
        limit: limits[requestState.outcome as keyof typeof limits],
        // Closed just now: "today" and "tomorrow" are true only on the day it closed.
        updatedAt: new Date().toISOString(),
      };
    return {
      ...base,
      status: 'preparing',
      phase: 'preparing',
      ...(options.requests?.typicalSeconds === undefined ? {} : { typicalSeconds: options.requests.typicalSeconds }),
    };
  };
  /** What the Quick answer routes answer. The first ask is answer 1; a follow-up is answer 2. */
  const quick = { asked: 0, reads: new Map<string, number>(), dismissed: new Set<string>() };
  const quickAnswerId = (n: number) => id(960 + n);
  const quickStatus = (quickId: string) => {
    const reads = (quick.reads.get(quickId) ?? 0) + 1;
    quick.reads.set(quickId, reads);
    const base = { version: 'quick-answer-status.v1', quickAnswerId: quickId, privacyEpoch: 1 };
    if (reads <= (options.quickAnswers?.waits ?? 0)) return { ...base, status: 'waiting' };
    if (options.quickAnswers?.fails === true) return { ...base, status: 'unavailable', reason: 'could_not_answer' };
    const covered = options.quickAnswers?.covered !== false;
    return {
      ...base,
      status: 'answered',
      label: 'Quick answer · not a checked Scroll',
      question: quickId === quickAnswerId(2) ? 'And what does that change?' : 'Why does it keep pointing the same way?',
      answer: covered
        ? 'Nothing turns the axis during a year, so it keeps its direction as Earth goes round the Sun.'
        : 'What the Scroll has said so far does not answer that. A full Scroll would.',
      covered,
    };
  };
  const recording = options.play?.recordingPaused === true ? { on: false, generation: 2 } : { on: true, generation: 1 };
  const otherAt = (n: number) => options.covers?.others?.[n - 1] as Scroll | undefined;
  const storyAt = (n: number) => otherAt(n) ?? story;
  /**
   * What a Scroll offer shows before it opens, from the document served for it and the cover the session declared: a v2
   * essay has its read-stop count and no figure (its stage is not drawn, #835); a document v3's picture is sent only under
   * `offer-cover.v2`, as the server does.
   */
  const coverOf = (n: number): NonNullable<EncounterOffer['cover']> => {
    const told = storyAt(n);
    if (told !== undefined)
      return {
        version: OFFER_COVER_V3_SCHEMA,
        readingMinutes: readingMinutesOf(told),
        paragraphs: told.paragraphs.length,
        picture: firstPictureOf(told),
      };
    const declaredCover = declaredCovers.find((version) => version !== OFFER_COVER_V3_SCHEMA);
    const figure =
      playable === undefined && declaredCover === 'offer-cover.v2' && pictured !== undefined
        ? coverFrameOfV3(pictured)
        : undefined;
    const readStops = playable?.stops.length ?? (pictured === undefined ? undefined : beatsOfV3(pictured).length);
    return {
      version: declaredCover ?? 'offer-cover.v1',
      kicker: `CI cover kicker ${String(n + 1)}`,
      readingMinutes: 4 + n,
      ...(readStops === undefined ? {} : { readStops }),
      ...(figure === undefined ? {} : { figure }),
      ...(figure === undefined || options.pictureStyle === undefined ? {} : { pictureStyle: options.pictureStyle }),
    };
  };
  /** A v4 Scroll has one kind of cover, and an older one never has that kind. */
  const coverIsDeclared = () =>
    declaredCovers.some((version) => (version === OFFER_COVER_V3_SCHEMA) === (story !== undefined));
  const offer = (n: number): EncounterOffer => ({
    offerId: id(100 + n),
    decisionId: id(200 + n),
    assetId: id(300 + n),
    assetRevision: document.revision,
    explanationUnitId: `ci-fixture-${String(n)}`,
    metadata: {
      kind,
      title:
        n === 0 && (options.firstTitle ?? story?.title) !== undefined
          ? (options.firstTitle ?? story?.title ?? '')
          : (otherAt(n)?.title ?? `CI encounter fixture ${String(n + 1)}`),
      summary: storyAt(n)?.dek ?? 'HTTP fixture only',
      language: 'en',
    },
    ...(options.covers?.absent !== true && coverIsDeclared() && kind === 'scroll' ? { cover: coverOf(n) } : {}),
    relation:
      partAt(n) > 1
        ? { kind: 'series_step', seriesId: 'ci-series', seriesRevision: 1, part: partAt(n) }
        : { kind: 'discovery' },
    variants: variantsOf(n),
  });
  /** The offers after the first of a hand: none unless the fixture deals real hands. */
  const buffered = (): EncounterOffer[] =>
    handSize === undefined ? [] : Array.from({ length: handSize - 1 }, (_, i) => offer(current + 1 + i));
  const directContext = (
    n: number,
    direct: NonNullable<EncounterFixtureOptions['direct']>,
  ): ExposureContextResponse => {
    const link = (target: number, base: number) => ({
      status: 'ready' as const,
      linkId: id(base + target),
      target: { assetId: id(300 + target), assetRevision: document.revision },
      metadata: {
        kind,
        title: `CI encounter fixture ${String(target + 1)}`,
        summary: 'CI series link',
        language: 'en',
      },
    });
    const none = { status: 'unavailable' as const, reason: 'series_boundary' as const };
    const seriesId = 'ci-series';
    return {
      exposureId: id(400 + n),
      assetId: id(300 + n),
      assetRevision: document.revision,
      revision: 1,
      actions: { ...(options.actions ?? { saved: false, liked: false, hidden: false }) },
      ...(direct.parts > 1 ? { series: { seriesId, seriesRevision: 1, part: n + 1, total: direct.parts } } : {}),
      variants: [{ kind: other, status: 'unavailable' }],
      continuations: {
        seriesPrevious:
          n > 0
            ? { ...link(n - 1, 700), relation: { kind: 'series_step', seriesId, seriesRevision: 1, part: n } }
            : none,
        seriesNext:
          n + 1 < direct.parts
            ? { ...link(n + 1, 700), relation: { kind: 'series_step', seriesId, seriesRevision: 1, part: n + 2 } }
            : none,
        related: { status: 'unavailable', reason: 'no_related_ready' },
      },
    };
  };
  await page.route('**/auth/session', (route) =>
    route.fulfill({
      json: {
        account: { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'fixture@encounter.test' },
        client: 'web',
        expiresAt: '2099-10-20T10:00:00.000Z',
      },
    }),
  );
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    // A session declares what it can draw when it opens; a move within it carries no declaration and keeps that one.
    if (path === '/v1/experience/open')
      declaredCovers = declaredCoverSchemas(
        (body.capabilities as { documentSchemas?: string[] } | undefined)?.documentSchemas ?? [],
      );
    if (path === '/v1/account/features') {
      await route.fulfill({
        json: { version: 'account-features.v1', madeToOrder: options.madeToOrder !== false },
        headers: { 'cache-control': 'private, no-store' },
      });
      return;
    }
    if (path === '/v1/privacy/recording/read') {
      await route.fulfill({
        json: {
          version: 'recording-policy.v1',
          ...body,
          scope: { accountId: id(1), privacyEpoch: 1 },
          revision: 0,
          policy: recording,
        },
      });
      return;
    }
    if (path === '/v1/content/requests' && request.method() === 'POST') {
      commands.push({ path, body });
      await route.fulfill({
        json: {
          version: 'content-request-receipt.v1',
          commandId: body.commandId,
          requestId: requestState.requestId,
          recordedAt: '2026-10-20T10:00:00.000Z',
          privacyEpoch: 1,
          revision: 1,
          replayed: false,
          outcome: 'accepted',
        },
      });
      return;
    }
    if (path.startsWith('/v1/content/requests/') && request.method() === 'GET') {
      await route.fulfill({ json: requestStatus() });
      return;
    }
    if (path === '/v1/content/requests/retry') {
      commands.push({ path, body });
      requestState.retried = true;
      await route.fulfill({
        json: {
          version: 'content-request-retry-receipt.v1',
          commandId: body.commandId,
          requestId: body.requestId,
          recordedAt: '2026-10-20T10:00:00.000Z',
          privacyEpoch: 1,
          revision: 2,
          replayed: false,
          outcome: 'retrying',
        },
      });
      return;
    }
    if (path === '/v1/content/requests/cancel') {
      commands.push({ path, body });
      await route.fulfill({
        json: {
          version: 'content-request-cancel-receipt.v1',
          commandId: body.commandId,
          requestId: body.requestId,
          recordedAt: '2026-10-20T10:00:00.000Z',
          privacyEpoch: 1,
          revision: 2,
          replayed: false,
          outcome: 'cancelled',
        },
      });
      return;
    }
    if (path === '/v1/quick-answers' && request.method() === 'POST') {
      commands.push({ path, body });
      const asking = options.quickAnswers?.ask ?? 'accepted';
      if (asking !== 'accepted') {
        await route.fulfill({
          json: { version: 'quick-answer-receipt.v1', outcome: 'unavailable', reason: asking },
        });
        return;
      }
      quick.asked += 1;
      await route.fulfill({
        json: {
          version: 'quick-answer-receipt.v1',
          outcome: 'accepted',
          commandId: body.commandId,
          quickAnswerId: quickAnswerId(quick.asked),
          recordedAt: '2026-10-20T10:00:00.000Z',
          privacyEpoch: 1,
          replayed: false,
        },
      });
      return;
    }
    if (path === '/v1/quick-answers/dismiss') {
      commands.push({ path, body });
      quick.dismissed.add(String(body.quickAnswerId));
      await route.fulfill({
        json: { version: 'quick-answer-dismissed.v1', quickAnswerId: body.quickAnswerId },
      });
      return;
    }
    if (path.startsWith('/v1/quick-answers/') && request.method() === 'GET') {
      const quickId = path.slice('/v1/quick-answers/'.length);
      await route.fulfill({ json: quickStatus(quickId) });
      return;
    }
    if (path === '/v1/feedback/content-errors') {
      commands.push({ path, body });
      await route.fulfill({
        json: { commandId: body.commandId, reportId: id(980), receivedAt: '2026-10-20T10:00:00.000Z', replayed: false },
      });
      return;
    }
    if (path === '/v1/play/results/read') {
      commands.push({ path, body });
      await route.fulfill({ json: resultsFor(body.assetId, body.revision) });
      return;
    }
    if (path === '/v1/play/calls/lock') {
      commands.push({ path, body });
      const call = callIts.find((candidate) => candidate.id === body.stopId);
      if (call === undefined || recording.on === false) {
        await route.fulfill({ status: 404, json: {} });
        return;
      }
      let standing = kept.find((lock) => lock.stopId === body.stopId);
      const newlyLocked = standing === undefined;
      if (standing === undefined) {
        standing = { stopId: call.id, option: Number(body.option), correct: Number(body.option) === call.answer };
        kept.push(standing);
      }
      await route.fulfill({
        json: {
          recorded: true,
          commandId: body.commandId,
          assetId: body.assetId,
          revision: body.revision,
          stopId: standing.stopId,
          option: standing.option,
          correct: standing.correct,
          newlyLocked,
          results: resultsFor(body.assetId, body.revision),
          replayed: false,
        },
      });
      return;
    }
    if (options.direct !== undefined && path === '/v1/experience/open') {
      commands.push({ path, body });
      // The asset ids of the fixture count up from 300: the position in the series is the last digits.
      const n = Number(String((body.target as { assetId: string }).assetId).slice(-12)) - 300;
      current = n;
      await route.fulfill({
        json: {
          commandId: body.commandId,
          exposureId: id(400 + n),
          assetId: id(300 + n),
          assetRevision: document.revision,
          kind,
          openedAt: '2026-10-20T10:00:00.000Z',
          replayed: false,
          revision: 1,
        },
      });
      return;
    }
    if (options.direct !== undefined && path === '/v1/experience/activate') {
      commands.push({ path, body });
      await route.fulfill({
        json: {
          commandId: body.commandId,
          exposureId: body.exposureId,
          activatedAt: '2026-10-20T10:00:00.000Z',
          revision: 1,
          replayed: false,
        },
      });
      return;
    }
    if (path === '/v1/experience/open' || path === '/v1/experience/navigate') {
      commands.push({ path, body });
      const intent = body.intent as { mode?: string; direction?: string } | undefined;
      const newHand =
        handSize !== undefined &&
        (path.endsWith('/open') ? (body.target as { kind?: string }).kind === 'discover' : intent?.mode === 'vertical');
      if (newHand) {
        // A new hand: the Scrolls after the last one dealt, so every offer is distinct across hands.
        current = dealt * handSize;
        dealt += 1;
        intentRevision += 1;
      } else if (path.endsWith('/navigate')) {
        const before = current;
        current =
          series && intent?.mode === 'series' && intent.direction === 'previous'
            ? Math.max(0, current - 1)
            : current + 1;
        intentRevision += 1;
        // A series step to the next Part names its Part (the way the server's offer does); anything else is a new subject.
        if (series && intent?.mode === 'series' && intent.direction !== 'previous')
          partOf.set(current, partAt(before) + 1);
      }
      await route.fulfill({
        json: {
          commandId: body.commandId,
          sessionId: id(3),
          intentRevision,
          revision: intentRevision,
          decisionId: id(4),
          replayed: false,
          status: 'ready',
          offer: offer(current),
          bufferedOffers: buffered(),
        },
      });
      return;
    }
    if (path === '/v1/experience/activate') {
      commands.push({ path, body });
      // In a hand any of its Scrolls can be the one opened; the offer the page names says which.
      const opened =
        handSize === undefined
          ? current
          : Number(String((body.target as { offerId: string }).offerId).slice(-12)) - 100;
      await route.fulfill({
        json: {
          commandId: body.commandId,
          sessionId: id(3),
          intentRevision,
          offerId: offer(opened).offerId,
          exposureId: id(400 + opened),
          assetId: offer(opened).assetId,
          assetRevision: document.revision,
          kind,
          activatedAt: '2026-10-20T10:00:00.000Z',
          revision: intentRevision,
          replayed: false,
        },
      });
      return;
    }
    if (path.endsWith('/context')) {
      const n = Number(path.split('/').at(-2)!.slice(-12)) - 400;
      if (options.direct !== undefined) {
        await route.fulfill({ json: directContext(n, options.direct) });
        return;
      }
      const context: ExposureContextResponse = {
        exposureId: id(400 + n),
        assetId: offer(n).assetId,
        assetRevision: document.revision,
        revision: intentRevision,
        session: { sessionId: id(3), intentRevision },
        actions: { ...(options.actions ?? { saved: false, liked: false, hidden: false }) },
        ...(series ? { series: { seriesId: 'ci-series', seriesRevision: 1, part: partAt(n), total: 2 } } : {}),
        variants: variantsOf(n),
        continuations: {
          seriesPrevious:
            series && partAt(n) > 1
              ? {
                  status: 'ready',
                  linkId: id(600 + n),
                  target: { assetId: id(299 + n), assetRevision: document.revision },
                  metadata: { kind, title: 'CI series part 1', summary: 'CI series link', language: 'en' },
                  relation: { kind: 'series_step', seriesId: 'ci-series', seriesRevision: 1, part: partAt(n) - 1 },
                }
              : { status: 'unavailable', reason: 'series_boundary' },
          seriesNext: series
            ? {
                status: 'ready',
                linkId: id(700 + n),
                target: { assetId: id(301 + n), assetRevision: document.revision },
                metadata: { kind, title: 'CI series part 2', summary: 'CI series link', language: 'en' },
                relation: { kind: 'series_step', seriesId: 'ci-series', seriesRevision: 1, part: 2 },
              }
            : { status: 'unavailable', reason: 'series_boundary' },
          related:
            kind === 'reel' || series
              ? {
                  status: 'ready',
                  linkId: id(800 + n),
                  target: { assetId: id(301 + n), assetRevision: document.revision },
                  metadata: {
                    kind: 'reel',
                    title: `CI encounter fixture ${String(n + 2)}`,
                    summary: 'CI related link',
                    language: 'en',
                  },
                  relation: { kind: 'related_move', label: 'CI related angle' },
                }
              : { status: 'unavailable', reason: 'no_related_ready' },
        },
      };
      await route.fulfill({ json: context });
      return;
    }
    if (path === '/v1/media/grants') {
      await route.fulfill({
        json: {
          document: {
            schemaVersion: 'reel-document.v1',
            assetId: offer(current).assetId,
            revision: document.revision,
            title: offer(current).metadata.title,
            summary: 'CI gesture fixture; no decoded playback claimed',
            language: 'en',
            truthLabel: 'generated',
            fixture: true,
            captions: 'burned_in',
            mediaKey: `sha256/aa/${'a'.repeat(64)}.mp4`,
            durationMs: 20000,
            width: 1080,
            height: 1920,
          },
          path: '/media/gesture-fixture',
          expiresAt: '2099-10-20T18:00:00.000Z',
        },
      });
      return;
    }
    if (path.endsWith('/document')) {
      const n = Number(path.split('/').at(-2)!.slice(-12)) - 400;
      await route.fulfill({
        json: {
          exposureId: id(400 + n),
          assetId: offer(n).assetId,
          assetRevision: document.revision,
          document: { ...served, assetId: offer(n).assetId, title: offer(n).metadata.title },
          degradedEssential: [],
          ...(options.pictureStyle === undefined ? {} : { pictureStyle: options.pictureStyle }),
          ...(options.livePictures === undefined ? {} : { livePictures: options.livePictures }),
        },
      });
      return;
    }
    if (path === '/v1/saved') {
      const url = new URL(request.url());
      await route.fulfill({
        json: {
          pagination: 'saved-page.v1',
          consistency: 'live',
          filter: url.searchParams.get('filter'),
          limit: 20,
          scope: { accountId: id(1), privacyEpoch: 1 },
          ...(url.searchParams.has('cursor') ? { requestCursor: url.searchParams.get('cursor') } : {}),
          continuation: { status: 'end' },
          revision: 1,
          items: saved
            ? [
                {
                  assetId: id(990),
                  assetRevision: 2,
                  savedAt: '2026-10-20T10:00:00.000Z',
                  savedEntryId: id(992),
                  kind: 'reel',
                  availability: 'withdrawn',
                },
              ]
            : [],
        },
      });
      return;
    }
    if (path === '/v1/experience/keep/read') {
      const target = body.target as { assetId: string; assetRevision: number };
      await route.fulfill({
        json: {
          version: 'keep-place.v1',
          scope: { accountId: id(1), privacyEpoch: 1 },
          target,
          status: saved ? 'saved_unavailable' : 'not_saved',
          ...(saved ? { entry: { ...target, savedEntryId: id(992) } } : {}),
        },
      });
      return;
    }
    if (path === '/v1/experience/keep/remove') {
      commands.push({ path, body });
      saved = false;
      await route.fulfill({
        json: {
          version: 'keep-remove.v1',
          scope: { accountId: id(1), privacyEpoch: 1 },
          commandId: body.commandId,
          recordedAt: '2026-10-22T00:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'keep.entry.remove',
          entry: body.entry,
        },
      });
      return;
    }
    if (path === '/v1/observations/recording-batch') {
      const events = body.events as {
        eventId: string;
        exposureId: string;
        kind: string;
        payload: Record<string, unknown>;
      }[];
      for (const event of events)
        observed.push({ kind: event.kind, exposureId: event.exposureId, payload: event.payload });
      await route.fulfill({
        json: {
          version: 'observation-batch.v2',
          result: 'processed',
          recordingGeneration: body.recordingGeneration,
          currentGeneration: body.recordingGeneration,
          scope: { accountId: id(1), privacyEpoch: 1 },
          accepted: events.length,
          duplicates: 0,
          rejected: 0,
          results: events.map((event) => ({ eventId: event.eventId, status: 'accepted' })),
          revision: 1,
        },
      });
      return;
    }
    if (options.fallback === true) await route.fallback();
    else await route.fulfill({ status: 404, json: {} });
  });
  return { commands, observed };
}
