import type { SwipeHandle } from '../../swipe/swipe-frame.types';
import type { FolioKey } from '../folio/folio-keys';
import { run, type ReaderCommands } from '../reader/reader-commands';
import type { PageScroll } from './use-page-scroll';

/** What a key does in a Scroll. Reading keys go from paragraph to paragraph; the others are the same as the buttons. */
export function pressKey(
  key: FolioKey,
  commands: ReaderCommands,
  scroll: Pick<PageScroll, 'step' | 'goTo' | 'goToEnd'>,
  { toggleTextVersion, go: swipe }: SwipeHandle & { readonly toggleTextVersion: () => void },
): boolean {
  const go = (move: () => void): true => {
    move();
    return true;
  };
  switch (key.action) {
    case 'next-stop':
    case 'page-down':
      return go(() => scroll.step(1));
    case 'previous-stop':
    case 'page-up':
      return go(() => scroll.step(-1));
    case 'to-start':
      return go(() => scroll.goTo(0));
    case 'to-end':
      return go(() => scroll.goToEnd());
    case 'text-version':
      return go(toggleTextVersion);
    // As a swipe does: a Part that is not there says so.
    case 'next-part':
      return go(() => swipe('left'));
    case 'previous-part':
      return go(() => swipe('right'));
    case 'next-topic':
      return run(commands.nextTopic);
    case 'universe':
      return run(commands.universe);
    case 'ask':
      return run(commands.ask);
    case 'format':
      return run(commands.format);
    case 'like':
      return run(commands.like);
    case 'save':
      return run(commands.save);
    case 'share-moment':
      return run(commands.shareMoment);
    case 'report':
      return run(commands.report);
    // A Scroll has no calls, no plainer words and no small print. The older readers have, until they go.
    case 'challenge':
    case 'small-print':
    case 'simpler':
      return false;
  }
}
