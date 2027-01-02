import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { device, endDeviceScopes, id } from './galaxy-moment-device.fixture';
import { useGalaxyMomentClaim } from './use-galaxy-moment-claim';

// The native UUID is replaced only in these authored fixtures.
jest.mock('../../../../platform/command-id', () => {
  let n = 70000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(n++).toString(16).padStart(12, '0')}` };
});

afterEach(endDeviceScopes);

const mount = (scope: AccountScope, options: { own?: boolean; drawable?: string[]; reducedMotion?: boolean } = {}) =>
  renderHook(
    (props: { own: boolean; drawable: string[]; reducedMotion: boolean }) => useGalaxyMomentClaim({ scope, ...props }),
    { initialProps: { own: true, drawable: [id(11)], reducedMotion: false, ...options } },
  );

describe('the moment a star becomes a galaxy, on this device', () => {
  it('reads, claims the first drawable galaxy, plays it, and finishes it shown', async () => {
    const server = device({ waiting: [21, 11] });
    const view = await mount(server.scope, { drawable: [id(11)] });
    await waitFor(() => expect(view.result.current.playing).toEqual({ systemId: id(11) }));
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(server.calls[1]!.body).toMatchObject({ systemId: id(11) });
    await act(() => {
      view.result.current.finish('shown');
    });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ systemId: id(11), claimId: id(900), disposition: 'shown' });
    // It is still on the screen (its last sentence is up) until the stage lets it go.
    expect(view.result.current.playing).toEqual({ systemId: id(11) });
    await act(() => {
      view.result.current.release();
    });
    expect(view.result.current.playing).toBeNull();
    // Told twice, it is sent once.
    await act(() => {
      view.result.current.finish('shown');
    });
    expect(server.paths()).toHaveLength(3);
  });

  it('finishes it skipped on a skip', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await act(() => {
      view.result.current.finish('skipped');
    });
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
  });

  it('sends the same device token with the claim and the finish, and keeps it for the next visit', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await act(() => {
      view.result.current.finish('shown');
    });
    await waitFor(() => expect(server.paths()).toHaveLength(3));
    const token = server.calls[1]!.body['deviceToken'];
    expect(server.calls[2]!.body['deviceToken']).toBe(token);
    expect(server.scope.storage.get('galaxy-moment.device.v1')).toBe(token);
  });

  it('plays nothing when another device holds the claim, and finishes nothing', async () => {
    const server = device({ claim: 'already_claimed' });
    const view = await mount(server.scope);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim']));
    expect(view.result.current.playing).toBeNull();
    await act(() => {
      view.result.current.finish('shown');
    });
    expect(server.paths()).toEqual(['read', 'claim']);
  });

  it('plays nothing when the moment was already shown, nothing waits, or the read failed', async () => {
    for (const options of [{ claim: 'finished' as const }, { waiting: [] }, { failRead: true }]) {
      const server = device(options);
      const view = await mount(server.scope);
      await waitFor(() => expect(server.paths().length).toBeGreaterThan(0));
      await act(() => Promise.resolve());
      expect(view.result.current.playing).toBeNull();
      expect(server.paths()).not.toContain('finish');
      await view.unmount();
    }
  });

  it('never claims for a galaxy the stage does not draw', async () => {
    const server = device({ waiting: [11] });
    const view = await mount(server.scope, { drawable: [id(99)] });
    await waitFor(() => expect(server.paths()).toEqual(['read']));
    expect(view.result.current.playing).toBeNull();
  });

  it('asks nothing in a friend’s Universe, or when no galaxy is drawn', async () => {
    const server = device({});
    await mount(server.scope, { own: false });
    await mount(server.scope, { drawable: [] });
    await act(() => Promise.resolve());
    expect(server.calls).toEqual([]);
  });

  it('under reduced motion claims, plays nothing, and finishes it shown at once', async () => {
    const server = device({});
    const view = await mount(server.scope, { reducedMotion: true });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'shown' });
    expect(view.result.current.playing).toBeNull();
  });

  it('finishes it skipped when the person leaves while it plays', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await view.unmount();
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
  });

  it('claims nothing when the person leaves before the read comes back', async () => {
    const server = device({ gate: 'read' });
    const view = await mount(server.scope);
    await view.unmount();
    server.open.read();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.paths()).toEqual(['read']);
  });

  it('uses nothing up when the person leaves before the claim comes back: no finish, and the next rest claims it again', async () => {
    const server = device({ gate: 'claim' });
    const view = await mount(server.scope);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim']));
    await view.rerender({ own: true, drawable: [], reducedMotion: false });
    server.open.claim();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    // Nobody saw it: nothing is sent, and it does not play for a person who has gone.
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(view.result.current.playing).toBeNull();
    await view.rerender({ own: true, drawable: [id(11)], reducedMotion: false });
    await waitFor(() => expect(view.result.current.playing).toEqual({ systemId: id(11) }));
    // The read was kept; the same device asking again gets a claim again.
    expect(server.paths()).toEqual(['read', 'claim', 'claim']);
    expect(server.paths()).not.toContain('finish');
  });

  it('does not keep a read that failed: the next rest asks again', async () => {
    const server = device({ failRead: true });
    const view = await mount(server.scope);
    await waitFor(() => expect(server.paths()).toEqual(['read']));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    await view.rerender({ own: true, drawable: [], reducedMotion: false });
    await view.rerender({ own: true, drawable: [id(11)], reducedMotion: false });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'read']));
    expect(view.result.current.playing).toBeNull();
  });

  it('sends the finish once, at the moment it ends, so leaving afterwards sends nothing more', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await act(() => {
      view.result.current.finish('shown');
    });
    await view.rerender({ own: true, drawable: [], reducedMotion: false });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'shown' });
  });

  it('reads once however often the person comes to the galaxy and leaves it, and never claims it twice', async () => {
    const server = device({});
    const view = await mount(server.scope, { drawable: [] });
    await act(() => Promise.resolve());
    expect(server.calls).toEqual([]);
    const at = async (drawable: string[]) => view.rerender({ own: true, drawable, reducedMotion: false });
    await at([id(11)]);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await act(() => {
      view.result.current.finish('shown');
    });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    await act(() => {
      view.result.current.release();
    });
    await at([]);
    await at([id(11)]);
    await at([]);
    await at([id(11)]);
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.paths()).toEqual(['read', 'claim', 'finish']);
    expect(view.result.current.playing).toBeNull();
  });

  it('never claims a skipped moment again: the person leaves, comes back and rests there', async () => {
    const server = device({ waiting: [11, 12] });
    const view = await mount(server.scope);
    const at = async (drawable: string[]) => view.rerender({ own: true, drawable, reducedMotion: false });
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    // The Skip chip, and Back or Escape, both come here as this one call (`galaxy-moment-stage.test.tsx`).
    await act(() => {
      view.result.current.finish('skipped');
    });
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
    await act(() => {
      view.result.current.release();
    });
    await at([]);
    // `drawable` holds the galaxy once the rest is over. The server still lists it, so only the hook can hold the claim back.
    await at([id(11)]);
    // A second galaxy beside it, claimed only if the first is passed over: the decision has been made when its claim is out.
    await at([id(11), id(12)]);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish', 'claim']));
    expect(server.calls[3]!.body).toMatchObject({ systemId: id(12) });
  });

  it('leaves a galaxy that does not wait alone, and claims one that does when the person comes to it', async () => {
    const server = device({ waiting: [12] });
    const view = await mount(server.scope, { drawable: [id(11)] });
    await waitFor(() => expect(server.paths()).toEqual(['read']));
    await view.rerender({ own: true, drawable: [id(12)], reducedMotion: false });
    await waitFor(() => expect(view.result.current.playing).toEqual({ systemId: id(12) }));
    expect(server.paths()).toEqual(['read', 'claim']);
  });

  it('finishes it skipped when the galaxy stops being the one the camera rests at while it plays', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await view.rerender({ own: true, drawable: [], reducedMotion: false });
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
    expect(view.result.current.playing).toBeNull();
  });

  it('plays nothing once its scope has ended', async () => {
    const server = device({});
    server.scope.end();
    const view = await mount(server.scope);
    await act(() => Promise.resolve());
    expect(server.calls).toEqual([]);
    expect(view.result.current.playing).toBeNull();
  });
});
