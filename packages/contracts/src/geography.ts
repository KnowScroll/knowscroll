import { oc } from '@orpc/contract';
import { z } from 'zod';
import { AssetIdSchema, UniverseIdSchema, UuidSchema } from './ids.js';

const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const Revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const Label = z
  .string()
  .min(1)
  .max(160)
  .refine((label) => label.trim().length > 0, 'A label cannot be blank.');
const TruthStatus = z.enum(['factual', 'hypothetical']);
const Activity = z.discriminatedUnion('availability', [
  z.strictObject({ availability: z.literal('available'), state: z.enum(['active', 'quiet']) }),
  z.strictObject({ availability: z.literal('unavailable') }),
]);

/** Transport bounds, not formation thresholds, quotas or claims about the person's exploration. */
export const GEOGRAPHY_LIMITS = {
  objects: 100,
  routes: 100,
  aliases: 100,
  operations: 32,
  deltas: 10,
} as const;

/** Geography identity is independent of any scene, generator, layout, seed or detail level. */
export const GeographyRevisionsSchema = z
  .strictObject({ revision: Counter, structureRevision: Counter, activityRevision: Counter })
  .refine((r) => r.structureRevision <= r.revision && r.activityRevision <= r.revision, 'Invalid geography revisions.');

const ObjectFields = {
  id: UuidSchema,
  objectRevision: Revision,
  label: Label,
  truthStatus: TruthStatus,
  activity: Activity,
  /** Immutable server transition that first established this object, preserved on every later read. */
  originTransitionId: UuidSchema,
};
const System = z.strictObject({
  ...ObjectFields,
  kind: z.literal('system'),
  parent: z.strictObject({ kind: z.literal('universe'), id: UniverseIdSchema }),
});
const Star = z.strictObject({
  ...ObjectFields,
  kind: z.literal('star'),
  parent: z.strictObject({ kind: z.literal('system'), id: UuidSchema }),
});
const Planet = z.strictObject({
  ...ObjectFields,
  kind: z.literal('planet'),
  parent: z.strictObject({ kind: z.literal('system'), id: UuidSchema }),
});
const Region = z.strictObject({
  ...ObjectFields,
  kind: z.literal('region'),
  parent: z.strictObject({ kind: z.literal('planet'), id: UuidSchema }),
});

/** Established places only. Dust/decoration, eligibility and promised future planets are not objects. */
export const GeographyObjectSchema = z
  .discriminatedUnion('kind', [System, Star, Planet, Region])
  .refine((o) => o.id !== o.parent.id, 'An object cannot parent itself.');

const RelationFields = {
  id: UuidSchema,
  relationRevision: Revision,
  originTransitionId: UuidSchema,
  status: z.enum(['current', 'withdrawn']),
};
/** Withdrawal retains identity/endpoints; inactivity never withdraws a relationship. */
export const GeographyRouteSchema = z
  .strictObject({
    ...RelationFields,
    kind: z.literal('route'),
    fromObjectId: UuidSchema,
    toObjectId: UuidSchema,
    truthStatus: TruthStatus,
  })
  .refine((r) => r.fromObjectId !== r.toObjectId, 'A route must connect different objects.');

/** Retained old identity after an authorised semantic correction; never a renderer's guessed merge. */
export const GeographyAliasSchema = z
  .strictObject({
    ...RelationFields,
    kind: z.literal('alias'),
    fromObjectId: UuidSchema,
    toObjectId: UuidSchema,
  })
  .refine((r) => r.fromObjectId !== r.toObjectId, 'An alias must resolve to a different identity.');

const Selection = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('universe') }),
  z.strictObject({ kind: z.literal('system'), systemId: UuidSchema }),
]);
const Cursor = z.strictObject({
  universeId: UniverseIdSchema,
  privacyEpoch: Revision,
  geographyRevision: Counter,
  selection: Selection,
  afterObjectId: UuidSchema,
});

/**
 * Read only. The adapter derives the account, rechecks current authority and epoch, and validates
 * every cursor against that scope and immutable geography revision. A cursor grants no access.
 * Page in stable object-ID order; a changed revision requires a fresh read, never mixed pages.
 */
