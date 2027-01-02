import type { AccountScope, AvailableRegionPreview } from '@knowscroll/client-core';
import {
  RegionEncounterOpenRequestSchema,
  RegionEncounterOpenResponseSchema,
  RegionEncounterPreviewResponseSchema,
  type ClientCapabilities,
  type NavigationOutcome,
} from '@knowscroll/contracts';
import { ENCOUNTER_CAPABILITIES } from './capabilities';

const capabilityKey = (value: ClientCapabilities | undefined) =>
  value &&
  JSON.stringify([
    value.documentSchemas,
    value.catalogue ?? null,
    value.pictureKinds ?? null,
    Object.keys(value.blocks)
      .sort()
      .map((key) => [key, value.blocks[key]]),
  ]);

/**
 * The command that opens what a region card shows, or nothing when the card is not for this account, this app or this
 * choice. Each send repeats the same command, and the answer must be about exactly what was asked.
 */
export function regionOpening(
  scope: AccountScope,
  newId: () => string,
  displayed: AvailableRegionPreview,
  choice: 'encounter' | 'alternate',
  latestSession: { sessionId: string; intentRevision: number } | undefined,
): ((fields: { recordingGeneration?: number }) => Promise<NavigationOutcome>) | undefined {
  const preview = RegionEncounterPreviewResponseSchema.safeParse(displayed);
  if (
    !preview.success ||
    preview.data.status !== 'available' ||
    preview.data.scope.universeId !== scope.account.universeId ||
    preview.data.scope.privacyEpoch !== scope.account.privacyEpoch ||
    capabilityKey(preview.data.capabilities) !== capabilityKey(ENCOUNTER_CAPABILITIES)
  )
    return undefined;
  const card = preview.data;
  const chosen = choice === 'alternate' ? card.alternate : card.encounter;
  if (!chosen) return undefined;
  const expectedEncounter = { assetId: chosen.assetId, assetRevision: chosen.assetRevision };
  const input = RegionEncounterOpenRequestSchema.parse({
    version: 'region-encounter-open.v1',
    commandId: newId(),
    target: card.target,
    capabilities: ENCOUNTER_CAPABILITIES,
    expectedEncounter,
    ...(latestSession
      ? { session: { sessionId: latestSession.sessionId, expectedIntentRevision: latestSession.intentRevision } }
      : {}),
  });
  return async (fields) => {
    const raw = await scope.api.experience.openRegionEncounter({ ...input, ...fields });
    const reply = RegionEncounterOpenResponseSchema.parse(raw);
    if (
      reply.universeId !== scope.account.universeId ||
      reply.privacyEpoch !== scope.account.privacyEpoch ||
      JSON.stringify(reply.target) !== JSON.stringify(input.target) ||
      JSON.stringify(reply.expectedEncounter) !== JSON.stringify(input.expectedEncounter) ||
      capabilityKey(reply.capabilities) !== capabilityKey(input.capabilities) ||
      reply.outcome.commandId !== input.commandId ||
      reply.outcome.revision < card.scope.personalWatermark ||
      (input.session &&
        (reply.outcome.sessionId !== input.session.sessionId ||
          reply.outcome.intentRevision < input.session.expectedIntentRevision)) ||
      (reply.outcome.status === 'ready' && reply.outcome.offer.metadata.kind !== card.encounter.metadata.kind)
    )
      throw new Error('region_lineage');
    return reply.outcome;
  };
}
