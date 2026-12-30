import { ClientCapabilities } from '@knowscroll/contracts';

/** What a client declared, less the Reel document. A declaration that does not parse comes back as it is: nothing is offered for it. */
export function withoutReels(capabilities: unknown): unknown {
  const parsed = ClientCapabilities.safeParse(capabilities);
  if (!parsed.success) return capabilities;
  return {
    ...parsed.data,
    documentSchemas: parsed.data.documentSchemas.filter((schema) => schema !== 'reel-document.v1'),
  };
}