export const ReadGeographySchema = z
  .strictObject({
    selection: Selection,
    limit: z.number().int().min(1).max(GEOGRAPHY_LIMITS.objects),
    cursor: Cursor.optional(),
    /**
     * `geography-read.v2` (D-417) reads a map at scale: the universe selection pages the places only, with no
     * routes, and a system's routes come with that system, each on the page that holds its `fromObjectId`; no read
     * fails past 100 routes. Absent, the read is the whole-map read it was, which a client that predates the sky
     * expects, and which refuses with `limit` past what that client can hold.
     */
    version: z.literal('geography-read.v2').optional(),
  })
  .refine(
    (q) => !q.cursor || sameSelection(q.selection, q.cursor.selection),
    'A cursor must retain its original selection.',
  );

const Page = z.strictObject({
  objects: z.array(GeographyObjectSchema).min(1).max(GEOGRAPHY_LIMITS.objects),
  routes: z.array(GeographyRouteSchema).max(GEOGRAPHY_LIMITS.routes),
  aliases: z.array(GeographyAliasSchema).max(GEOGRAPHY_LIMITS.aliases),
  continuation: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('complete') }),
    z.strictObject({ status: z.literal('more'), cursor: Cursor }),
  ]),
});

const ScopeFields = {
  universeId: UniverseIdSchema,
  privacyEpoch: Revision,
  /** Current locked personal-root watermark; neither a geography nor a Personal Context revision. */
  personalWatermark: Counter,
};
const SnapshotFields = {
  version: z.literal('geography-snapshot.v1'),
  ...ScopeFields,
  recordedAt: z.iso.datetime(),
  geography: GeographyRevisionsSchema,
  selection: Selection,
};

/**
 * Current authorised own-universe read, never a model proposal or permission to form anything.
 * Fence all responses by AccountScope/universe/epoch, then personalWatermark and geography.revision.
 * Preserve the last valid scene during lag; a newer personal watermark cannot excuse older geography.
 * Empty means no established places in this selection, not no encounters or no personal meaning.
 * Loading requires real initial projection work; unavailable/limit cannot masquerade as empty.
 * Routes/aliases can reference IDs on other pages. The backend validates hierarchy, scope, current
 * validity, alias resolution and factual/hypothetical separation; syntax never proves those facts.
 */
export const GeographySnapshotSchema = z
  .discriminatedUnion('status', [
    z.strictObject({ ...SnapshotFields, status: z.literal('empty') }),
    z.strictObject({ ...SnapshotFields, status: z.literal('loading') }),
    z.strictObject({ ...SnapshotFields, status: z.literal('ready'), page: Page }),
    z.strictObject({ ...SnapshotFields, status: z.literal('lagging'), page: Page, pendingPersonalWatermark: Counter }),
    z.strictObject({
      ...SnapshotFields,
      status: z.literal('unavailable'),
      reason: z.enum(['temporarily_unavailable', 'snapshot_expired', 'limit']),
    }),
  ])
  .superRefine((s, ctx) => {
    if (s.status === 'lagging' && s.pendingPersonalWatermark > s.personalWatermark)
      ctx.addIssue({ code: 'custom', message: 'Pending watermark exceeds current personal scope.' });
    if (!('page' in s)) return;
    const { objects, routes, aliases, continuation } = s.page;
    const entries = [...objects, ...routes, ...aliases];
    if (new Set(entries.map((e) => e.id)).size !== entries.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate geography identity in page.' });
    for (const o of objects) {
      if (o.objectRevision > s.geography.revision || (o.kind === 'system' && o.parent.id !== s.universeId))
        ctx.addIssue({ code: 'custom', message: 'Object revision or universe is inconsistent.' });
    }
    for (const r of [...routes, ...aliases])
      if (r.relationRevision > s.geography.revision)
        ctx.addIssue({ code: 'custom', message: 'Relation revision exceeds geography revision.' });
    if (continuation.status === 'more') {
      const c = continuation.cursor;
      if (
        c.universeId !== s.universeId ||
        c.privacyEpoch !== s.privacyEpoch ||
        c.geographyRevision !== s.geography.revision ||
        !sameSelection(c.selection, s.selection) ||
        c.afterObjectId !== objects.at(-1)?.id
      )
        ctx.addIssue({ code: 'custom', message: 'Continuation does not belong to this snapshot page.' });
    }
  });

/** Applied public effects, not model output. Proposals, support/evidence refs and validation receipts stay backend-only. */
const Operation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('create_system'), object: System }),
  z.strictObject({ kind: z.literal('establish_star'), object: Star }),
  z.strictObject({ kind: z.literal('form_planet'), object: Planet }),
  z.strictObject({ kind: z.literal('add_region'), object: Region }),
  z.strictObject({
    kind: z.literal('connect_route'),
    route: GeographyRouteSchema.refine((r) => r.status === 'current'),
  }),
  z.strictObject({ kind: z.literal('revise_label'), objectId: UuidSchema, objectRevision: Revision, label: Label }),
  z.strictObject({
    kind: z.literal('set_activity'),
    objectId: UuidSchema,
    objectRevision: Revision,
    activity: Activity,
  }),
  z.strictObject({ kind: z.literal('withdraw_relation'), relationId: UuidSchema, relationRevision: Revision }),
]);

