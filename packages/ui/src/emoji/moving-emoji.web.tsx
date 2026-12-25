import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { watchView } from './in-view';
import { createKeeper, edgeFor, type KeptEmoji } from './kept-pictures';
import { onBeat } from './picture-clock';
import { StillEmoji } from './still-emoji';

const keeper = createKeeper({
  loadPlayer: () => import('lottie-web/build/player/lottie_light_canvas').then((player) => player.default),
  read: async (url) => {
    const answer = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!answer.ok) throw new Error('no_emoji');
    return new Uint8Array(await answer.arrayBuffer());
  },
});

/**
 * One of Google's moving emoji (D-515). Until its pictures are there, and where they cannot be loaded, the device's own emoji
 * stands in its place. Nothing is loaded before it comes into view, and nothing is drawn while it is out of view.
 */
export function MovingEmoji({
  text,
  url,
  size,
}: {
  readonly text: string;
  readonly url: string;
  readonly size: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  // Two dots a point are enough for something that moves. Three, as a phone has, would take twice the memory.
  const dots = Math.round(size * Math.min(2, globalThis.devicePixelRatio || 1));
  useEffect(() => {
    const place = canvas.current;
    const pen = place?.getContext('2d');
    if (place === null || pen === null || pen === undefined) return;
    const edge = edgeFor(dots);
    let gone = false;
    let taken: ReturnType<typeof keeper.take> | undefined;
    let kept: KeptEmoji | undefined;
    let inView = false;
    let start: number | undefined;
    let stop: (() => void) | undefined;
    const run = () => {
      if (kept === undefined || !inView || stop !== undefined) return;
      const emoji = kept;
      stop = onBeat((seconds) => {
        start ??= seconds;
        emoji.draw(pen, dots, seconds - start);
      });
    };
    const leave = watchView(place, (now) => {
      inView = now;
      if (!now) {
        stop?.();
        stop = undefined;
        return;
      }
      if (taken !== undefined) {
        run();
        return;
      }
      taken = keeper.take(url, edge);
      void taken.pictures.then((pictures) => {
        if (gone || pictures === undefined) return;
        kept = pictures;
        pictures.draw(pen, dots, 0);
        setReady(true);
        run();
      });
    });
    return () => {
      gone = true;
      leave();
      stop?.();
      taken?.drop();
    };
  }, [url, dots]);
  return (
    <View style={{ width: size, height: size }} testID="moving-emoji">
      <StillEmoji text={text} size={size} hidden={ready} />
      <canvas
        ref={canvas}
        width={dots}
        height={dots}
        aria-hidden
        style={{ ...StyleSheet.flatten(styles.over), width: size, height: size, pointerEvents: 'none' }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ over: { position: 'absolute', left: 0, top: 0 } });
