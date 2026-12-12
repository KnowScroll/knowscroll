import type { InhabitantStatus } from '@knowscroll/client-core';
import type { PublicPersonRef, RoomKit, RoomYou } from '@knowscroll/contracts';
import { content, printed } from '@knowscroll/design-tokens';
import type { MentionFace, MentionOption } from '../conversations/mention-input';
import { initialOf } from '../conversations/person-avatar';
import { residentColourOf } from './identity/room-emblem';
import { contrastOf } from './identity/room-ground';
import { personColourOf } from './person-look';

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
 * Everyone the reader can @-mention in this discussion, in the order the menu draws them (V6 P04): people with a fresh
 * presence lease ("Here now"), the room's other current members, as the room's people read gives them ("In this room"; none in a room too big to
 * list its members), then the residents ("Living here"; none when the room has none). Residents keep their reasons for being unavailable.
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