/**
 * One atomic, already-validated commit. All operations apply together against exactly `base` or
 * require a fresh snapshot; a client never applies a convenient subset. Transition identity is
 * immutable across retries, catch-up and scene rebuilds. Remember it per account/epoch to support
 * once-per-transition presentation; changing a label/activity or re-rendering never forms a place.
 * This declaration does not implement cross-device shown/skipped acknowledgement.
 */
export const UniverseDeltaSchema = z
  .strictObject({
    version: z.literal('universe-delta.v1'),
    ...ScopeFields,
    transitionId: UuidSchema,
    recordedAt: z.iso.datetime(),
    base: GeographyRevisionsSchema,
    geography: GeographyRevisionsSchema,
    operations: z.array(Operation).min(1).max(GEOGRAPHY_LIMITS.operations),
  })
  .superRefine((d, ctx) => {
    const changesStructure = d.operations.some((op) => op.kind !== 'set_activity');
    const changesActivity = d.operations.some((op) => op.kind === 'set_activity');
    if (
      d.geography.revision !== d.base.revision + 1 ||
      d.geography.structureRevision !== (changesStructure ? d.geography.revision : d.base.structureRevision) ||
      d.geography.activityRevision !== (changesActivity ? d.geography.revision : d.base.activityRevision)
    )
      ctx.addIssue({ code: 'custom', message: 'Delta must advance geography and only changed component stamps.' });
    for (const op of d.operations) {
      const revision =
        'object' in op
          ? op.object.objectRevision
          : 'route' in op
            ? op.route.relationRevision
            : 'objectRevision' in op
              ? op.objectRevision
              : op.relationRevision;
      if (revision !== d.geography.revision)
        ctx.addIssue({ code: 'custom', message: 'Applied effect must carry its committed geography revision.' });
      if (
        'object' in op &&
        (op.object.originTransitionId !== d.transitionId ||
          op.object.id === op.object.parent.id ||
          (op.object.kind === 'system' && op.object.parent.id !== d.universeId))
      )
        ctx.addIssue({ code: 'custom', message: 'Creation must retain its real origin transition and parent.' });
      if ('route' in op && op.route.originTransitionId !== d.transitionId)
        ctx.addIssue({ code: 'custom', message: 'Route must retain its real origin transition.' });
    }
  });

/** A scoped revision cursor, not a command or a subscription; reads never enqueue formation. */
export const ReadUniverseDeltasSchema = z.strictObject({
  afterGeographyRevision: Counter,
  limit: z.number().int().min(1).max(GEOGRAPHY_LIMITS.deltas),
});

