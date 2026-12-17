import type { ReactNode } from 'react';
import type { InhabitantStatus, PointedAsk } from '@knowscroll/client-core';
import type { ResidentRole, RoomMessage } from '@knowscroll/contracts';
import { MenuRow, type IconName } from '@knowscroll/ui';
import type { MenuEnd } from '../conversations/chat-message';
import { actionsFor, cardTitle } from './room-message-actions';

/** Why a resident can't be asked now. */
const REASONS = {
  available: undefined,
  preparing: 'is preparing a reply',
  resting: 'is resting for now',
} as const satisfies Record<InhabitantStatus['ask'], string | undefined>;

/** The three ways to point a resident at a message (R3 B1, C2, C3). */
const ASKS: readonly {
  readonly kind: PointedAsk;
  /** The room's resident of this role is asked. */
  readonly role: ResidentRole;
  readonly icon: IconName;
  readonly label: (name: string) => string;
  readonly hint: (name: string) => string;
}[] = [
  {
    kind: 'about',
    role: 'explainer',
    icon: 'mention',
    label: (name) => `Ask ${name} about this`,
    hint: (name) => `${name} explains it.`,
  },
  {
    kind: 'other_side',
    role: 'skeptic',
    icon: 'swap',
    label: () => 'Other side',
    hint: (name) => `${name} argues the opposite.`,
  },
  {
    kind: 'challenge',
    role: 'skeptic',
    icon: 'question',
    label: () => 'Challenge',
    hint: (name) => `${name} checks it.`,
  },
];

export interface RoomRowsContext {
  readonly ownPersonId: string | undefined;
  readonly residents: readonly InhabitantStatus[];
  /** False in a room that is closed: what would write into it is not offered. */
  readonly canPost: boolean;
  readonly onStartThread: (messageId: string) => void;
  readonly onStartTopic: (message: RoomMessage) => void;
  readonly onAsk: (kind: PointedAsk, messageId: string) => void;
  readonly onUseful: (messageId: string, useful: boolean) => void;
}

interface Row {
  readonly id: string;
  readonly icon: IconName;
  readonly label: string;
  /** What it does, for a screen reader. */
  readonly hint?: string;
  /** Why it can't be used now: it is drawn under the label, and the row is off. */
  readonly off?: string | undefined;
  /** It opens a page or a sheet. */
  readonly opens?: boolean;
  readonly act: () => void;
}

/**
 * What a room adds to the menu of a message, between Copy and Report: start a thread from a shared Reel or Scroll, start a
 * topic from words, ask a resident about it, and mark it useful (never your own). Nothing here is visible to the author,
 * changes anyone's universe or counts as evidence.
 */
function rowsOf(message: RoomMessage, context: RoomRowsContext): readonly Row[] {
  const { canPost, residents } = context;
  const { messageId } = message;
  const can = actionsFor(message, context.ownPersonId);
  const marked = message.status === 'available' && message.usefulByYou === true;
  const title = cardTitle(message);
  const thread: Row = {
    id: 'start-thread',
    icon: 'branch',
    label: 'Start a thread from this',
    hint: `A thread is a discussion about ${title === undefined ? 'this' : `“${title}”`}, in this room.`,
    opens: true,
    act: () => context.onStartThread(messageId),
  };
  const topic: Row = {
    id: 'start-topic',
    icon: 'hash',
    label: 'Start a topic from this',
    opens: true,
    act: () => context.onStartTopic(message),
  };
  const asks = ASKS.flatMap((ask): Row[] => {
    const resident = residents.find((candidate) => candidate.role === ask.role);
    if (resident === undefined) return [];
    const reason = REASONS[resident.ask];
    return [
      {
        id: `ask-${ask.kind}`,
        icon: ask.icon,
        label: ask.label(resident.name),
        hint: ask.hint(resident.name),
        off: reason === undefined ? undefined : `${resident.name} ${reason}`,
        act: () => context.onAsk(ask.kind, messageId),
      },
    ];
  });
  const useful: Row = {
    id: 'useful',
    icon: 'thumb',
    label: marked ? 'Marked useful · take it back' : 'Useful',
    act: () => context.onUseful(messageId, !marked),
  };
  return [
    ...(can.canStartThread && canPost ? [thread] : []),
    ...(can.canStartTopic && canPost ? [topic] : []),
    ...(can.canAsk && canPost ? asks : []),
    ...(can.canUseful && canPost ? [useful] : []),
  ];
}

/** The rows as the menu draws them, or nothing when this message has none. */
export function roomMessageRows(
  message: RoomMessage,
  context: RoomRowsContext,
): ((menu: MenuEnd) => ReactNode) | undefined {
  const rows = rowsOf(message, context);
  if (rows.length === 0) return undefined;
  return ({ close, leave }) =>
    rows.map(({ id, icon, label, hint, off, opens = false, act }) => (
      <MenuRow
        key={id}
        icon={icon}
        label={label}
        hint={hint}
        {...(off === undefined ? null : { detail: off, disabled: true })}
        onPress={() => {
          if (opens) close();
          else leave();
          act();
        }}
        testID={`menu-${id}`}
      />
    ));
}
