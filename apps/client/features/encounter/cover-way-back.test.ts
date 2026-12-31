import { waitFor } from '@testing-library/react-native';
import { harness, type OfferSpec } from './encounter-session.fixture';

/** The way back over the covers of Explore (D-541), over a labelled CI fixture that deals on as the server does. */
const live: ReturnType<typeof harness>[] = [];
afterEach(() => {
  jest.restoreAllMocks();
  for (const h of live.splice(0)) h.scope.end();
});
const COVERS: OfferSpec[] = ['cover', 'cover', 'cover'];

async function explore(first: OfferSpec[] = COVERS) {
  const h = harness();
  live.push(h);
  h.setDealsOn();
  h.setOffers(first);
  h.session.setForeground(true);
  h.setRecordingGeneration(3);
  await h.scope.recording!.refresh();
  const inPhase = (phase: string) => waitFor(() => expect(h.session.getState().phase).toBe(phase));
  const covers = () => h.session.getState().covers!;
  const upTitle = () => covers().offers[covers().index]!.metadata.title;
  const down = async (times: number) => {
    for (let step = 0; step < times; step += 1) {
      expect(h.session.nextCover()).toBe(true);
      await inPhase('covers');
    }
  };
  const up = (times: number) => {
    for (let step = 0; step < times; step += 1) expect(h.session.previousCover()).toBe(true);
  };
  const sent = (path: string) => h.calls.filter((call) => call.path === `/v1/experience/${path}`);
  const told = () =>
    h.calls
      .flatMap(({ body }) => (body.passes as { offerId: string }[] | undefined) ?? [])
      .map(({ offerId }) => offerId);
  h.session.open({ kind: 'discover' });
  await inPhase(first[0] === 'cover' ? 'covers' : 'active');
  return { ...h, inPhase, covers, upTitle, down, up, sent, told };
}

it('goes back through every cover that was shown, and down again, without asking for anything', async () => {
  const h = await explore();
  const titles = [h.upTitle()];
  for (let step = 0; step < 7; step += 1) {
    await h.down(1);
    titles.push(h.upTitle());
  }
  expect(new Set(titles).size).toBe(8);
  expect(h.sent('open')).toHaveLength(3);
  for (const title of titles.slice(0, -1).reverse()) {
    h.up(1);
    expect(h.upTitle()).toBe(title);
  }
  // Nothing comes before the first of them.
  expect(h.session.previousCover()).toBe(false);
  await h.down(7);
  expect(h.upTitle()).toBe(titles[7]);
  expect(h.sent('open')).toHaveLength(3);
  expect(h.sent('activate')).toHaveLength(0);
});

it('opens an earlier cover by the name of its Scroll, and Back returns to it', async () => {
  const h = await explore();
  await h.down(4);
  h.up(3);
  const { assetId, assetRevision } = h.covers().offers[1]!;
  const phases: string[] = [];
  h.session.subscribe(() => phases.push(h.session.getState().phase));
  expect(h.session.openCover()).toBe(true);
  // The cover stays on the screen until its Scroll takes its place, and it says that it opens.
  expect(h.session.getState().covers).toBeDefined();
  await h.inPhase('active');
  expect(phases).not.toContain('opening');
  expect(h.sent('open').at(-1)!.body.target).toEqual({ kind: 'return', assetId, assetRevision });
  const { entry } = h.session.getState();
  expect(entry).toMatchObject({ offer: { assetId }, fromCover: { index: 1 }, restored: false });
  expect(h.session.canBack()).toBe(true);
  expect(h.session.back()).toBe(true);
  expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 1 } });
});

it('goes on from there to the covers that were already dealt, and then to new ones', async () => {
  const h = await explore();
  await h.down(4);
  h.up(3);
  h.session.openCover();
  await h.inPhase('active');
  h.session.goToCoverAfter(h.session.getState().entry!);
  expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 2 } });
  await h.down(3);
  // The offer of the last cover is not the session's newest any more, so it opens by name too.
  h.session.openCover();
  await h.inPhase('active');
  h.session.back();
  const newest = h.sent('open').length;
  await h.down(1);
  expect(h.covers()).toMatchObject({ index: 6 });
  // More covers go on from the last thing the session was offered.
  expect(h.sent('open')).toHaveLength(newest + 1);
  expect(h.sent('open').at(-1)!.body).toMatchObject({
    target: { kind: 'discover' },
    session: { expectedIntentRevision: 5 },
    after: { decisionId: expect.stringMatching(/5005$/) as string, format: 'scroll' },
  });
  h.session.openCover();
  await h.inPhase('active');
  expect(h.sent('activate')).toHaveLength(3);
});

