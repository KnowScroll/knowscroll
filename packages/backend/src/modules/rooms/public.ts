import type { z } from 'zod';
import type {
  AwayDismissalSchema,
  ConstellationVoteAcceptanceSchema,
  CreateRoomLinkResultSchema,
  DebateVoteAcceptanceSchema,
  DiscussionChangesPageSchema,
  DiscussionCreationSchema,
  DiscussionHistoryPageSchema,
  DiscussionPinAcceptanceSchema,
  DiscussionViewSchema,
  InhabitantAskAcceptanceSchema,
  RoomChannelsSchema,
  RoomFeedSchema,
  RoomFindPostedAcceptanceSchema,
  RoomPostVoteAcceptanceSchema,
  QuestionLeftAcceptanceSchema,
  RoomReactionAcceptanceSchema,
  RoomReelAcceptanceSchema,
  QuestionNoticeAcceptanceSchema,
  PrivateRoomCreationSchema,
  RoomDeletionAcceptanceSchema,
  RoomInviteAcceptanceSchema,
  RoomLinkPreviewSchema,
  RoomLinkRevocationSchema,
  RoomInvitesOpenAcceptanceSchema,
  RoomLookAcceptanceSchema,
  RoomMemberRemovalAcceptanceSchema,
  RoomRenameAcceptanceSchema,
  RoomJoinAcceptanceSchema,
  RoomLeaveAcceptanceSchema,
  RoomListSchema,
  RoomMembersSchema,
  RoomMessageAcceptanceSchema,
  RoomMessageHidingAcceptanceSchema,
  RoomModerationAcceptanceSchema,
  RoomPreferencesAcceptanceSchema,
  RoomPresenceAckSchema,
  RoomReadMarkSchema,
  RoomReportsSchema,
  RoomSkyViewSchema,
  RoomSnippetOpeningSchema,
  RoomStationsSchema,
  RoomTopicsSchema,
  RoomViewSchema,
  RoomWatchSchema,
  UsefulAcceptanceSchema,
  WatchJoinedAcceptanceSchema,
  WatchLeftAcceptanceSchema,
  WatchReelsSchema,
  WatchStartedAcceptanceSchema,
  WatchStoppedAcceptanceSchema,
  JoinRoomByLinkResult,
} from '@knowscroll/contracts';
import type { PersonalAuthority, PersonalScopeTx } from '../identity/public.js';
import type { CastDueJob, CastPassJob, ContributeJob, SceneDueJob, ScenePassJob, SummariseJob } from './events.js';
import type { Result } from './application/ports.js';

export type { Result as RoomResult, RoomRefusal, ReadRoomReports, RoomReportRow } from './application/ports.js';
export {
  CastDueJobSchema,
  CastPassJobSchema,
  ContributeJobSchema,
  SceneDueJobSchema,
  ScenePassJobSchema,
  SummariseJobSchema,
  FeedHeartbeatJobSchema,
  PurgeRoomJobSchema,
  ReelFeedJobSchema,
  SweepDeletedRoomsJobSchema,
  castDueQueue,
  castPassQueue,
  contributeQueue,
  sceneDueQueue,
  scenePassQueue,
  summariseQueue,
  feedHeartbeatQueue,
  purgeRoomQueue,
  reelFeedQueue,
  sweepDeletedRoomsQueue,
  type CastDueJob,
  type CastPassJob,
  type ContributeJob,
  type SceneDueJob,
  type ScenePassJob,
  type SummariseJob,
  type FeedHeartbeatJob,
  type PurgeRoomJob,
  type ReelFeedJob,
  type SweepDeletedRoomsJob,
} from './events.js';
export { LIBRARY_CAST, libraryRoomSeeds } from './application/library-rooms.js';
export type { CastMember } from './domain/residents/cast.js';
export { UNPROMPTED_CAPS } from './domain/residents/router.js';
export type { RoomSeed } from './application/seeds.js';
export type { PurgeRoom, SweepDeletedRooms } from './application/purge-room.js';

/**
 * Idea rooms: a room bound to a library topic, its members, the discussions held in it and the
 * labelled AI inhabitants that answer when a member asks (D-051). Every method takes the caller's
 * claimed authority and an unparsed body and rechecks authority itself: membership of the room,
 * its status and the caller's role. Answers use one `unavailable` shape for a stranger, a person
 * who left or was removed, and a missing room, so nothing says why. Reads create no evidence, and
 * no answer says what anyone watched. A list, a preview and a station count nobody; a member's own view
 * of a room names who is here (a number only from three), the member total and the last message (D-069).
 */