export const UniverseDeltasSchema = z
  .discriminatedUnion('status', [
    z.strictObject({
      version: z.literal('universe-deltas.v1'),
      ...ScopeFields,
      status: z.literal('available'),
      afterGeographyRevision: Counter,
      geography: GeographyRevisionsSchema,
      deltas: z.array(UniverseDeltaSchema).max(GEOGRAPHY_LIMITS.deltas),
      hasMore: z.boolean(),
    }),
    z.strictObject({
      version: z.literal('universe-deltas.v1'),
      ...ScopeFields,
      status: z.literal('snapshot_required'),
      geography: GeographyRevisionsSchema,
    }),
  ])
  .superRefine((s, ctx) => {
    if (s.status !== 'available') return;
    let previous = s.afterGeographyRevision;
    let previousComponents: z.infer<typeof GeographyRevisionsSchema> | undefined;
    let previousWatermark = 0;
    const ids = new Set<string>();
    for (const d of s.deltas) {
      if (
        d.universeId !== s.universeId ||
        d.privacyEpoch !== s.privacyEpoch ||
        d.personalWatermark > s.personalWatermark ||
        d.personalWatermark < previousWatermark ||
        d.base.revision !== previous ||
        ids.has(d.transitionId) ||
        (previousComponents &&
          (d.base.structureRevision !== previousComponents.structureRevision ||
            d.base.activityRevision !== previousComponents.activityRevision))
      )
        ctx.addIssue({ code: 'custom', message: 'Delta catch-up must be contiguous, unique and scope-fenced.' });
      ids.add(d.transitionId);
      previous = d.geography.revision;
      previousComponents = d.geography;
      previousWatermark = d.personalWatermark;
    }
    if (
      previous > s.geography.revision ||
      s.hasMore !== previous < s.geography.revision ||
      (s.hasMore && s.deltas.length === 0) ||
      (previousComponents &&
        (previousComponents.structureRevision > s.geography.structureRevision ||
          previousComponents.activityRevision > s.geography.activityRevision ||
          (!s.hasMore &&
            (previousComponents.structureRevision !== s.geography.structureRevision ||
              previousComponents.activityRevision !== s.geography.activityRevision))))
    )
      ctx.addIssue({ code: 'custom', message: 'Catch-up progress is inconsistent with current geography.' });
  });

/** Transport bound: at most one cue per catalogue system. */
export const EMERGING_LIMITS = { dust: 16 } as const;

/** No input: everything is derived from the authenticated own scope. */
export const ReadEmergingUniverseSchema = z.strictObject({});

/**
 * Unlabelled cues that recent qualified reading or watching is gathering toward a system that is
 * not established yet. A cue is not a place: it has no label, topic, count or promise that a system
 * or planet will form, and it disappears once the system is established or the evidence is cleared.
 * Its ID is opaque and stable for this universe and epoch, so a client keeps its drawing in place
 * between reads; it never becomes an object ID. Reads never enqueue formation.
 */
export const EmergingUniverseSchema = z.strictObject({
  version: z.literal('universe-emerging.v1'),
  ...ScopeFields,
  recordedAt: z.iso.datetime(),
  /** The geography this was read against; established places are in the geography snapshot. */
  geography: GeographyRevisionsSchema,
  dust: z
    .array(z.strictObject({ id: UuidSchema }))
    .max(EMERGING_LIMITS.dust)
    .refine((cues) => new Set(cues.map((cue) => cue.id)).size === cues.length, 'Duplicate dust cue.'),
});

function sameSelection(a: z.infer<typeof Selection>, b: z.infer<typeof Selection>): boolean {
  return a.kind === b.kind && (a.kind === 'universe' || (b.kind === 'system' && a.systemId === b.systemId));
}

export type GeographyRevisions = z.infer<typeof GeographyRevisionsSchema>;
export type GeographyObject = z.infer<typeof GeographyObjectSchema>;
export type GeographyRoute = z.infer<typeof GeographyRouteSchema>;
export type GeographyAlias = z.infer<typeof GeographyAliasSchema>;
export type ReadGeography = z.infer<typeof ReadGeographySchema>;
export type GeographySnapshot = z.infer<typeof GeographySnapshotSchema>;
export type UniverseDelta = z.infer<typeof UniverseDeltaSchema>;
export type ReadUniverseDeltas = z.infer<typeof ReadUniverseDeltasSchema>;
export type UniverseDeltas = z.infer<typeof UniverseDeltasSchema>;
export type ReadEmergingUniverse = z.infer<typeof ReadEmergingUniverseSchema>;
export type EmergingUniverse = z.infer<typeof EmergingUniverseSchema>;

/** Read-only POST preserves the existing bounded nested selection/cursor as one JSON body.
 * The future adapter authenticates current personal scope; it never schedules cartography. */
