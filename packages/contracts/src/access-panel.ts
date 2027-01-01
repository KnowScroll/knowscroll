import { oc } from '@orpc/contract';
import { z } from 'zod';
import { ADMIN_GROUP_ID, FeatureNameSchema, WithoutFeatureSchema } from './access.js';
import { UuidSchema } from './ids.js';

/**
 * What the admin panel of feature control reads and saves (#1132, D-522). Every change is one thing with one new value, and the
 * same things come back in the history with their value before and after.
 */

const Count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const LowerCaseUuidSchema = UuidSchema.refine((id) => id === id.toLowerCase());

/** The number of the last saved change, from 0. A save names the revision the admin saw; a saved change is named by its revision. */
export const AccessRevisionSchema = z.number().int().min(0).max(2_147_483_647);

/** The panel makes the ID of a new group, so the group can be used in the same save that makes it. */
export const MadeGroupIdSchema = LowerCaseUuidSchema;
export const GroupIdSchema = z.union([z.literal(ADMIN_GROUP_ID), MadeGroupIdSchema]);

export const MAX_GROUP_NAME_LETTERS = 24;
const invisible = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
export const GroupNameSchema = z
  .string()
  .min(1)
  .max(MAX_GROUP_NAME_LETTERS * 2)
  .refine((name) => name.trim() === name && !invisible.test(name) && [...name].length <= MAX_GROUP_NAME_LETTERS);

/** What happens to the switch of a feature that everybody has: not decided, take it out of the code, or keep it. */
export const FeatureMarkSchema = z.enum(['undecided', 'remove', 'keep']);
export type FeatureMark = z.infer<typeof FeatureMarkSchema>;

// ── Changes ─────────────────────────────────────────────────────────────────────────────────

/**
 * One change. `group` makes a group, renames it, or deletes it (`null`) with its members and its features. Turning a feature on
 * brings nothing along by itself: the panel sends what it needs as changes of their own, and a save without them is refused.
 */
export const AccessChangeSchema = z.discriminatedUnion('thing', [
  z.strictObject({
    thing: z.literal('feature_group'),
    feature: FeatureNameSchema,
    groupId: MadeGroupIdSchema,
    to: z.boolean(),
  }),
  z.strictObject({ thing: z.literal('feature_everybody'), feature: FeatureNameSchema, to: z.boolean() }),
  z.strictObject({ thing: z.literal('feature_others'), feature: FeatureNameSchema, to: WithoutFeatureSchema }),
  z.strictObject({ thing: z.literal('feature_mark'), feature: FeatureNameSchema, to: FeatureMarkSchema }),
  z.strictObject({ thing: z.literal('group'), groupId: MadeGroupIdSchema, to: GroupNameSchema.nullable() }),
  z.strictObject({
    thing: z.literal('member'),
    groupId: GroupIdSchema,
    accountId: LowerCaseUuidSchema,
    to: z.boolean(),
  }),
]);
export type AccessChange = z.infer<typeof AccessChangeSchema>;

export const MAX_ACCESS_CHANGES = 500;
/** What to save: changes of the admin's own, or one saved change put back to what was there before it. */
export const AccessEditSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('changes'), changes: z.array(AccessChangeSchema).min(1).max(MAX_ACCESS_CHANGES) }),
  z.strictObject({ kind: z.literal('put_back'), revision: AccessRevisionSchema.min(1) }),
]);
export type AccessEdit = z.infer<typeof AccessEditSchema>;

// ── People, groups and history as the panel shows them ──────────────────────────────────────

/** An account as an admin sees it. Somebody without a claimed profile has only their masked address (`m•••@example.com`). */
export const AccessPersonSchema = z.strictObject({
  accountId: UuidSchema,
  profile: z.strictObject({ name: z.string(), handle: z.string() }).nullable(),
  maskedAddress: z.string().nullable(),
});
export type AccessPerson = z.infer<typeof AccessPersonSchema>;