export interface RoomUseCases {
  /**
   * A member asks for a Reel of the library Scroll that a message of a discussion shows ("Make it a Reel", v6 5.7, D-500). A Reel the
   * library already holds is posted at once and counts for nothing; otherwise the ask joins the world's one queue in front of cutroom-v2
   * (one live request for each recipe, and a second ask for it joins it) within three limits of a UTC day, and the Reel, or "could not
   * make this one", is posted by the worker when the engine is done. A world with no Reel maker answers `unavailable_here`; a limit
   * answers which one. A message that is not a Scroll card of the library, or a Scroll no Reel can be made of, is `unavailable`.
   * The same command again is answered the same way.
   */
  requestReel(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomReelAcceptanceSchema>>>;
  /**
   * The room's Feed for a member (v3 R-8, R-8b, D-248, D-274): residents' finds and members' own posts side by side, in
   * the order they ask for (Hot, New or Top), each with its votes as a number, and what the residents remember. Off lists no find;
   * Quieter holds a find's note back. Writes nothing.
   */
  feed(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomFeedSchema>>>;
  /**
   * A member posts a find to the Feed: their own headline and words and one link, a library Reel or Scroll or a plain source
   * (v3 R-8b, D-271, D-272). No model is called. At most three a member a room a UTC day.
   */
  postFind(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomFindPostedAcceptanceSchema>>>;
  /** A member votes up on a post or takes the vote back (D-273). People only; a count and never who. */
  votePost(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomPostVoteAcceptanceSchema>>>;
  /** The room's sky for a member: stars, the constellation and the name vote while one is open (D-174, D-175). */
  sky(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomSkyViewSchema>>>;
  /** The member's vote for a constellation's name, changeable until the vote closes. */
  nameConstellation(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof ConstellationVoteAcceptanceSchema>>>;
  /**
   * The room's stage for a member: the Reel being watched together (the time on the server's clock, whether they joined, "N watching"
   * only from three) or, when none is, whether they may start one and what was last on the stage (v3 R-10, D-256). No answer carries
   * anyone's playback position. Writes nothing.
   */
  watch(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomWatchSchema>>>;
  /** The library Reels under the room's topic, for the member about to start one. Writes nothing. */
  watchReels(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof WatchReelsSchema>>>;
  /** A member starts Watch together on a library Reel of the room's topic and joins it; refused while recording is paused (D-258). */
  startWatch(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof WatchStartedAcceptanceSchema>>>;
  /** A member says they are watching the session that is on; refused while recording is paused (D-258). */
  joinWatch(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof WatchJoinedAcceptanceSchema>>>;
  /** A member leaves the stage: they are no longer counted and nothing of theirs is kept. */
  leaveWatch(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof WatchLeftAcceptanceSchema>>>;
  /** The member who shared the session, or a moderator, ends it for everyone. */
  stopWatch(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof WatchStoppedAcceptanceSchema>>>;
  /** Leaves a question for the next person: a topic, a card in General and, when asked, a resident's answer (v3 R-7, D-242). */
  leaveQuestion(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof QuestionLeftAcceptanceSchema>>>;
  /** The asker's own switch for being told when a person answers a question, and their acknowledgement of an answer. */
  questionNotice(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof QuestionNoticeAcceptanceSchema>>>;
  /** The member's vote on a debate's side, changeable until it closes (D-176). */
  voteDebate(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DebateVoteAcceptanceSchema>>>;
  list(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomListSchema>>>;
  read(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomViewSchema>>>;
  join(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomJoinAcceptanceSchema>>>;
  leave(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomLeaveAcceptanceSchema>>>;
  invite(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomInviteAcceptanceSchema>>>;
  /**
   * Makes a private room: the caller is its maker and first member and the named friends are invited. No topic, no AI. Refused with
   * `limit_reached` at the most rooms a person may make (a deleted one frees a place).
   */
  createPrivateRoom(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof PrivateRoomCreationSchema>>>;
  /** The maker renames their private room. */
  renameRoom(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomRenameAcceptanceSchema>>>;
  /** The maker gives their private room a new look from the kit's vocabulary (the palette must read). */
  setRoomLook(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomLookAcceptanceSchema>>>;
  /** The maker turns invitations by other members on or off (the maker may always invite). */
  setInvitesOpen(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomInvitesOpenAcceptanceSchema>>>;
  /** The maker removes a member of their private room, who cannot come back. */
  removeMember(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomMemberRemovalAcceptanceSchema>>>;
  /**
   * The maker deletes their private room. It is gone for every member at once and a worker job deletes its rows; a second delete finds
   * no room and answers `unavailable`.
   */
  deleteRoom(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomDeletionAcceptanceSchema>>>;
  /**
   * A member makes the room's invite link (any member while invites are on, the maker always), which replaces the link there was. The
   * first answer carries the secret, once.
   */
  createRoomLink(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof CreateRoomLinkResultSchema>>>;
  /** The maker, or the member who made it, takes the room's link back. */
  revokeRoomLink(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomLinkRevocationSchema>>>;
  /**
   * What a link shows its holder before they join: the room's name and look, who made the link, up to three people inside and how many.
   * Every link that cannot be used reads the same `unavailable`.
   */
  resolveRoomLink(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomLinkPreviewSchema>>>;
  /**
   * Joins a private room by a link's secret and sends the person who made the link a friend request when the rules allow one. A real
   * link that ran out, was taken back or points at a full room is answered exactly (as an answer, not a refusal); everything else that
   * keeps the holder out is `unavailable`.
   */
  joinRoomByLink(authority: PersonalAuthority, input: unknown): Promise<Result<JoinRoomByLinkResult>>;
  moderate(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomModerationAcceptanceSchema>>>;
  /** The caller's own AI level, keep-out choice and notice acknowledgement in a room (D-062). */
  setPreferences(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomPreferencesAcceptanceSchema>>>;
  /**
   * The caller's device has the room open, or has closed it: a lease of one minute that shows their face (D-069). A return
   * after a long absence to enough new messages opens the window's "while you were away" (D-169).
   */
  setPresence(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomPresenceAckSchema>>>;
  /** The caller has read their "while you were away": it is not shown again. */
  dismissAway(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof AwayDismissalSchema>>>;
  /**
   * The room's channels and threads for a member, in the order the screen draws them: a live Watch together row, General, the Feed
   * (once it holds a post they may see) and pinned topics, then the first threads by the Hot order, each with whether it holds
   * something new for them (a message from someone else after what they last read). Only a member reads it. Writes nothing.
   */
  channels(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomChannelsSchema>>>;
  /**
   * The people panel for a member: who has the room open (themselves first), the other current members with how long ago they were last
   * here in coarse steps (only in a room of at most 20 people) and the residents with their role. Only a member reads it. Writes nothing.
   */
  members(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomMembersSchema>>>;
  /**
   * The member has looked at a discussion up to a message, so its dot goes. Private bookkeeping with no receipt: the mark only moves
   * forward, never past the newest message, and nothing is announced.
   */
  markRead(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomReadMarkSchema>>>;
  /** The room's topics as a forum list: pinned first, then Hot, New or Unanswered, with one tag when asked (D-167). */
  topics(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomTopicsSchema>>>;
  create(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionCreationSchema>>>;
  send(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomMessageAcceptanceSchema>>>;
  pin(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionPinAcceptanceSchema>>>;
  hideMessage(
    authority: PersonalAuthority,
    input: unknown,
  ): Promise<Result<z.infer<typeof RoomMessageHidingAcceptanceSchema>>>;
  /** The caller marks a message Useful, or takes the mark back: one per member per message, never their own (D-167). */
  markUseful(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof UsefulAcceptanceSchema>>>;
  /**
   * The caller puts one of the five reactions on a message, or takes it off; the wanted state again changes nothing. Only people react
   * (Talk's kinds, as in a chat).
   */
  react(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomReactionAcceptanceSchema>>>;
  /** The reports on this room's messages, for its moderators alone (D-055). */
  reports(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomReportsSchema>>>;
  readDiscussion(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionViewSchema>>>;
  history(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionHistoryPageSchema>>>;
  changes(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionChangesPageSchema>>>;
  openSnippet(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomSnippetOpeningSchema>>>;
  ask(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof InhabitantAskAcceptanceSchema>>>;
  /** The room stations of the caller's own map (U01, U02), each beside the place of its topic. */
  stations(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomStationsSchema>>>;
}
export const ROOM_USE_CASES = Symbol('rooms.useCases');

/**
 * Port for the socket gateway: whether this account is a current member of the room, which is what lets a
 * socket subscribe to the room's hints. A lookup by IDs with no scope: it reads one membership row and decides
 * nothing else.
 */
export type ReadRoomMembership = (accountId: string, roomId: string) => Promise<boolean>;
export const READ_ROOM_MEMBERSHIP = Symbol('rooms.readRoomMembership');

/**
 * The worker's consumer of `rooms.contribute`: one member's ask of an AI inhabitant becomes at most
 * one labelled message. It acts as a system actor for the asker's universe and epoch and rechecks
 * membership, the room's status and the ask itself before it stores anything.
 */
export type ContributeAsInhabitant = (job: ContributeJob, signal: AbortSignal) => Promise<void>;
export const CONTRIBUTE_AS_INHABITANT = Symbol('rooms.contributeAsInhabitant');

/**
 * Port: a message of a room discussion the caller can see, for a report: its room and the account that
 * wrote it (none for an AI inhabitant). A caller who is not a current member of the room, a message a
 * moderator removed or that was deleted, and an unknown ID are all absent. Read inside the caller's
 * personal transaction; it decides nothing else.
 */
export type ReadReportableRoomMessage = (
  scope: PersonalScopeTx,
  accountId: string,
  messageId: string,
) => Promise<{ readonly roomId: string; readonly authorAccountId: string | null } | undefined>;
export const READ_REPORTABLE_ROOM_MESSAGE = Symbol('rooms.readReportableRoomMessage');

/** Bound by Feedback: the reports on one room's messages, for that room's moderators. */
export const READ_ROOM_REPORTS = Symbol('rooms.readRoomReports');

/**
 * The worker's consumers of `rooms.cast-due` and `rooms.cast-pass` (D-162, D-164): whether a resident answers a
 * message on its own, and the model call of a turn the router allowed. Registered only when the worker holds the
 * rooms grant (`KS_REASONING_ROOM_ENABLED`), so a world that leaves residents off leaves the jobs for one that
 * has it. Each acts as a system actor for the universe of the person whose message set it off and rechecks
 * everything before it writes.
 */
export type DecideCast = (job: CastDueJob) => Promise<void>;
export const DECIDE_CAST = Symbol('rooms.decideCast');
export type RunCastPass = (job: CastPassJob, signal: AbortSignal) => Promise<void>;
export const RUN_CAST_PASS = Symbol('rooms.runCastPass');

/**
 * The worker's consumers of `rooms.scene-due` and `rooms.scene-pass` (v6 5.4): whether a scene or a greeting begins in a room where
 * a person is, and the planning call and the lines of one. Registered with the cast jobs, only where the worker holds the rooms grant.
 * Each acts as a system actor for the universe of the member whose presence beat queued it, only to take the room lock in order and
 * to stop when that person is gone; nothing is posted unless a person is still here when it is.
 */
export type DecideScene = (job: SceneDueJob) => Promise<void>;
export const DECIDE_SCENE = Symbol('rooms.decideScene');
export type RunScenePass = (job: ScenePassJob, signal: AbortSignal) => Promise<void>;
export const RUN_SCENE_PASS = Symbol('rooms.runScenePass');

/**
 * The worker's consumer of `rooms.summarise` (D-169): the model call that writes one window's "while you were away", under
 * the room scope, as a resident's habit. Registered with the cast jobs, only where the worker holds the rooms grant.
 */
export type Summarise = (job: SummariseJob, signal: AbortSignal) => Promise<void>;
export const SUMMARISE = Symbol('rooms.summarise');

/**
 * The worker's consumer of `rooms.purge-room`: it deletes every row of a deleted room in small batches, children before parents. It
 * acts as a system actor with no personal scope, because the rows are the room's and no person's; it does nothing for a room that
 * is not deleted. And the scheduled `rooms.sweep-deleted-rooms`, which hands each deleted room that still holds rows to it.
 */
export const PURGE_ROOM = Symbol('rooms.purgeRoom');
export const SWEEP_DELETED_ROOMS = Symbol('rooms.sweepDeletedRooms');

/**
 * Port for the socket gateway: a member of the room is typing in a discussion, which only holds back an AI turn
 * for a few seconds (D-067, D-165). Writes no person and no text; a non-member writes nothing and cannot tell.
 */
export type HoldCast = (hint: {
  readonly accountId: string;
  readonly roomId: string;
  readonly discussionId: string;
}) => Promise<void>;
export const HOLD_CAST = Symbol('rooms.holdCast');

/**
 * The worker's consumer of `rooms.feed-heartbeat` (v3 R-8, D-248): every ten minutes each open room with someone listening and a person present gets
 * a look from its residents. A look writes the room's memory again when due (one call, as an `ambient` role) and posts a find about
 * a library asset the room has not seen (one call, the model writing only the note; code chose the asset). Both run under the
 * nonpersonal `rooms` scope and make no call when there is nothing to do. Registered only where the worker holds the rooms grant
 * and `KS_ROOMS_FEED_ENABLED` is on. It throws when a room could not be looked at, so the job retries; everything it stores
 * is idempotent by (room, kind, slot).
 */
export type RunFeedHeartbeat = (
  signal: AbortSignal,
  onRoomFailed: (slug: string, error: unknown) => void,
) => Promise<void>;
export const RUN_FEED_HEARTBEAT = Symbol('rooms.runFeedHeartbeat');

/**
 * The worker's consumer of `rooms.reel-feed` (v6 5.7, D-500): follows what cutroom-v2 holds, posts the Reels made and the failures to the
 * rooms that asked, and orders the oldest queued recipe when the engine holds nothing and `mayOrder` is not false (the world's switch: off, a
 * turn only follows). No model is called. Bound by the worker, and `null` where the world has no cutroom-v2 settings, so the job is not
 * served there.
 */
export type RunReelFeed = (options?: { readonly mayOrder?: boolean }) => Promise<void>;
export const RUN_REEL_FEED = Symbol('rooms.runReelFeed');

/**
 * What the matchmaker may know of one person's engine rooms (v6 5.3): how many they are in now, and the topics of the engine rooms
 * they are in, left or were removed from. Nothing else of a room: no name, no member, no message and no time. A room that was
 * deleted counts for nothing.
 */
export interface EngineStanding {
  /** Engine rooms the person is a current member of. A room has a person once it is open, so a room still being formed has none. */
  readonly engineRooms: number;
  /**
   * The topics of those rooms and of the engine rooms the person left or was removed from, each once. The matchmaker never groups
   * a person on one of these again: a person is in one room on a topic, and "Rooms you left … are never matched with you again".
   */
  readonly topics: readonly { readonly kind: 'planet' | 'system'; readonly id: string }[];
  /**
   * The topics of the engine rooms the person left or was removed from, each once, while those rooms still exist. The matchmaker
   * keeps them in its own table, so the memory outlasts the room, which is purged some time after it rests.
   */
  readonly left: readonly { readonly kind: 'planet' | 'system'; readonly id: string }[];
}

/**
 * Port, implemented by Rooms and bound at the composition root: the standing of `accountId` among the engine rooms. Read inside the
 * caller's personal transaction (the caller is that person's own scope); it decides nothing and writes nothing.
 */
export type ReadEngineStanding = (scope: PersonalScopeTx, accountId: string) => Promise<EngineStanding>;
export const READ_ENGINE_STANDING = Symbol('rooms.readEngineStanding');

/**
 * What the matchmaker may do to an engine room inside a person's own scope (v6 5.3): read the card of a room that is being formed or
 * is open, and let people in, opening a forming room. Bound by the API, where a person answers an invitation.
 */
export type { AdmitOutcome, EngineRoomCard, EngineRooms } from './application/engine-rooms.js';
export const ENGINE_ROOMS = Symbol('rooms.engineRooms');

/**
 * What the matchmaker and the operator may do to an engine room's life, with no personal scope (v6 5.3): store a room that is being
 * formed, delete it when it never opens, rest a quiet room, delete a rested one and list the open rooms that need someone. Bound by
 * the worker.
 */
export type { EngineLifecycle, FormingRoom, OpenEngineRoom } from './application/engine-rooms.js';
export const ENGINE_LIFECYCLE = Symbol('rooms.engineLifecycle');

/**
 * The room writer (v6 5.3): one model call that writes an engine room's name, description, look and residents from the topic's title and
 * description alone, with every word checked by code. Registered only where the worker holds the rooms grant
 * (`KS_REASONING_ROOM_ENABLED`). Never called inside a transaction.
 */
export type { CheckedRoom, RoomDraftFacts } from './application/room-writer-check.js';
export type { RoomTopicText, WriteEngineRoom, WriteRoomOutcome } from './application/room-writer.js';
export const WRITE_ENGINE_ROOM = Symbol('rooms.writeEngineRoom');