export const readGeographyContract = oc
  .route({ method: 'POST', path: '/v1/universe/geography/read', successStatus: 200 })
  .input(ReadGeographySchema)
  .output(GeographySnapshotSchema);

/** Read-only catch-up; a delta or cursor is never formation or presentation acknowledgement authority. */
export const readUniverseDeltasContract = oc
  .route({ method: 'POST', path: '/v1/universe/geography/deltas/read', successStatus: 200 })
  .input(ReadUniverseDeltasSchema)
  .output(UniverseDeltasSchema);

/** Read-only: which unestablished systems recent reading is gathering toward. Never a command. */
export const readEmergingUniverseContract = oc
  .route({ method: 'POST', path: '/v1/universe/emerging/read', successStatus: 200 })
  .input(ReadEmergingUniverseSchema)
  .output(EmergingUniverseSchema);

/** No input: everything is derived from the authenticated own scope. */
export const ReadPlaceConceptsSchema = z.strictObject({});

/**
 * Which catalogue topic each established factual planet of this universe is. A topic is a public
 * catalogue id, so the answer holds nothing personal beyond which planets exist, which the geography
 * snapshot already says. It is read to set a play landmark on the planet of its Scroll's topic (D-214);
 * the read never forms, moves or changes a place, and play never reaches this module.
 */
export const PlaceConceptsSchema = z.strictObject({
  version: z.literal('universe-place-concepts.v1'),
  ...ScopeFields,
  /** The geography this was read against, so a client can tell it from the map's own revision. */
  geography: GeographyRevisionsSchema,
  planets: z
    .array(
      z.strictObject({
        id: UuidSchema,
        topicId: z
          .string()
          .min(1)
          .max(160)
          .regex(/^[a-z0-9][a-z0-9._-]{0,159}$/),
      }),
    )
    .max(GEOGRAPHY_LIMITS.objects),
});
export type ReadPlaceConcepts = z.infer<typeof ReadPlaceConceptsSchema>;
export type PlaceConcepts = z.infer<typeof PlaceConceptsSchema>;

/** Read-only: the topic of each established planet. Never a command. */
export const readPlaceConceptsContract = oc
  .route({ method: 'POST', path: '/v1/universe/places/concepts/read', successStatus: 200 })
  .input(ReadPlaceConceptsSchema)
  .output(PlaceConceptsSchema);

/**
 * No account or scope in the input: everything is derived from the authenticated own scope. `version: 'universe-place-groups.v2'`
 * (#975, D-492) also asks for the person's galaxies. Absent, the read answers `universe-place-groups.v1` exactly as it did, because a
 * client built before galaxies parses the answer strictly and would refuse one with a field it does not know.
 */
export const ReadPlaceGroupsSchema = z.strictObject({ version: z.literal('universe-place-groups.v2').optional() });

/** A universe holds at most 1000 places (the Cartographer's structure bound), so no list of groups is longer. */
export const PLACE_GROUPS_LIMIT = 1000;
const GroupName = z.string().min(1).max(160);

const PlaceGroupsLists = {
  ...ScopeFields,
  /** The geography this was read against. */
  geography: GeographyRevisionsSchema,
  superclusters: z.array(z.strictObject({ id: UuidSchema, name: GroupName })).max(PLACE_GROUPS_LIMIT),
  clusters: z
    .array(z.strictObject({ id: UuidSchema, name: GroupName, superclusterId: UuidSchema }))
    .max(PLACE_GROUPS_LIMIT),
  /** `systemId` is the star's system on the map (the geography object id the map and the sky name it by). */
  stars: z.array(z.strictObject({ systemId: UuidSchema, clusterId: UuidSchema })).max(PLACE_GROUPS_LIMIT),
};