it('goes from the first cover back to the Reel that they were dealt over', async () => {
  const h = await explore(['reel']);
  const reel = h.session.getState().entry;
  h.setOffers(COVERS);
  h.session.open({ kind: 'discover' });
  await h.inPhase('covers');
  await h.down(3);
  h.up(3);
  expect(h.covers().index).toBe(0);
  expect(h.session.previousCover()).toBe(true);
  expect(h.session.getState()).toMatchObject({ phase: 'active' });
  expect(h.session.getState().covers).toBeUndefined();
  expect(h.session.getState().entry).toBe(reel);
});

it('goes back from a Reel that came after the last cover to that cover', async () => {
  const h = await explore();
  await h.down(2);
  h.setOffers(['reel']);
  const last = h.upTitle();
  expect(h.session.nextCover()).toBe(true);
  await h.inPhase('active');
  const { entry } = h.session.getState();
  expect(entry!.kind).toBe('reel');
  const before = h.session.coverBefore(entry);
  expect(before?.hand.offers[before.index]?.metadata.title).toBe(last);
  expect(h.session.canBack()).toBe(true);
  expect(h.session.back()).toBe(true);
  expect(h.upTitle()).toBe(last);
});

it('shows others when the Scroll of an earlier cover is gone', async () => {
  const h = await explore();
  await h.down(3);
  h.up(3);
  h.withdraw(h.covers().offers[0]!.assetId);
  h.session.openCover();
  await waitFor(() => expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 6 } }));
  expect(h.sent('activate')).toHaveLength(0);
  // What was offered last is not the session's last answer, so nothing goes on from it.
  expect(h.sent('open').at(-1)!.body.after).toBeUndefined();
});

it('stays on an earlier cover when the person leaves the app for a moment', async () => {
  const h = await explore();
  await h.down(4);
  h.up(3);
  h.session.setForeground(false);
  h.session.setForeground(true);
  expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 1 } });
  expect(h.sent('open')).toHaveLength(2);
});

it('tells once that a cover was passed, also when the person comes by again', async () => {
  const h = await explore();
  await h.down(3);
  h.up(3);
  await h.down(6);
  expect(h.told()).toEqual(
    h
      .covers()
      .offers.slice(0, 6)
      .map(({ offerId }) => offerId),
  );
});

it('tells once that a cover was passed, also when it was told as another one opened', async () => {
  const h = await explore();
  await h.down(1);
  h.session.openCover();
  await h.inPhase('active');
  h.session.back();
  h.up(1);
  await h.down(3);
  expect(h.told()).toEqual([0, 2].map((index) => h.covers().offers[index]!.offerId));
});

it('never tells that a cover was passed once its Scroll was opened by name', async () => {
  const h = await explore();
  await h.down(3);
  h.up(1);
  h.session.openCover();
  await h.inPhase('active');
  h.session.goToCoverAfter(h.session.getState().entry!);
  const { offerId } = h.covers().offers[3]!;
  h.session.openCover();
  await h.inPhase('active');
  h.session.back();
  await h.down(3);
  expect(h.told()).not.toContain(offerId);
});

it('tells of a cover that was first seen on the way back', async () => {
  const h = await explore();
  const start = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
  h.session.setForeground(false);
  clock.mockReturnValue(start + 15 * 60_000);
  h.session.setForeground(true);
  await waitFor(() => expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 3 } }));
  h.up(2);
  await h.down(5);
  expect(h.told()).toEqual(expect.arrayContaining([1, 2].map((index) => h.covers().offers[index]!.offerId)));
});

it('goes back from the next subject to the Scroll that was read, to its cover, and to every cover before', async () => {
  const h = await explore();
  await h.down(2);
  const last = h.upTitle();
  h.session.openCover();
  await h.inPhase('active');
  const scroll = h.session.getState().entry!;
  h.session.navigate({ mode: 'vertical', direction: 'next' });
  await h.inPhase('covers');
  expect(h.session.previousCover()).toBe(true);
  expect(h.session.getState().entry).toBe(scroll);
  expect(h.session.back()).toBe(true);
  expect(h.upTitle()).toBe(last);
  h.up(2);
  expect(h.covers().index).toBe(0);
  expect(h.session.canBack()).toBe(false);
});

it('goes back from covers over a Reel to the Reel, and from there to the last cover before it', async () => {
  const h = await explore();
  await h.down(2);
  const last = h.upTitle();
  h.setOffers(['reel']);
  h.session.nextCover();
  await h.inPhase('active');
  h.setOffers(COVERS);
  h.session.navigate({ mode: 'vertical', direction: 'next' });
  await h.inPhase('covers');
  h.up(1);
  expect(h.session.getState().entry!.kind).toBe('reel');
  expect(h.session.back()).toBe(true);
  expect(h.upTitle()).toBe(last);
});

it('goes back to the last cover when nothing more is ready', async () => {
  const h = await explore();
  await h.down(2);
  h.withdrawAll();
  h.session.nextCover();
  await h.inPhase('exhausted');
  expect(h.session.canBack()).toBe(true);
  expect(h.session.back()).toBe(true);
  expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 2 } });
});

