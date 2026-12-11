import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { FormationPresentation } from '../../formation-presentation';
import { formationFixture, pathCalls } from '../../formation-presentation.fixture';
import { fixtureId as id } from '../../universe.fixture';
import { DESKTOP_WIDTH } from '../label-bands';
import { createSkyBirth, SkyBirthContext, type SkyBirthStore } from './sky-birth';
import { birthLineTop } from './sky-birth-presenter';

// Native UUID stub is replaced only in these authored HTTP/component fixtures.
jest.mock('../../../../platform/command-id', () => {
  let n = 60000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(n++).toString(16).padStart(12, '0')}` };
});

const scopes: AccountScope[] = [];
afterEach(() => scopes.splice(0).forEach((s) => s.end()));

/** A story with motion, and a stage that holds its new place (or not). */
async function told(options: { newSystem?: boolean; claimedElsewhere?: boolean; stagePlays?: boolean } = {}) {
  const h = formationFixture(scopes, {
    reducedMotion: false,
    newSystem: options.newSystem ?? true,
    claimedElsewhere: options.claimedElsewhere ?? false,
  });
  const store: SkyBirthStore = createSkyBirth(h.session.formation);
  store.setStage({ canPlay: () => options.stagePlays ?? true });
  h.session.setForeground(true);
  const view = await render(
    <SkyBirthContext value={store}>
      <FormationPresentation session={h.session} />
    </SkyBirthContext>,
  );
  return { h, store, view };
}

const acks = (h: ReturnType<typeof formationFixture>) =>
  pathCalls(h, '/acknowledge').map((call) => call.body.disposition);

it('a new star is born in the sky: no card, one shown after the whole birth, then the camera goes to its planet', async () => {
  const { h, store, view } = await told();
  await waitFor(() => expect(screen.getByTestId('universe-birth')).toBeOnTheScreen());
  expect(screen.queryByTestId('formation-presentation')).toBeNull();
  await waitFor(() => expect(store.getState().play).not.toBeNull());
  expect(store.getState().play).toMatchObject({ kind: 'star', systemId: id(10), planetId: id(12) });
  expect(screen.getByText('A new place: CI planet 2')).toBeOnTheScreen();
  expect(screen.getByText('A new star · tap to skip')).toBeOnTheScreen();
  expect(acks(h)).toEqual([]);
  await waitFor(() => expect(acks(h)).toEqual(['shown']), { timeout: 7000 });
  const claimedAt = pathCalls(h, '/claim')[0]!.at;
  expect(pathCalls(h, '/acknowledge')[0]!.at - claimedAt).toBeGreaterThanOrEqual(5200);
  await waitFor(() => expect(h.session.getState().focusId).toBe(id(12)));
  expect(store.getState().play).toBeNull();
  expect(screen.queryByTestId('universe-birth')).toBeNull();
  await view.unmount();
  expect(acks(h)).toEqual(['shown']);
}, 12000);

it('a tap before the full duration skips: one skipped, the place is drawn whole, and the story never comes back', async () => {
  const { h, store, view } = await told();
  await waitFor(() => expect(store.getState().play).not.toBeNull());
  await fireEvent.press(screen.getByTestId('universe-birth-skip', { includeHiddenElements: true }));
  await waitFor(() => expect(acks(h)).toEqual(['skipped']));
  expect(store.getState().play).toBeNull();
  expect(screen.queryByTestId('universe-birth')).toBeNull();
  expect(h.session.getState().focusId).toBeNull();
  await view.unmount();
  expect(pathCalls(h, '/claim')).toHaveLength(1);
  expect(acks(h)).toEqual(['skipped']);
});

it('a tap once the full duration has passed is shown, and goes to the planet at once', async () => {
  const { h, store } = await told();
  await waitFor(() => expect(store.getState().play).not.toBeNull());
  const started = store.getState().play!.startedAt;
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2500 - (performance.now() - started)));
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
  await waitFor(() => expect(acks(h)).toEqual(['shown']));
  await waitFor(() => expect(h.session.getState().focusId).toBe(id(12)));
}, 8000);

it('a planet alone grows in and is shown after the full duration', async () => {
  const { h, store } = await told({ newSystem: false });
  await waitFor(() => expect(store.getState().play).not.toBeNull());
  expect(store.getState().play).toMatchObject({ kind: 'planet', systemId: id(10), planetId: id(12) });
  expect(screen.getByText('A new planet · tap to skip')).toBeOnTheScreen();
  await waitFor(() => expect(acks(h)).toEqual(['shown']), { timeout: 4000 });
}, 8000);

it('leaving the screen mid-birth sends skipped once and ends the birth', async () => {
  const { h, store } = await told();
  await waitFor(() => expect(store.getState().play).not.toBeNull());
  await act(() => {
    h.session.setForeground(false);
  });
  await waitFor(() => expect(acks(h)).toEqual(['skipped']));
  await waitFor(() => expect(store.getState().play).toBeNull());
});

it('a story another device claimed plays no birth and no card', async () => {
  const { h, store } = await told({ claimedElsewhere: true });
  await waitFor(() => expect(h.session.formation.getState().status).toBe('final'));
  expect(screen.queryByTestId('universe-birth')).toBeNull();
  expect(screen.queryByTestId('formation-presentation')).toBeNull();
  expect(store.getState().play).toBeNull();
  expect(acks(h)).toEqual([]);
});

it('a story the stage cannot play is the card, and stays the card when the stage could play it later', async () => {
  const { store } = await told({ stagePlays: false });
  await waitFor(() => expect(screen.getByTestId('formation-presentation')).toBeOnTheScreen());
  store.setStage({ canPlay: () => true });
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.getByTestId('formation-presentation')).toBeOnTheScreen();
  expect(screen.queryByTestId('universe-birth')).toBeNull();
  expect(store.getState().play).toBeNull();
});

it("the line stands as on a desktop from the Universe's shared desktop width, not from 1024", () => {
  expect(DESKTOP_WIDTH).toBe(900);
  expect(birthLineTop(DESKTOP_WIDTH - 1, 800)).toBe(226);
  expect(birthLineTop(DESKTOP_WIDTH, 800)).toBe(160);
  expect(birthLineTop(960, 800)).toBe(160);
  expect(birthLineTop(1024, 800)).toBe(160);
});