type PlaceGroupsShape = {
  readonly superclusters: readonly { readonly id: string }[];
  readonly clusters: readonly { readonly id: string; readonly superclusterId: string }[];
  readonly stars: readonly { readonly systemId: string; readonly clusterId: string }[];
};
function checkPlaceGroups(groups: PlaceGroupsShape, ctx: z.RefinementCtx): void {
  const superclusters = new Set(groups.superclusters.map((group) => group.id));
  const clusters = new Set(groups.clusters.map((group) => group.id));
  const stars = new Set(groups.stars.map((star) => star.systemId));
  if (
    superclusters.size !== groups.superclusters.length ||
    clusters.size !== groups.clusters.length ||
    stars.size !== groups.stars.length ||
    groups.clusters.some((cluster) => !superclusters.has(cluster.superclusterId)) ||
    groups.stars.some((star) => !clusters.has(star.clusterId))
  )
    ctx.addIssue({ code: 'custom', message: 'Invalid place groups.' });
}

/**
 * The person's own superclusters and clusters (#871, D-446): which cluster each of their stars is in, and the groups' names.
 * Grouping is set once: a star never changes cluster and a cluster never changes supercluster, so a client may lay them out
 * from this read and keep them where they are. Every list is in the order its items formed (a star in the order it joined),
 * which is the order to place them in. A name is the Cartographer's, written from the names of the group's stars and planets,
 * or the group's first star's label when there was none; it changes only when its group gains a star. A star that formed
 * before grouping existed is absent until the person's next Cartographer run, or the operator's backfill, groups it, so an
 * empty answer means "no groups yet", never an error. A friend's universe has no such read (the visit carries none). The read
 * never forms, moves or changes a place.
 */
export const PlaceGroupsSchema = z
  .strictObject({ version: z.literal('universe-place-groups.v1'), ...PlaceGroupsLists })
  .superRefine(checkPlaceGroups);

/**
 * The same, with the subjects that became the person's galaxies (#975, D-492), answered to a read that asked for
 * `universe-place-groups.v2`. `systemId` is the subject's system on the map (the id a star in `stars` has); `formedAt` is when the
 * galaxy was written. The list is in the order they formed. A galaxy is written once and never undone, so a client may keep one it
 * has read; a subject that is not yet a galaxy is simply absent. A friend's visit never carries one.
 */
export const PlaceGroupsV2Schema = z
  .strictObject({
    version: z.literal('universe-place-groups.v2'),
    ...PlaceGroupsLists,
    galaxies: z
      .array(z.strictObject({ systemId: UuidSchema, formedAt: z.iso.datetime() }))
      .max(PLACE_GROUPS_LIMIT)
      .refine((galaxies) => new Set(galaxies.map((galaxy) => galaxy.systemId)).size === galaxies.length, {
        message: 'A subject becomes a galaxy once.',
      }),
  })
  .superRefine(checkPlaceGroups);
export type ReadPlaceGroups = z.infer<typeof ReadPlaceGroupsSchema>;
export type PlaceGroups = z.infer<typeof PlaceGroupsSchema>;
export type PlaceGroupsV2 = z.infer<typeof PlaceGroupsV2Schema>;

/** Read-only: the person's superclusters and clusters, and with `version: 'universe-place-groups.v2'` their galaxies. Never a command. */
export const readPlaceGroupsContract = oc
  .route({ method: 'POST', path: '/v1/universe/places/groups/read', successStatus: 200 })
  .input(ReadPlaceGroupsSchema)
  .output(z.union([PlaceGroupsSchema, PlaceGroupsV2Schema]));

/** The most Reels and Scrolls one system finds read returns (#697). */
export const SYSTEM_FINDS_LIMIT = 12;

/** One of the person's own established systems, named by its map id. Never a command. */
export const ReadSystemFindsSchema = z.strictObject({
  version: z.literal('universe-system-finds.v1'),
  readId: UuidSchema,
  systemId: UuidSchema,
});

/** A Reel or a Scroll under a system's topic, as a row that opens it by its address. */
export const SystemFindSchema = z.strictObject({
  assetId: AssetIdSchema,
  assetRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  kind: z.enum(['reel', 'scroll']),
  title: z.string().min(1).max(240),
});

const SystemFindsFields = {
  version: z.literal('universe-system-finds.v1'),
  readId: UuidSchema,
  ...ScopeFields,
  systemId: UuidSchema,
};

