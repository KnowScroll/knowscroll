import { render, screen, waitFor } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import type { CapturedPlace } from '../encounter/encounter-history';
import { harness } from '../encounter/encounter-session.fixture';
import { OfferCover } from './offer-cover';

let dealt: ReturnType<typeof harness> | undefined;
// Also after a test that fails: a session that goes on keeps the whole run from ending.
afterEach(() => dealt?.scope.end());

/** The covers of a labelled CI hand, over the real session and its store on this device. */
async function dealtCovers() {
  const h = harness();
  dealt = h;
  h.setOffers(['cover', 'cover']);
  h.session.setForeground(true);
  h.session.open({ kind: 'discover' });
  const hand = () => h.session.getState().covers!;
  await waitFor(() => expect(hand()).toBeDefined());
  const show = () =>
    render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <OfferCover scope={h.scope} session={h.session} hand={hand()} index={0} paused={false} />
      </DisplayProvider>,
    );
  /** Opens the first Scroll, leaves it at this place and comes back to the covers. */
  const openAndLeaveAt = async (place: CapturedPlace) => {
    h.session.openCover();
    await waitFor(() => expect(h.session.getState().phase).toBe('active'));
    h.session.getState().entry!.surface = { capture: () => place, pause: () => undefined };
    h.session.back();
    await waitFor(() => expect(h.session.getState().phase).toBe('covers'));
  };
  const { assetId, assetRevision } = hand().offers[0]!;
  const partRead: CapturedPlace = {
    kind: 'scroll',
    value: { assetId, revision: assetRevision, blockId: 'p3', offsetWithinBlock: 0 },
  };
  return { partRead, show, openAndLeaveAt };
}

it('says Read on the cover of a Scroll that was never opened', async () => {
  const covers = await dealtCovers();
  await covers.show();
  expect(screen.getByRole('button', { name: 'Read: Fixture 0' })).toBeOnTheScreen();
});

it('says Continue on the cover of a Scroll that was read part of the way', async () => {
  const covers = await dealtCovers();
  await covers.openAndLeaveAt(covers.partRead);
  await covers.show();
  expect(screen.getByRole('button', { name: 'Continue: Fixture 0' })).toBeOnTheScreen();
});

it('still says Read when only the cover of the opened Scroll was seen', async () => {
  const covers = await dealtCovers();
  await covers.openAndLeaveAt({ kind: 'cover' });
  await covers.show();
  expect(screen.getByRole('button', { name: 'Read: Fixture 0' })).toBeOnTheScreen();
});
