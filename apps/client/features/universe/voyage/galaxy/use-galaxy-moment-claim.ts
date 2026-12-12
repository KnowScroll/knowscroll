import { useCallback, useEffect, useRef, useState } from 'react';
import { claimGalaxyMoment, finishGalaxyMoment, readGalaxyMoments, type AccountScope } from '@knowscroll/client-core';
import { newCommandId } from '../../../../platform/command-id';
import { afterClaim, momentToClaim } from './galaxy-moment-flow';
import type { MomentEnding } from './galaxy-moment-play';

/** The device's own token for the moment's claims, kept in the account scope's storage (gone with the scope). */
const DEVICE_TOKEN_KEY = 'galaxy-moment.device.v1';
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This device's token: made once, then kept, so asking again during a live claim returns that same claim. */
function deviceTokenOf(scope: AccountScope): string {
  const kept = scope.storage.get(DEVICE_TOKEN_KEY);
  if (kept !== undefined && TOKEN.test(kept)) return kept;
  const made = newCommandId();
  scope.storage.set(DEVICE_TOKEN_KEY, made);
  return made;
}

/** The galaxy whose moment this device was granted and should play now. */
export interface MomentToPlay {
  readonly systemId: string;
}

export interface GalaxyMomentOnDevice {
  /** The moment to play, or null (nothing waits, another device has it, it is over, or the stage is not the person's own). */
  readonly playing: MomentToPlay | null;
  /**
   * Says how the played moment ended: `shown` when it reached the galaxy, `skipped` when the person cut it short. Sent once;
   * ignored when nothing is playing.
   */
  readonly finish: (ending: MomentEnding) => void;
}

/**
 * The device side of "the moment a star becomes a galaxy" (#984): it waits for the person with no time limit and plays once,
 * on the first device that opens the Universe. With `own` (the stage shows the person's own Universe, never a friend's) and
 * at least one galaxy in `drawable` (the systems the stage can draw as a galaxy now), it reads which galaxies wait, claims the
 * first drawable one (`momentToClaim`) and, if the server grants it, sets {@link GalaxyMomentOnDevice.playing}. The stage
 * plays the moment (`useGalaxyMoment`, with `onEnd={finish}`) and the hook finishes it `shown` or `skipped`. Another device's
 * claim, a finished moment or a failed call play nothing. Under reduced motion nothing plays: the moment is claimed, the
 * finished galaxy shows and it is finished `shown` at once.
 *
 * Authority: the account scope's own session; each answer must name this universe and epoch (client-core). Effects: one read and
 * one claim when it starts, one finish when it ends; leaving while a moment plays (the stage unmounts, the scope ends, `own`
 * turns false) finishes it `skipped`. Failure: a failed call plays nothing and is not retried here; a finish that did not arrive
 * leaves the claim to run out after 30 seconds. `drawable` is read when the read answers, so a galaxy arriving later starts the
 * read again only while there was none before.
 */
export function useGalaxyMomentClaim({
  scope,
  own,
  drawable,
  reducedMotion,
}: {
  readonly scope: AccountScope;
  readonly own: boolean;
  readonly drawable: readonly string[];
  readonly reducedMotion: boolean;
}): GalaxyMomentOnDevice {
  const [playing, setPlaying] = useState<(MomentToPlay & { readonly claimId: string }) | null>(null);
  const latest = useRef({ drawable, reducedMotion });
  useEffect(() => {
    latest.current = { drawable, reducedMotion };
  });
  const held = useRef<{ readonly systemId: string; readonly claimId: string } | null>(null);
  const hasDrawable = drawable.length > 0;

  const send = useCallback(
    (ending: MomentEnding) => {
      const granted = held.current;
      if (granted === null) return;
      held.current = null;
      void finishGalaxyMoment(scope, { ...granted, deviceToken: deviceTokenOf(scope), disposition: ending });
    },
    [scope],
  );
  const finish = useCallback(
    (ending: MomentEnding) => {
      send(ending);
      setPlaying(null);
    },
    [send],
  );

  useEffect(() => {
    if (!own || !hasDrawable) return;
    let live = true;
    const run = async () => {
      const systemId = momentToClaim({
        own,
        read: await readGalaxyMoments(scope, newCommandId()),
        drawable: latest.current.drawable,
      });
      if (!live || systemId === null) return;
      const claim = await claimGalaxyMoment(scope, { systemId, deviceToken: deviceTokenOf(scope) });
      const next = afterClaim(claim, latest.current.reducedMotion);
      if (next.then === 'nothing') return;
      held.current = { systemId, claimId: next.claimId };
      if (next.then === 'show-finished') send('shown');
      // Left while the claim was being made: the person did not see it.
      else if (!live) send('skipped');
      else setPlaying({ systemId, claimId: next.claimId });
    };
    void run();
    return () => {
      live = false;
      // Leaving while it plays is a skip: the galaxy is there, and the moment does not wait for another night.
      send('skipped');
      setPlaying(null);
    };
  }, [scope, own, hasDrawable, send]);

  return { playing: playing === null ? null : { systemId: playing.systemId }, finish };
}
