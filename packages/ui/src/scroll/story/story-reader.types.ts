import type { ReactNode, Ref } from 'react';
import type { Scroll } from '@knowscroll/scroll-model';
import type { ReaderCommands, ReaderHandle } from '../reader/reader-commands';
import type { NamedWay } from '../reader/reader-ways';
import type { ScrollReadingObserver } from '../reading/observer';
import type { NextStory } from './next-cover';

export interface StoryReaderProps {
  readonly scroll: Scroll;
  /** What the cover says under the picture: "3 min · Part 2 of 3". */
  readonly foot: string;
  readonly observer?: ScrollReadingObserver | undefined;
  /** Something lies over the Scroll, or another screen: reading time stops and nothing moves. */
  readonly paused: boolean;
  /** The paragraph to open at: a kept place, a shared moment. An id this Scroll does not have opens it at its cover. */
  readonly initialStopId?: string | undefined;
  /** Opened from its cover in the feed: it starts as that cover, and goes on to the first paragraph by itself. */
  readonly fromCover?: boolean | undefined;
  readonly handleRef?: Ref<ReaderHandle> | undefined;
  /** The paragraph being read has changed; `undefined` on the cover. */
  readonly onStopChange?: ((stopId: string | undefined) => void) | undefined;
  /** Whether the picture is pale now where the phone shows its clock over it. */
  readonly onPaleTop?: ((pale: boolean) => void) | undefined;
  readonly commands: ReaderCommands;
  /** The pictures are in words too from the start: this reader takes the place of one where the person had asked for it. */
  readonly startsWithTextVersion?: boolean | undefined;
  readonly onTextVersion?: ((on: boolean) => void) | undefined;
  /** The row at the top and the row at the foot. */
  readonly top: ReactNode;
  readonly actions: ReactNode;
  /** The reader has asked for controls that stay. */
  readonly keepControls: boolean;
  /** What comes after the last paragraph. */
  readonly next?: NextStory | undefined;
  /** What the screen itself puts at the end: "I've finished this part" in a thread. */
  readonly endSlot?: ReactNode;
  /** The Parts beside this one, for a swipe sideways and its keys. */
  readonly nextPart?: NamedWay | undefined;
  readonly previousPart?: NamedWay | undefined;
  /** Where a pull down past the very top goes. */
  readonly onBack?: (() => void) | undefined;
  /** Leans to the next Part once, for a person who has not seen it, and then calls this. */
  readonly onHint?: (() => void) | undefined;
  /** What the screen puts under a paragraph: a quick answer. */
  readonly stopFooter?: ((stopId: string) => ReactNode) | undefined;
  /** What the phone covers at the top and at the foot. */
  readonly insets: { readonly top: number; readonly bottom: number };
}
