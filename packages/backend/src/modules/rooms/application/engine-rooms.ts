import type { RoomInhabitant, RoomKit } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { CastMember } from '../domain/residents/cast.js';

/* The types of an engine room's operations, held apart from the adapters that run them so the module's public surface names no adapter. */

/** What the invite card shows of a room before it opens, and an open room later: its own words and look, and who lives there. */
export interface EngineRoomCard {
  readonly roomId: string;
  /** `forming`: invited but not yet opened. `open`: opened and not yet rested. */
  readonly status: 'forming' | 'open';
  readonly name: string;
  readonly description: string;
  readonly topic: { readonly kind: 'planet' | 'system'; readonly id: string };
  readonly kit: RoomKit;
  /** The residents as a room view shows them: name, role, colour, the AI label and a line of what the role does. */
  readonly residents: readonly RoomInhabitant[];
  /** Current members: none while the room is forming. */
  readonly members: number;
  /** The accounts of the current members: server-only, for the matchmaker's block checks; a client is never given them. */
  readonly memberAccountIds: readonly string[];
  /** The room has as many people as an engine room holds (`RULES.engine.maxMembers`): a yes cannot join it now. */
  readonly full: boolean;
}

export type AdmitOutcome =
  /** `joined` are the accounts that became members now; `opened` says this call opened the room. People already in, people who left or were removed and people who do not fit are not in it. */
  | { readonly kind: 'admitted'; readonly opened: boolean; readonly joined: readonly string[] }
  | { readonly kind: 'unavailable' };

/**
 * What the matchmaker may do to an engine room inside a person's own scope: read its card, and let people in. Opening the room is
 * `admit` with `open`, which the matchmaker asks for when two people have said yes.
 */
export interface EngineRooms {
  /** The cards of these rooms that are `forming` or `open` engine rooms; any other room is absent. Writes nothing, takes no lock. */
  cards(scope: PersonalScopeTx, roomIds: readonly string[]): Promise<ReadonlyMap<string, EngineRoomCard>>;
  /**
   * Lets people into an engine room that is `forming` or `open`, under the room's write lock in the caller's own scope. With `open`
   * a forming room becomes `open` (it is stamped with `now`) and its residents' welcome is looked at as soon as someone is here;
   * without it a forming room answers `unavailable`. A person who is a member already, who left or was removed, or who does not fit
   * (the room holds at most `RULES.engine.maxMembers`) is left out. Members who asked to hear of every message are told when someone
   * joins an open room. The room's devices are hinted. Safe to run twice: a second call finds the same people in and does nothing.
   */
  admit(
    scope: PersonalScopeTx,
    input: {
      readonly roomId: string;
      readonly accountIds: readonly string[];
      readonly open: boolean;
      readonly now: Date;
    },
  ): Promise<AdmitOutcome>;
}

/** A room as the room writer left it, ready to be stored: checked words, a kit that reads and a cast with IDs. */
export interface FormingRoom {
  readonly roomId: string;
  readonly topic: { readonly kind: 'planet' | 'system'; readonly id: string };
  readonly name: string;
  readonly description: string;
  readonly kit: RoomKit;
  readonly cast: readonly CastMember[];
  /** How many readers the room is made for: the people asked in. The room keeps it for its first line. */
  readonly madeFor: number;
  readonly now: Date;
}

/** An open engine room with fewer people than it should have, for the matchmaker's top-up. */
export interface OpenEngineRoom {
  readonly roomId: string;
  readonly topic: { readonly kind: 'planet' | 'system'; readonly id: string };
  /** The current members. */
  readonly memberAccountIds: readonly string[];
}

/** An engine room that can still rest, lapse or be deleted, with its current members. */
export interface LivingEngineRoom {
  readonly roomId: string;
  readonly status: 'forming' | 'open' | 'resting';
  /** None while the room is forming. */
  readonly memberAccountIds: readonly string[];
}

/**
 * What the matchmaker and the operator may do to an engine room's life (v6 5.3), with no personal scope: the rows are the room's, and no
 * person's. Every method is safe to run twice and at the same time as itself: each changes a room only from the status it expects, under
 * the room's row lock, and a second run finds nothing to do. A room that is deleted here is hidden at once and its rows are purged by
 * `rooms.purge-room` (queued in the same transaction when the process has pg-boss, else by the sweep of deleted rooms).
 *
 * `hidden` are the rooms whose people are all without Rooms (D-522). A step that rests, deletes or fills up leaves them out by ID and not by their
 * clocks, so nothing of theirs can go because a clock was not started again in time.
 */
export interface EngineLifecycle {
  /** Stores a room that is being formed: invisible to everyone, with its General, look and cast. A room that exists already is left as it is. */
  createForming(room: FormingRoom): Promise<'created' | 'exists'>;
  /**
   * How a room stands, by its ID: `forming`, `open`, `over` (resting, paused, closed or deleted: nobody is asked in) or none for an
   * ID that is no engine room. The matchmaker asks it before it pays for a room that may be stored already.
   */
  find(roomId: string): Promise<'forming' | 'open' | 'over' | undefined>;
  /** Deletes a room only while it is still `forming`: it never opened, so nothing is left of it. */
  deleteForming(roomId: string, now: Date): Promise<'deleted' | 'not_forming'>;
  /** Deletes the rooms still `forming` that were created before `createdBefore` (their invitations are long over, or never went out). Returns their IDs. */
  deleteStaleForming(input: {
    readonly createdBefore: Date;
    readonly now: Date;
    readonly hidden: ReadonlySet<string>;
  }): Promise<readonly string[]>;
  /** Every engine room that is `forming`, `open` or `resting`. */
  living(): Promise<readonly LivingEngineRoom[]>;
  /**
   * Starts at `now` whatever these rooms wait for: how long they are quiet, how long they rest, how long they form. Their status stays.
   * A room that is locked at that moment is passed over, and is one of the rooms of the next settle.
   */
  restartClocks(roomIds: readonly string[], now: Date): Promise<void>;
  /** Rests every open engine room that has been quiet for `RULES.engine.restAfterDays`. Returns their IDs. */
  restQuiet(input: { readonly now: Date; readonly hidden: ReadonlySet<string> }): Promise<readonly string[]>;
  /** Deletes every resting engine room that has rested for `deleteAfterDays`. Returns their IDs. */
  deleteRested(input: {
    readonly now: Date;
    readonly deleteAfterDays: number;
    readonly hidden: ReadonlySet<string>;
  }): Promise<readonly string[]>;
  /** The open engine rooms with fewer than `fewerThan` current members, oldest first, at most `limit`: hidden ones take no place. */
  openRoomsBelow(input: {
    readonly fewerThan: number;
    readonly limit: number;
    readonly hidden: ReadonlySet<string>;
  }): Promise<readonly OpenEngineRoom[]>;
}
