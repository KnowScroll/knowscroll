import {
  LeaveQuestionSchema,
  QuestionLeftAcceptanceSchema,
  QuestionNoticeAcceptanceSchema,
  SetQuestionNoticeSchema,
} from './room-quiet.js';
import {
  JoinWatchSchema,
  LeaveWatchSchema,
  ReadRoomWatchSchema,
  ReadWatchReelsSchema,
  RoomWatchSchema,
  StartWatchSchema,
  StopWatchSchema,
  WatchJoinedAcceptanceSchema,
  WatchLeftAcceptanceSchema,
  WatchReelsSchema,
  WatchStartedAcceptanceSchema,
  WatchStoppedAcceptanceSchema,
} from './room-watch.js';
import {
  PostRoomFindSchema,
  RoomFindPostedAcceptanceSchema,
  RoomPostVoteAcceptanceSchema,
  VoteRoomPostSchema,
} from './room-posts.js';
import { RequestRoomReelSchema, RoomReelAcceptanceSchema } from './room-reels.js';
import { roomsPost } from './social-problems.js';
import {
  ConstellationVoteAcceptanceSchema,
  DebateVoteAcceptanceSchema,
  NameConstellationSchema,
  ReadRoomSkySchema,
  RoomSkyViewSchema,
  VoteDebateSchema,
} from './rooms-sky.js';
import { ReadRoomListSchema, RoomListSchema } from './rooms-list-and-view-parts.js';
import { ReadRoomFeedSchema, RoomFeedSchema } from './rooms-feed.js';
import { ReadRoomSchema, RoomViewSchema } from './rooms-view.js';
import {
  AwayDismissalSchema,
  DismissAwaySchema,
  InviteToRoomSchema,
  JoinRoomSchema,
  LeaveRoomSchema,
  RoomInviteAcceptanceSchema,
  RoomJoinAcceptanceSchema,
  RoomLeaveAcceptanceSchema,
  RoomPreferencesAcceptanceSchema,
  RoomPresenceAckSchema,
  SetRoomPreferencesSchema,
  SetRoomPresenceSchema,
} from './rooms-membership.js';
import {
  CreatePrivateRoomSchema,
  DeleteRoomSchema,
  PrivateRoomCreationSchema,
  RemoveRoomMemberSchema,
  RenameRoomSchema,
  RoomDeletionAcceptanceSchema,
  RoomInvitesOpenAcceptanceSchema,
  RoomLookAcceptanceSchema,
  RoomMemberRemovalAcceptanceSchema,
  RoomRenameAcceptanceSchema,
  SetInvitesOpenSchema,
  SetRoomLookSchema,
} from './rooms-private.js';
import {
  CreateRoomLinkResultSchema,
  CreateRoomLinkSchema,
  JoinRoomByLinkResultSchema,
  JoinRoomByLinkSchema,
  ResolveRoomLinkSchema,
  RevokeRoomLinkSchema,
  RoomLinkPreviewSchema,
  RoomLinkRevocationSchema,
} from './rooms-invite-links.js';
import {
  CreateDiscussionSchema,
  DiscussionChangesPageSchema,
  DiscussionCreationSchema,
  DiscussionHistoryPageSchema,
  DiscussionViewSchema,
  OpenRoomSnippetSchema,
  ReadDiscussionChangesSchema,
  ReadDiscussionHistorySchema,
  ReadDiscussionSchema,
  RoomMessageAcceptanceSchema,
  RoomSnippetOpeningSchema,
  SendRoomMessageSchema,
} from './rooms-messages.js';
import {
  DiscussionPinAcceptanceSchema,
  PinDiscussionSchema,
  ReadRoomStationsSchema,
  RoomStationsSchema,
} from './rooms-pins-and-stations.js';
import {
  AskInhabitantSchema,
  InhabitantAskAcceptanceSchema,
  ReadRoomTopicsSchema,
  RoomTopicsSchema,
} from './rooms-asks-and-topics.js';
import {
  MarkRoomReadSchema,
  ReadRoomChannelsSchema,
  ReadRoomMembersSchema,
  RoomChannelsSchema,
  RoomMembersSchema,
  RoomReadMarkSchema,
} from './rooms-channels-and-people.js';
import {
  MarkUsefulSchema,
  ReactToRoomMessageSchema,
  RoomReactionAcceptanceSchema,
  UsefulAcceptanceSchema,
} from './rooms-useful-and-reactions.js';

