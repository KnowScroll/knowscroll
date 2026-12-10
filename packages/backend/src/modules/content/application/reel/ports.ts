import type { ReelScript } from '../../domain/reel/script.js';

/**
 * What the Reel publisher takes (`postgresReelPublisher`). It publishes a Reel made from an approved script, as the
 * three Reels of the first Cutroom were; the rest of the old order path (ledger, pool, engine, operator) was removed
 * in #914 (D-469). Its tables stay (D-467).
 */

export interface ReelProbe {
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
}

export interface InstalledReel {
  /** Content-addressed key in the media store. */
  readonly key: string;
  readonly sha256: string;
  readonly size: number;
  readonly probe: ReelProbe & Readonly<Record<string, unknown>>;
}

/** The Scroll a Reel twins, as admitted in this world. */
export interface TwinScroll {
  readonly assetId: string;
  readonly revision: number;
  readonly explanationUnitId: string;
}

export interface PublishReel {
  /** The name the script is ordered by; recorded with the import. */
  readonly scriptName: string;
  readonly script: ReelScript;
  readonly twin: TwinScroll;
  readonly topicId: string;
  /** The recipe facets the Reel's coverage is decided from, by code, in the publication transaction. */
  readonly recipe: {
    readonly explanationUnitId: string;
    readonly topicId: string;
    readonly facetId: string;
    readonly supportingFacetId?: string | undefined;
  };
  readonly media: InstalledReel;
  /** Public provenance: how this Reel came to be. Never served to a reader. */
  readonly provenance: Readonly<Record<string, unknown>>;
  /** The order that asked for it, when this world made one. */
  readonly orderId: string | undefined;
  readonly runId: string;
}

export type PublishResult =
  /** `coverage`: for a Reel created now, `admitted` or the code that left it unmapped (`target_unavailable`, ...). */
  | { readonly kind: 'published'; readonly assetId: string; readonly created: boolean; readonly coverage?: string }
  | { readonly kind: 'refused'; readonly code: 'asset_exists_for_other_run' | 'twin_changed' | 'run_id_not_uuid' };

/** Admits one Reel as a revision of the script's asset, with the twin's explanation unit and topic. */
export interface ReelPublisher {
  publish(reel: PublishReel): Promise<PublishResult>;
}