/**
 * What a system holds to watch or read (#697): the admitted Reels and Scrolls whose primary topic is one of the
 * system's planets-to-be, newest first, with what the person hid or set aside left out. It answers for a system with
 * no planet yet as well, since a system forms before its first planet (blueprint §12). `ready` with no finds means
 * the library holds nothing for the system yet, said plainly; `not_on_map` means the system is not one of the
 * person's own factual systems, which a foreign and an unknown system answer alike.
 *
 * A read only: it records no exposure, evidence or demand, and opening a find goes through its own address.
 */
export const SystemFindsSchema = z.discriminatedUnion('status', [
  z.strictObject({
    ...SystemFindsFields,
    status: z.literal('ready'),
    finds: z.array(SystemFindSchema).max(SYSTEM_FINDS_LIMIT),
  }),
  z.strictObject({
    ...SystemFindsFields,
    status: z.literal('unavailable'),
    reason: z.enum(['not_on_map', 'temporarily_unavailable']),
  }),
]);
export type ReadSystemFinds = z.infer<typeof ReadSystemFindsSchema>;
export type SystemFind = z.infer<typeof SystemFindSchema>;
export type SystemFinds = z.infer<typeof SystemFindsSchema>;

/** Read-only: a system's Reels and Scrolls (#697). Never a command. */
export const readSystemFindsContract = oc
  .route({ method: 'POST', path: '/v1/universe/system/finds/read', successStatus: 200 })
  .input(ReadSystemFindsSchema)
  .output(SystemFindsSchema);

/** The most Scrolls one facet read returns (#977): the earliest the person read, in the order they first read them. */
export const FACET_SCROLLS_LIMIT = 24;

/** One of the person's own region places, named by its map id. Never a command. */
export const ReadFacetScrollsSchema = z.strictObject({
  version: z.literal('universe-facet-scrolls.v1'),
  regionId: UuidSchema,
});

/** A Scroll the person read, as a row that opens it: `assetId` is the address of the app's Scroll route. */
export const FacetScrollSchema = z.strictObject({
  assetId: AssetIdSchema,
  title: z.string().min(1).max(240),
});

const FacetScrollsFields = {
  version: z.literal('universe-facet-scrolls.v1'),
  ...ScopeFields,
  /** The geography this was read against. */
  geography: GeographyRevisionsSchema,
  regionId: UuidSchema,
};

/**
 * The Scrolls the person read under one region's facet (#977), for the galaxy view where a facet is a planet and a Scroll read
 * under it is a region. `scrolls` holds only Scrolls the person read and that can still be opened (released, not withdrawn or
 * held), in the order they first read them, at most {@link FACET_SCROLLS_LIMIT}: when they read more, the earliest are listed.
 * `more` is true when the library has at least one released Scroll mapped to that facet that the person has not read.
 *
 * Unread land is never named and its exact count stays hidden (D-078, the owner's Q10, D-491): `more` is the only hint, so
 * nothing here says how many Scrolls are unread, what they are called, or how many the facet holds. A region id that is not the
 * caller's own region place answers `NOT_FOUND`, the same whether it is another person's, not a region, or unknown. `unavailable`
 * is a gap a later read closes (the person's reading could not be checked just now), never an empty facet.
 *
 * Own Universe only: a friend's visit has no such read (`sharing.ts` carries none). A read only: it records no exposure, evidence
 * or demand, and opening a Scroll goes through its own address, where the real encounter starts.
 */
export const FacetScrollsSchema = z.discriminatedUnion('status', [
  z.strictObject({
    ...FacetScrollsFields,
    status: z.literal('ready'),
    scrolls: z.array(FacetScrollSchema).max(FACET_SCROLLS_LIMIT),
    more: z.boolean(),
  }),
  z.strictObject({
    ...FacetScrollsFields,
    status: z.literal('unavailable'),
    reason: z.literal('temporarily_unavailable'),
  }),
]);
export type ReadFacetScrolls = z.infer<typeof ReadFacetScrollsSchema>;
export type FacetScroll = z.infer<typeof FacetScrollSchema>;
export type FacetScrolls = z.infer<typeof FacetScrollsSchema>;

/** Read-only: the Scrolls the person read under a region's facet (#977). Never a command. */
export const readFacetScrollsContract = oc
  .route({ method: 'POST', path: '/v1/universe/region/scrolls/read', successStatus: 200 })
  .input(ReadFacetScrollsSchema)
  .output(FacetScrollsSchema);
