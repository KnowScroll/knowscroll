import type { InhabitantStatus } from '@knowscroll/client-core';
import type { PublicPersonRef, RoomKit, RoomMessage, RoomYou } from '@knowscroll/contracts';
import { content, printed } from '@knowscroll/design-tokens';
import type { MentionFace, MentionOption } from '../conversations/mention-input';
import { initialOf } from '../conversations/person-avatar';
import { residentColourOf } from './identity/room-emblem';
import { contrastOf } from './identity/room-ground';
import { personColourOf } from './person-look';

/** The most people the menu offers under "In this room": the ones who spoke most lately. */
const ROOM_PEOPLE_MAX = 20;

/** Cream or ink, whichever reads on this colour. */
const foregroundOn = (colour: string): string =>
  contrastOf(colour, printed.onAccent) >= contrastOf(colour, printed.ink) ? printed.onAccent : printed.ink;

/** Off mutes ambient replies, not explicit asks. Keep-out prevents the resident reading this member's words. */
export function residentMentionOptions(
  inhabitants: readonly InhabitantStatus[],
  you: Pick<RoomYou, 'aiLevel' | 'keepOut'> | undefined,
  kit?: Pick<RoomKit, 'palette'>,
): readonly MentionOption[] {
  return inhabitants.map((entry) => {
    const unavailable =
      you?.keepOut === true
        ? 'Your messages are kept out of AI'
        : entry.ask === 'preparing'
          ? 'Reply in progress'
          : entry.ask === 'resting'
            ? 'Resting for now'
            : entry.ask === 'paused'
              ? 'Room is paused'
              : undefined;
    const colour = kit === undefined ? content.ink : residentColourOf(kit, entry.inhabitant);
    return {
      id: entry.inhabitant,
      kind: 'resident' as const,
      name: entry.name,
      insert: entry.name,
      label: entry.label,
      section: 'residents' as const,
      face: {
        colour,
        foreground: kit === undefined ? content.paper : foregroundOn(colour),
        initial: initialOf(entry.name),
      },
      disabled: unavailable !== undefined,
      status: unavailable ?? (you?.aiLevel === 'off' ? 'AI is Off; direct asks still work' : undefined),
    };
  });
}

const personOption = (person: PublicPersonRef, section: 'here' | 'room'): MentionOption => {
  const face: MentionFace = {
    colour: personColourOf(person.personId),
    foreground: printed.onAccent,
    initial: initialOf(person.displayName),
  };
  return {
    id: person.personId,
    kind: 'person',
    name: person.displayName,
    insert: person.handle,
    label: section === 'here' ? 'in the room now' : 'in this room',
    section,
    face,
  };
};

/**
 * The people the screen has seen speak in this discussion, the latest speaker first, never the reader and never someone
 * in `leaveOut`. The room has no member list to read, so the menu's "In this room" is what the discussion shows; the
 * server decides again at send time, and a name that is not a current member stays plain words.
 */
export function peopleSeen(
  messages: readonly RoomMessage[],
  ownPersonId: string | undefined,
  leaveOut: ReadonlySet<string>,
): readonly PublicPersonRef[] {
  const seen = new Map<string, PublicPersonRef>();
  for (const message of [...messages].reverse()) {
    if (message.status !== 'available' || message.blockedByYou === true || message.author.kind !== 'person') continue;
    const { personId } = message.author;
    if (personId !== ownPersonId && !leaveOut.has(personId) && !seen.has(personId)) seen.set(personId, message.author);
  }
  return [...seen.values()].slice(0, ROOM_PEOPLE_MAX);
}

/**
 * Everyone the reader can @-mention in this discussion, in the order the menu draws them (V6 P04): people with a fresh
 * presence lease ("Here now"), the other people of the room ("In this room"), then the residents ("Living here"; none
 * when the room has none). Residents keep their reasons for being unavailable.
 */
export function roomMentionOptions(input: {
  readonly hereNow: readonly PublicPersonRef[];
  readonly others: readonly PublicPersonRef[];
  readonly inhabitants: readonly InhabitantStatus[];
  readonly you: Pick<RoomYou, 'aiLevel' | 'keepOut'> | undefined;
  readonly kit?: Pick<RoomKit, 'palette'> | undefined;
}): readonly MentionOption[] {
  return [
    ...input.hereNow.map((person) => personOption(person, 'here')),
    ...input.others.map((person) => personOption(person, 'room')),
    ...residentMentionOptions(input.inhabitants, input.you, input.kit),
  ];
}
