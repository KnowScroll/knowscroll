import { z } from 'zod';

/**
 * `KS_CUTROOM_V2_URL`: cutroom-v2's own address, plain http on loopback (the service has no other bind). Shared by the operator's
 * `cutroom2` commands and the worker's Reel queue, so both refuse the same addresses.
 */
export const cutroomV2UrlVariable = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'http:' &&
      ['127.0.0.1', '[::1]'].includes(url.hostname) &&
      url.pathname === '/' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  });

/** `KS_CUTROOM_V2_TOKEN`: 24 to 256 of letters, digits, `_` and `-`. A credential: only the Bearer header carries it, and no log or error names its value. */
export const cutroomV2TokenVariable = z.string().regex(/^[A-Za-z0-9_-]{24,256}$/);
