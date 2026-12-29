import type { ClientCapabilities } from '@knowscroll/contracts';
import { SCROLL_SCHEMA } from '@knowscroll/scroll-model';

/** What this build says it can read when it opens something (D-012): the one format of a Scroll. It has no block types to choose from. */
export const SCROLL_CAPABILITIES: ClientCapabilities = { documentSchemas: [SCROLL_SCHEMA], blocks: {} };
