import {
  AI_INHABITANT_BLURBS,
  AI_INHABITANT_LABELS,
  ResidentColourSchema,
  type AiAuthor,
  type ResidentColour,
  type RoomIdentity,
  type RoomInhabitant,
  type RoomLimits,
  type RoomSummary,
  type RoomYou,
} from '@knowscroll/contracts';
import type { CatalogueSnapshot } from '../../content/public.js';
import type { AllowanceRates } from '../domain/residents/allowance.js';
import { memberOf, type CastMember } from '../domain/residents/cast.js';
import type { ResidentId } from '../domain/residents/roles.js';
import { PERSON_ASKS_PER_HOUR, ROOM_ASKS_PER_DAY } from '../domain/residents/contribution.js';
import { FEED_RULES } from '../domain/residents/feed.js';
import { RULES } from '../domain/kinds.js';
import { POST_RULES } from '../domain/posts.js';
import { UNPROMPTED_CAPS } from '../domain/residents/router.js';
import { kitToShow } from './kit.js';
import type { MemberRow, RoomRow } from './ports.js';

/**
 * The face a room shows (D-170): its approved kit if it still validates, else the default its ID gives it. A stored
 * value never reaches a client unchecked.
 */
export function identityOf(room: RoomRow): RoomIdentity {
  return { kit: kitToShow(room.face.kit, room.roomId) };
}

/** A room as lists and previews name it. No member, activity or online count. */
export function roomSummary(room: RoomRow, catalogue: CatalogueSnapshot): RoomSummary {
  return {
    roomId: room.roomId,
    name: room.name,
    kind: room.kind,
    description: room.description,
    ...(room.topic === null
      ? {}
      : { topic: { kind: room.topic.kind, id: room.topic.id, label: catalogue.label(room.topic.id) } }),
    joinRule: RULES[room.kind].join === 'open' ? 'open' : 'invite_only',
    status: room.status,
    identity: identityOf(room),
  };
}

/** The colour a resident wears: the cast row's, which `checkCast` kept inside the resident colours of the contract. */
const colourOf = (member: CastMember): ResidentColour => {
  const parsed = ResidentColourSchema.safeParse(member.colour);
  return parsed.success ? parsed.data : 'mint';
};

/**
 * A resident as the wire draws a message's author: its name, role and colour from the room's cast, and the label every AI carries,
 * which comes from the role and never from a message. A resident the cast does not have (it cannot happen: a cast row is never
 * deleted while its room lives) is drawn as a plain Explainer under its ID, so a reader never meets an unlabelled author.
 */
export function residentAuthorOf(cast: readonly CastMember[], residentId: ResidentId): AiAuthor {
  const member = memberOf(cast, residentId);
  const role = member?.role ?? 'explainer';
  return {
    kind: 'ai',
    residentId,
    role,
    name: member?.name ?? residentId,
    colour: member === undefined ? 'mint' : colourOf(member),
    label: AI_INHABITANT_LABELS[role],
  };
}

/** The labelled AI residents a room has, with the names they go by. The label comes from the role, never from a message. */
export function inhabitantsOf(cast: readonly CastMember[]): RoomInhabitant[] {
  return cast.map((member) => ({
    residentId: member.residentId,
    role: member.role,
    name: member.name,
    colour: colourOf(member),
    label: AI_INHABITANT_LABELS[member.role],
    blurb: AI_INHABITANT_BLURBS[member.role],
  }));
}

/** The caller's own settings in a room as the contract names them. */
export const youOf = (member: MemberRow, room: RoomRow): RoomYou => ({
  aiLevel: member.aiLevel,
  keepOut: member.keepOut,
  notify: member.notify,
  ...(member.noticeSeenAt === null ? {} : { noticeSeenAt: member.noticeSeenAt.toISOString() }),
  ...(room.makerAccountId === member.accountId ? { isMaker: true as const } : {}),
});

/**
 * What the room's AI may do, from the same constants the bounds and the router use, so the room menu can never say
 * one thing while the rules do another (D-068, D-167).
 */
export function limitsOf(rates: AllowanceRates): RoomLimits {
  return {
    asked: { perPersonPerHour: PERSON_ASKS_PER_HOUR, perRoomPerDay: ROOM_ASKS_PER_DAY },
    unprompted: {
      humanMessagesPerTurn: UNPROMPTED_CAPS.humanMessagesPerTurn,
      perHour: UNPROMPTED_CAPS.roomPerHour,
      turnsPerMessage: rates.perMessage,
      turnsPerPersonHour: rates.perPersonHour,
      explainerPerHour: UNPROMPTED_CAPS.residentPerHour.explainer,
      skepticPerHour: UNPROMPTED_CAPS.residentPerHour.skeptic,
    },
    feed: {
      postsPerDay: FEED_RULES.postsPerDay,
      restHours: FEED_RULES.residentRestMs / 3_600_000,
      memberPostsPerDay: POST_RULES.perDay,
    },
  };
}