const Stored = {
  /** A name the code had when this was saved; it may be gone since. */
  feature: z.string(),
  groupId: z.string(),
  /** The group's name at that time. */
  groupName: z.string(),
};
/** One thing of a saved change, with what it was before and after. */
export const AccessHistoryItemSchema = z.discriminatedUnion('thing', [
  z.strictObject({ thing: z.literal('feature_group'), ...Stored, before: z.boolean(), after: z.boolean() }),
  z.strictObject({
    thing: z.literal('feature_everybody'),
    feature: Stored.feature,
    before: z.boolean(),
    after: z.boolean(),
  }),
  z.strictObject({
    thing: z.literal('feature_others'),
    feature: Stored.feature,
    before: WithoutFeatureSchema,
    after: WithoutFeatureSchema,
  }),
  z.strictObject({
    thing: z.literal('feature_mark'),
    feature: Stored.feature,
    before: FeatureMarkSchema,
    after: FeatureMarkSchema,
  }),
  z.strictObject({
    thing: z.literal('group'),
    groupId: Stored.groupId,
    before: z.string().nullable(),
    after: z.string().nullable(),
  }),
  z.strictObject({
    thing: z.literal('member'),
    groupId: Stored.groupId,
    groupName: Stored.groupName,
    /** `null`: the account was deleted. */
    person: AccessPersonSchema.nullable(),
    before: z.boolean(),
    after: z.boolean(),
  }),
]);
export type AccessHistoryItem = z.infer<typeof AccessHistoryItemSchema>;

export const AccessHistoryEntrySchema = z.strictObject({
  revision: AccessRevisionSchema,
  savedAt: z.iso.datetime(),
  by: z.discriminatedUnion('kind', [
    /** `null`: the account was deleted. */
    z.strictObject({ kind: z.literal('admin'), person: AccessPersonSchema.nullable() }),
    /** Somebody with a shell on the server. */
    z.strictObject({ kind: z.literal('server'), name: z.string() }),
  ]),
  /** This save put back that revision. */
  putsBack: AccessRevisionSchema.nullable(),
  items: z.array(AccessHistoryItemSchema),
});
export type AccessHistoryEntry = z.infer<typeof AccessHistoryEntrySchema>;

export const AccessOverviewSchema = z.strictObject({
  revision: AccessRevisionSchema,
  /** Everybody with an active account. */
  people: Count,
  features: z.array(
    z.strictObject({
      feature: FeatureNameSchema,
      everybody: z.boolean(),
      /** The chosen groups; they are kept while everybody has the feature. `admin` is never in the list. */
      groupIds: z.array(MadeGroupIdSchema),
      others: WithoutFeatureSchema,
      mark: FeatureMarkSchema,
      /** Since when it goes to exactly these people; `null`: nobody has changed it since the feature was added. */
      since: z.iso.datetime().nullable(),
      /** How many people have it now, admins included. */
      people: Count,
    }),
  ),
  /** `admin` first, then by name. */
  groups: z.array(z.strictObject({ groupId: GroupIdSchema, name: z.string(), people: Count })),
  /** Stored features whose name the code no longer has: the switch was removed. */
  removed: z.array(z.string()),
});
export type AccessOverview = z.infer<typeof AccessOverviewSchema>;

/** Where the last page of a group's people ended. */
const PeoplePlaceSchema = z.strictObject({ addedAt: z.iso.datetime(), accountId: UuidSchema });
export const ReadGroupPeopleSchema = z.strictObject({
  groupId: GroupIdSchema,
  /** Part of a name or a handle; empty for everybody. */
  words: z.string().max(80),
  after: PeoplePlaceSchema.nullable(),
  limit: z.number().int().min(1).max(50),
});
export type ReadGroupPeople = z.infer<typeof ReadGroupPeopleSchema>;

export const GroupPeopleSchema = z.strictObject({
  revision: AccessRevisionSchema,
  /** How many match the words. */
  total: Count,
  /** Added last comes first. */
  people: z.array(
    z.strictObject({ person: AccessPersonSchema, addedAt: z.iso.datetime(), otherGroupIds: z.array(GroupIdSchema) }),
  ),
  next: PeoplePlaceSchema.nullable(),
});
export type GroupPeople = z.infer<typeof GroupPeopleSchema>;

/** The exact handle (with or without `@`) or the exact e-mail of an account. It is looked up and not stored. */
export const FindAccessPersonSchema = z.strictObject({ who: z.string().trim().min(1).max(254) });
export const FoundAccessPersonSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('found'),
    person: AccessPersonSchema,
    groupIds: z.array(GroupIdSchema),
  }),
  z.strictObject({ status: z.literal('nobody') }),
]);
export type FoundAccessPerson = z.infer<typeof FoundAccessPersonSchema>;

export const ReadAccessHistorySchema = z.strictObject({
  /** Only changes saved before this one; `null` for the newest. */
  before: AccessRevisionSchema.nullable(),
  limit: z.number().int().min(1).max(50),
});
export const AccessHistorySchema = z.strictObject({
  entries: z.array(AccessHistoryEntrySchema),
  /** Pass it as `before` for the next page; `null` at the end. */
  next: AccessRevisionSchema.nullable(),
});
export type AccessHistory = z.infer<typeof AccessHistorySchema>;

