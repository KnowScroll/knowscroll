import type { ConversationContentProjectionSchema } from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalScopeTx } from '../../../identity/public.js';

export type ContentCard = z.infer<typeof ConversationContentProjectionSchema>;
export interface ContentRef {
  readonly assetId: string;
  readonly assetRevision: number;
}

export type ReadContent = (scope: PersonalScopeTx, refs: readonly ContentRef[]) => Promise<readonly ContentCard[]>;
