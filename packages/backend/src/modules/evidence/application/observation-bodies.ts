import { ReelPlaybackPayloadSchema, ActiveDwellPayloadSchema, BlockCoveragePayloadSchema } from '@knowscroll/contracts';
import type { ObservationBody } from '../domain/reading-summary.js';

/**
 * Reads a stored observation's bounded payload back into the domain's body, validated on read (the
 * stored JSON is parsed by the same schemas the wire used, never cast). `undefined` for an unknown
 * kind (a use of a block, which no Scroll has any more, D-536) or a payload that no longer parses: such an observation contributes nothing and is counted
 * by the caller.
 */
export function observationBody(kind: string, payload: unknown): ObservationBody | undefined {
  switch (kind) {
    case 'reel.playback': {
      const parsed = ReelPlaybackPayloadSchema.safeParse(payload);
      return parsed.success ? { kind, samples: parsed.data.samples } : undefined;
    }
    case 'scroll.block_coverage': {
      const parsed = BlockCoveragePayloadSchema.safeParse(payload);
      return parsed.success ? { kind, blocks: parsed.data.blocks } : undefined;
    }
    case 'scroll.active_dwell': {
      const parsed = ActiveDwellPayloadSchema.safeParse(payload);
      return parsed.success ? { kind, activeIntervalsMs: parsed.data.activeIntervalsMs } : undefined;
    }
    default:
      return undefined;
  }
}
