import { StillEmoji } from './still-emoji';

/** A phone shows its own emoji for now: a moving one needs a player that is part of the app's build (D-515). */
export function MovingEmoji({ text, size }: { readonly text: string; readonly url: string; readonly size: number }) {
  return <StillEmoji text={text} size={size} />;
}
