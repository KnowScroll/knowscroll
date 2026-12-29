import type { KeyboardEvent } from 'react';
import type { ViewProps } from 'react-native';
import type { Motion } from './motion';
import type { SharePair } from './shares';

const END_OF_KEY: Readonly<Record<string, 0 | 1>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  End: 1,
  ArrowLeft: 0,
  ArrowDown: 0,
  Home: 0,
};

/** Web: the slider for the keyboard and for a screen reader. Up and down with a finger still scroll the page. */
export function sliderInput(motion: Motion, { from, to }: SharePair): ViewProps {
  return {
    role: 'slider',
    tabIndex: 0,
    'aria-label': `From ${from.words} to ${to.words}`,
    'aria-valuemin': 0,
    'aria-valuemax': 1,
    'aria-valuenow': 1,
    'aria-valuetext': to.words,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const end = END_OF_KEY[event.key];
      if (end === undefined) return;
      event.preventDefault();
      event.currentTarget.setAttribute('aria-valuenow', String(end));
      event.currentTarget.setAttribute('aria-valuetext', end === 1 ? to.words : from.words);
      motion.sendShare(end);
    },
  } as object;
}
