import { useSyncExternalStore } from 'react';
import { threadRowView, type TalkSearch } from '@knowscroll/client-core';
import { MAX_SEARCH_LETTERS } from '@knowscroll/contracts';
import { SearchField, type SearchFieldProps } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import type { TalkLists } from '../conversations/talk-list';
import { PartWorldDisc } from '../threads/part-world';

const CHIP_FACE = 22;

/** The one chat or thread that is searched, as the field shows it, from the lists Talk has. */
function whereOf(lists: TalkLists, within: string): SearchFieldProps['where'] {
  const chat = lists.people.find(({ conversation }) => conversation.conversationId === within);
  if (chat !== undefined)
    return { face: <PersonAvatar person={chat.peer} size={CHIP_FACE} />, name: chat.peer.displayName };
  const thread = lists.threads.find((item) => item.thread.threadId === within);
  if (thread !== undefined)
    return {
      face: <PartWorldDisc assetId={thread.root.target.assetId} size={CHIP_FACE} />,
      name: threadRowView(thread).title,
    };
  return undefined;
}

/** The field of a search, for its page and for the column alike. */
export function SearchBar({
  search,
  lists,
  short = false,
  ...field
}: Pick<SearchFieldProps, 'onClose' | 'autoFocus'> & {
  readonly search: TalkSearch;
  readonly lists: TalkLists;
  /** There is no room in the field for all of its words. */
  readonly short?: boolean;
}) {
  const { typed } = useSyncExternalStore(search.subscribe, search.getState, search.getState);
  const { within } = search;
  const where = within === undefined ? undefined : whereOf(lists, within);
  return (
    <SearchField
      {...field}
      label={
        within === undefined
          ? 'Search names and messages'
          : where === undefined
            ? 'Search this chat'
            : `Search in ${where.name}`
      }
      placeholder={where !== undefined ? 'Search' : short ? 'Names and messages' : undefined}
      where={where}
      value={typed}
      onChange={search.type}
      maxLength={MAX_SEARCH_LETTERS}
      testID="search-field"
    />
  );
}
