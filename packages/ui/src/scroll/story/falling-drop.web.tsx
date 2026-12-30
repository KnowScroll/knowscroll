import { DROP, type FallingDropProps } from './falling-drop.types';
import type { Look } from './motion';
import { Moving } from './moving';
import { ease, mix } from './numbers';

/** Before any time has passed, and so with still pictures, it is not there. */
const dropAt = ({ time }: Look) => ({
  opacity: time === 0 ? 0 : 1,
  y: mix(DROP.from, DROP.to, ease(0, DROP.falls, time % DROP.every)),
});

/** Web: the drop falls by the clock of the Scroll, which runs for the picture anyway. */
export function FallingDrop({ motion, style }: FallingDropProps) {
  return <Moving motion={motion} placeAt={dropAt} style={style} />;
}