it('joins what comes later to the covers before it, when nothing more was ready for a while', async () => {
  const h = await explore();
  await h.down(2);
  const nothingComes = async () => {
    h.withdrawAll();
    h.session.nextCover();
    await h.inPhase('exhausted');
  };
  await nothingComes();
  h.withdrawAll(false);
  h.session.open({ kind: 'discover' });
  await h.inPhase('covers');
  expect(h.covers()).toMatchObject({ index: 3 });
  await h.down(2);
  await nothingComes();
  // "Another subject", first still in vain.
  h.session.chooseDirection();
  await h.inPhase('exhausted');
  h.withdrawAll(false);
  h.session.chooseDirection();
  await h.inPhase('covers');
  expect(h.covers()).toMatchObject({ index: 6 });
  h.up(6);
});

it('leads out of the covers, and never to nothing, after more Scrolls than it remembers', async () => {
  const h = await explore();
  for (let read = 0; read < 22; read += 1) {
    h.session.openCover();
    await h.inPhase('active');
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await h.inPhase('covers');
  }
  let steps = 0;
  for (; h.session.canBack(); steps += 1) expect(h.session.back()).toBe(true);
  // Twenty Scrolls, each with its cover.
  expect(steps).toBe(40);
  expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 0 } });
  expect(h.session.previousCover()).toBe(false);
});

it('asks for a Scroll by name when the server refuses its offer', async () => {
  const h = await explore();
  const { assetId, assetRevision } = h.covers().offers[0]!;
  h.refuseOffers();
  h.session.openCover();
  await h.inPhase('active');
  expect(h.sent('open').at(-1)!.body.target).toEqual({ kind: 'return', assetId, assetRevision });
  expect(h.session.getState().entry!.offer.assetId).toBe(assetId);
});

it('asks for a Scroll by name again when that offer grew old without internet', async () => {
  const h = await explore();
  await h.down(3);
  h.up(3);
  const { assetId } = h.covers().offers[0]!;
  h.setActivationFailure(true);
  h.session.openCover();
  await h.inPhase('offline');
  h.setActivationFailure(false);
  h.refuseOffers();
  h.session.retry();
  await h.inPhase('active');
  expect(h.session.getState().entry!.offer.assetId).toBe(assetId);
});

it('keeps every cover when a Scroll could not be opened, and is gone when it is tried again', async () => {
  const h = await explore();
  await h.down(4);
  h.up(4);
  const { offers } = h.covers();
  h.setOpenFailure(true);
  h.session.openCover();
  await h.inPhase('offline');
  h.setOpenFailure(false);
  h.withdraw(offers[0]!.assetId);
  h.session.retry();
  await h.inPhase('covers');
  expect(h.covers()).toMatchObject({ index: 6 });
  expect(h.covers().offers.slice(0, 6)).toEqual(offers);
});

it('shows the last cover again, and asks no more by itself, when the Reel after it is refused', async () => {
  const h = await explore();
  await h.down(2);
  h.setOffers(['reel']);
  h.setActivationProblem('OFFER_UNAVAILABLE');
  h.session.nextCover();
  await waitFor(() => expect(h.sent('activate')).toHaveLength(1));
  await h.inPhase('covers');
  expect(h.covers().index).toBe(2);
  expect(h.sent('activate')).toHaveLength(1);
  h.up(2);
});

it('opens the next cover after a Like that failed in the Scroll before', async () => {
  const h = await explore();
  h.session.openCover();
  await h.inPhase('active');
  h.setActionFailure(true);
  h.session.act('like');
  await waitFor(() => expect(h.session.getState()).toMatchObject({ actionFailed: true, actionPending: false }));
  h.session.back();
  expect(h.session.getState().actionFailed).toBe(false);
  await h.down(1);
  expect(h.session.openCover()).toBe(true);
  await h.inPhase('active');
});

it('opens the next cover also when the person left before the Like failed', async () => {
  const h = await explore();
  h.session.openCover();
  await h.inPhase('active');
  h.setActionFailure(true);
  h.session.act('like');
  h.session.back();
  await waitFor(() => expect(h.calls.filter(({ path }) => path === '/v1/actions')).toHaveLength(1));
  await waitFor(() => expect(h.session.openCover()).toBe(true));
  expect(h.session.getState().actionFailed).toBe(false);
});

it('opens a cover after a Like that failed in a Scroll from Keep', async () => {
  const h = await explore();
  const { assetId, assetRevision } = h.covers().offers[0]!;
  h.session.openKept({ assetId, assetRevision }, 'top');
  await h.inPhase('active');
  h.setActionFailure(true);
  h.session.act('like');
  await waitFor(() => expect(h.session.getState()).toMatchObject({ actionFailed: true, actionPending: false }));
  expect(h.session.back()).toBe(true);
  expect(h.session.getState()).toMatchObject({ phase: 'covers', actionFailed: false });
  expect(h.session.openCover()).toBe(true);
});