// ── Looking at a save before it is made, and making it ──────────────────────────────────────

/** How many people start to see a feature and how many stop seeing it. Features where both are 0 are left out. */
export const AccessImpactSchema = z.array(z.strictObject({ feature: FeatureNameSchema, gain: Count, lose: Count }));
export type AccessImpact = z.infer<typeof AccessImpactSchema>;

/** Why a save is refused. Nothing was changed. */
export const AccessRefusalSchema = z.discriminatedUnion('reason', [
  /** Everything already is as asked. */
  z.strictObject({ reason: z.literal('nothing_to_change') }),
  /** `admin` would have nobody left. */
  z.strictObject({ reason: z.literal('last_admin') }),
  /** Another group has this name. */
  z.strictObject({ reason: z.literal('group_name_taken'), name: z.string() }),
  /** Something is given to a group that does not exist. */
  z.strictObject({ reason: z.literal('group_missing') }),
  /** Somebody is added who has no active account. */
  z.strictObject({ reason: z.literal('person_missing') }),
  /** The feature would go to this group (`null`: to everybody) without something it needs. */
  z.strictObject({
    reason: z.literal('needs_missing'),
    feature: FeatureNameSchema,
    needs: FeatureNameSchema,
    groupId: MadeGroupIdSchema.nullable(),
  }),
  /** Only the switch of a feature that everybody has can be marked. */
  z.strictObject({ reason: z.literal('mark_needs_everybody'), feature: FeatureNameSchema }),
  /** There is no saved change with this revision. */
  z.strictObject({ reason: z.literal('change_missing') }),
]);
export type AccessRefusal = z.infer<typeof AccessRefusalSchema>;

export const SaveAccessSchema = z.strictObject({
  /** The revision of the overview the admin was looking at. */
  seenRevision: AccessRevisionSchema,
  edit: AccessEditSchema,
});
export type SaveAccess = z.infer<typeof SaveAccessSchema>;

/** Somebody saved in between: what they changed, newest first (the last 20). Nothing of this save was changed. */
const StaleSchema = z.strictObject({
  status: z.literal('stale'),
  revision: AccessRevisionSchema,
  changes: z.array(AccessHistoryEntrySchema),
});
const RefusedSchema = z.strictObject({ status: z.literal('refused'), refusal: AccessRefusalSchema });
const Outcome = {
  impact: AccessImpactSchema,
  /** For a put back: the later saves that also changed one of these things, newest first. Their value is replaced. */
  laterChanges: z.array(AccessRevisionSchema),
};
export const AccessPreviewSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('ready'), ...Outcome }),
  StaleSchema,
  RefusedSchema,
]);
export type AccessPreview = z.infer<typeof AccessPreviewSchema>;
export const AccessSaveResultSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('saved'), revision: AccessRevisionSchema, ...Outcome }),
  StaleSchema,
  RefusedSchema,
]);
export type AccessSaveResult = z.infer<typeof AccessSaveResultSchema>;

// ── Routes ──────────────────────────────────────────────────────────────────────────────────

const panelRoute = (path: `/v1/operator/access/${string}`) =>
  oc.route({ method: 'POST', path, successStatus: 200, tags: ['operator'] });

/**
 * The routes of the panel. Only members of `admin` may ask; anybody else gets the same 404 as for a route that does not exist,
 * whatever they send. A read is a POST where it names somebody, so that no address or handle is ever in a URL.
 */
export const accessPanelContract = {
  overview: oc
    .route({ method: 'GET', path: '/v1/operator/access', successStatus: 200, tags: ['operator'] })
    .output(AccessOverviewSchema),
  /** `NOT_FOUND` (404) for a group that does not exist. */
  people: panelRoute('/v1/operator/access/people').input(ReadGroupPeopleSchema).output(GroupPeopleSchema),
  find: panelRoute('/v1/operator/access/people/find').input(FindAccessPersonSchema).output(FoundAccessPersonSchema),
  history: panelRoute('/v1/operator/access/history').input(ReadAccessHistorySchema).output(AccessHistorySchema),
  /** What a save would do now. It changes nothing. */
  preview: panelRoute('/v1/operator/access/preview').input(SaveAccessSchema).output(AccessPreviewSchema),
  /**
   * Saves everything or nothing. Sending the same save again after a lost answer is safe: it answers `stale`, and the first of
   * `changes` is the save that went through.
   */
  save: panelRoute('/v1/operator/access/save').input(SaveAccessSchema).output(AccessSaveResultSchema),
};
