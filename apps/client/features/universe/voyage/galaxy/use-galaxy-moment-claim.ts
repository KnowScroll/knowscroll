import { useCallback, useEffect, useRef, useState } from 'react';
import {
  claimGalaxyMoment,
  finishGalaxyMoment,
  readGalaxyMoments,
  type AccountScope,
  type GalaxyMomentOutcome,
} from '@knowscroll/client-core';
import type { GalaxyMomentsRead } from '@knowscroll/contracts';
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
 * Authority: the account scope's own session; each answer must name this universe and epoch (client-core). Effects: one read
 * for the scope, kept (so a `drawable` that comes and goes, as the person comes to and leaves a galaxy, never reads again),
 * one claim for each galaxy the first time it is drawable, one finish when a moment ends; leaving while a moment plays (the
 * stage unmounts, the scope ends, `own` turns false, `drawable` empties) finishes it `skipped`. Failure: a failed call plays
 * nothing and is not retried here; a finish that did not arrive leaves the claim to run out after 30 seconds. `drawable` is
 * read when the read answers and when each arrives: a galaxy that was claimed once is never claimed again by this hook.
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
  /** What this scope's read said (once, kept), and the galaxies already claimed: nothing is asked of the server twice. */
  const remembered = useRef<{
    readonly scope: AccountScope;
    read: Promise<GalaxyMomentOutcome<GalaxyMomentsRead>> | null;
    readonly claimed: Set<string>;
  } | null>(null);
  const hasDrawable = drawable.length > 0;
  /** The galaxies the stage can draw now, as one value: the claim is asked again only when they change. */
  const drawableKey = drawable.join('|');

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
    if (remembered.current?.scope !== scope) remembered.current = { scope, read: null, claimed: new Set() };
    const memory = remembered.current;
    const run = async () => {
      memory.read ??= readGalaxyMoments(scope, newCommandId());
      const systemId = momentToClaim({
        own,
        read: await memory.read,
        drawable: latest.current.drawable.filter((each) => !memory.claimed.has(each)),
      });
      if (!live || systemId === null) return;
      memory.claimed.add(systemId);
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
  }, [scope, own, hasDrawable, drawableKey, send]);

  return { playing: playing === null ? null : { systemId: playing.systemId }, finish };
}
