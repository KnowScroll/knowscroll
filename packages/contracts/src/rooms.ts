/**
 * Idea rooms (blueprint §17, D-051): a room bound to a library topic, the discussions held in it
 * and, in a discussion, the Reel or Scroll it is about. Rooms own their members and messages. A room message is conversation, never consumption evidence: joining, chatting,
 * pinning and asking an AI inhabitant create no exposure, observation or Keep. No answer says what
 * anyone has watched.
 *
 * Counts and presence follow D-069. The only count or activity fields a room may carry are these, each
 * on a member's own view of the room: `here.faces` (who has the room open, by public profile, never an AI
 * inhabitant), `here.count` (only from three people here), `memberTotal` and `lastMessageAt`. A list, a
 * preview and a station carry none of them, and no field says "online" with a number below three. The room's sky
 * (stars lit, finished constellations) is on a member's view and on a member's station only (D-176).
 *
 * AI inhabitants are labelled authors of their own kind (`kind: 'ai'`), never a person. They answer when a member
 * asks and, under the room's caps, speak on their own (D-068); a message they wrote on their own carries why. Each
 * has a name from a fixed catalogue, shown beside its label. A message the operator hid keeps its place and number.
 */
export * from './rooms-kinds-and-summaries.js';
export * from './rooms-sky.js';
export * from './rooms-list-and-view-parts.js';
export * from './rooms-feed.js';
export * from './rooms-view.js';
export * from './rooms-membership.js';
export * from './rooms-private.js';
export * from './rooms-invite-links.js';
export * from './rooms-messages.js';
export * from './rooms-pins-and-stations.js';
export * from './rooms-asks-and-topics.js';
export * from './rooms-channels-and-people.js';
export * from './rooms-useful-and-reactions.js';
export * from './rooms-routes.js';
export * from './rooms-count-fields.js';
