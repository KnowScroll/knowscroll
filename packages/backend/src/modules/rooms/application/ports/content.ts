import type { ConversationContentProjectionSchema } from '@knowscroll/contracts';
import type { z } from 'zod';

export type ContentCard = z.infer<typeof ConversationContentProjectionSchema>;
export interface ContentRef {
  readonly assetId: string;
  readonly assetRevision: number;
}