/** The room, who is in it and what a member sets for themselves. */
export const roomsRoomContract = {
  list: roomsPost('/v1/rooms/list', ReadRoomListSchema, RoomListSchema),
  read: roomsPost('/v1/rooms/read', ReadRoomSchema, RoomViewSchema),
  join: roomsPost('/v1/rooms/join', JoinRoomSchema, RoomJoinAcceptanceSchema),
  leave: roomsPost('/v1/rooms/leave', LeaveRoomSchema, RoomLeaveAcceptanceSchema),
  invite: roomsPost('/v1/rooms/invite', InviteToRoomSchema, RoomInviteAcceptanceSchema),
  preferences: roomsPost('/v1/rooms/preferences', SetRoomPreferencesSchema, RoomPreferencesAcceptanceSchema),
  presence: roomsPost('/v1/rooms/presence', SetRoomPresenceSchema, RoomPresenceAckSchema),
  dismissAway: roomsPost('/v1/rooms/away/dismiss', DismissAwaySchema, AwayDismissalSchema),
  topics: roomsPost('/v1/rooms/topics/list', ReadRoomTopicsSchema, RoomTopicsSchema),
  channels: roomsPost('/v1/rooms/channels/read', ReadRoomChannelsSchema, RoomChannelsSchema),
  people: roomsPost('/v1/rooms/members/read', ReadRoomMembersSchema, RoomMembersSchema),
  stations: roomsPost('/v1/rooms/stations', ReadRoomStationsSchema, RoomStationsSchema),
};
/**
 * Private rooms: the maker's commands (a person makes one, renames it, changes its look, turns invites on or off, removes a person,
 * deletes it) and the invite links (a member makes one, the maker takes it back, its holder reads it and joins by it).
 */
export const roomsPrivateContract = {
  createPrivate: roomsPost('/v1/rooms/private/create', CreatePrivateRoomSchema, PrivateRoomCreationSchema),
  rename: roomsPost('/v1/rooms/private/rename', RenameRoomSchema, RoomRenameAcceptanceSchema),
  setLook: roomsPost('/v1/rooms/private/look', SetRoomLookSchema, RoomLookAcceptanceSchema),
  setInvitesOpen: roomsPost('/v1/rooms/private/invites-open', SetInvitesOpenSchema, RoomInvitesOpenAcceptanceSchema),
  removeMember: roomsPost(
    '/v1/rooms/private/members/remove',
    RemoveRoomMemberSchema,
    RoomMemberRemovalAcceptanceSchema,
  ),
  deleteRoom: roomsPost('/v1/rooms/private/delete', DeleteRoomSchema, RoomDeletionAcceptanceSchema),
  createLink: roomsPost('/v1/rooms/private/links/create', CreateRoomLinkSchema, CreateRoomLinkResultSchema),
  revokeLink: roomsPost('/v1/rooms/private/links/revoke', RevokeRoomLinkSchema, RoomLinkRevocationSchema),
  resolveLink: roomsPost('/v1/rooms/links/resolve', ResolveRoomLinkSchema, RoomLinkPreviewSchema),
  joinByLink: roomsPost('/v1/rooms/links/join', JoinRoomByLinkSchema, JoinRoomByLinkResultSchema),
};
/** Discussions, their messages and the labelled AI inhabitants. */
export const roomsDiscussionContract = {
  createDiscussion: roomsPost('/v1/rooms/discussions/create', CreateDiscussionSchema, DiscussionCreationSchema),
  readDiscussion: roomsPost('/v1/rooms/discussions/read', ReadDiscussionSchema, DiscussionViewSchema),
  markRead: roomsPost('/v1/rooms/discussions/mark-read', MarkRoomReadSchema, RoomReadMarkSchema),
  history: roomsPost('/v1/rooms/discussions/history', ReadDiscussionHistorySchema, DiscussionHistoryPageSchema),
  changes: roomsPost('/v1/rooms/discussions/changes', ReadDiscussionChangesSchema, DiscussionChangesPageSchema),
  send: roomsPost('/v1/rooms/discussions/send', SendRoomMessageSchema, RoomMessageAcceptanceSchema),
  openSnippet: roomsPost('/v1/rooms/discussions/snippets/open', OpenRoomSnippetSchema, RoomSnippetOpeningSchema),
  pin: roomsPost('/v1/rooms/discussions/pin', PinDiscussionSchema, DiscussionPinAcceptanceSchema),
  markUseful: roomsPost('/v1/rooms/discussions/useful', MarkUsefulSchema, UsefulAcceptanceSchema),
  react: roomsPost('/v1/rooms/discussions/react', ReactToRoomMessageSchema, RoomReactionAcceptanceSchema),
  askInhabitant: roomsPost('/v1/rooms/inhabitants/ask', AskInhabitantSchema, InhabitantAskAcceptanceSchema),
  /** A member asks for a Reel of the library Scroll a message shows (v6 5.7). */
  requestReel: roomsPost('/v1/rooms/discussions/reel', RequestRoomReelSchema, RoomReelAcceptanceSchema),
};
/** The room's sky and a debate's vote (v3 R-5). */
export const roomsSkyContract = {
  sky: roomsPost('/v1/rooms/sky/read', ReadRoomSkySchema, RoomSkyViewSchema),
  nameConstellation: roomsPost('/v1/rooms/sky/name', NameConstellationSchema, ConstellationVoteAcceptanceSchema),
  voteDebate: roomsPost('/v1/rooms/debates/vote', VoteDebateSchema, DebateVoteAcceptanceSchema),
};
/** Watch together: read the stage, the Reels a room may watch, start one, join, leave and stop (v3 R-10). */
export const roomsWatchContract = {
  watch: roomsPost('/v1/rooms/watch/read', ReadRoomWatchSchema, RoomWatchSchema),
  watchReels: roomsPost('/v1/rooms/watch/reels', ReadWatchReelsSchema, WatchReelsSchema),
  startWatch: roomsPost('/v1/rooms/watch/start', StartWatchSchema, WatchStartedAcceptanceSchema),
  joinWatch: roomsPost('/v1/rooms/watch/join', JoinWatchSchema, WatchJoinedAcceptanceSchema),
  leaveWatch: roomsPost('/v1/rooms/watch/leave', LeaveWatchSchema, WatchLeftAcceptanceSchema),
  stopWatch: roomsPost('/v1/rooms/watch/stop', StopWatchSchema, WatchStoppedAcceptanceSchema),
};
/** The Feed (residents' finds and people's posts), what the residents remember and votes (v3 R-8, R-8b). */
export const roomsFeedContract = {
  feed: roomsPost('/v1/rooms/feed/read', ReadRoomFeedSchema, RoomFeedSchema),
  postFind: roomsPost('/v1/rooms/feed/post', PostRoomFindSchema, RoomFindPostedAcceptanceSchema),
  votePost: roomsPost('/v1/rooms/feed/vote', VoteRoomPostSchema, RoomPostVoteAcceptanceSchema),
};
/** The quiet room: leave a question for people (v3 R-7). */
export const roomsQuietContract = {
  leaveQuestion: roomsPost('/v1/rooms/questions/leave', LeaveQuestionSchema, QuestionLeftAcceptanceSchema),
  questionNotice: roomsPost('/v1/rooms/questions/notice', SetQuestionNoticeSchema, QuestionNoticeAcceptanceSchema),
};
/**
 * Served by the API's rooms controller, with Social's problem family and cache policy. The parts are
 * named so that the declaration the compiler writes for this object stays bounded.
 */
export const roomsContract: typeof roomsRoomContract &
  typeof roomsPrivateContract &
  typeof roomsDiscussionContract &
  typeof roomsSkyContract &
  typeof roomsWatchContract &
  typeof roomsFeedContract &
  typeof roomsQuietContract = {
  ...roomsRoomContract,
  ...roomsPrivateContract,
  ...roomsDiscussionContract,
  ...roomsSkyContract,
  ...roomsWatchContract,
  ...roomsFeedContract,
  ...roomsQuietContract,
};
