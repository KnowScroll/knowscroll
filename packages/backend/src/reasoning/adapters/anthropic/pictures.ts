import { canonicalJson, type CanonicalJson } from '../../../infrastructure/receipts/canonical.js';
import { ModelNotSentError, type ModelPort, type ModelReply } from '../../application/ports.js';
import { sha256Hex } from '../recording.js';

/** The picture types a Messages image block accepts. */
export type PictureMediaType = 'image/png' | 'image/jpeg' | 'image/webp';

/** One picture the judge looks at: its type and its bytes (a screenshot). */
export interface PictureAttachment {
  readonly mediaType: PictureMediaType;
  readonly bytes: Uint8Array;
  /** A line of text in front of the picture, so that the answer can name it. */
  readonly label?: string;
}

/** At most this many pictures in one request. */
export const MAX_PICTURES = 8;
/** The largest picture, in bytes (the API's own bound is 5 MB per image once encoded; this keeps the base64 form under it). */
export const MAX_PICTURE_BYTES = 3_500_000;
/** The largest wire body a picture request may be, with its pictures inline: the API accepts 32 MB, this is well inside it. */
export const MAX_PICTURE_REQUEST_BYTES = 28 * 1024 * 1024;

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** A type alias, not an interface: it must be assignable to the canonical JSON value it is serialised as. */
type StoredPicture = {
  readonly type: 'picture-ref';
  readonly sha256: string;
  readonly media_type: PictureMediaType;
  readonly bytes: number;
};
type StoredLabel = { readonly type: 'text'; readonly text: string };

/**
 * A `ModelPort` over `inner` that also shows the model pictures, for one request set (the picture judge, #895).
 *
 * The attempt ledger keeps the exact request bytes (at most 256 KiB, a database limit) and their hash, and a screenshot is larger than
 * that. So the request that is **stored and hashed** names each picture by its SHA-256, its type and its size
 * (`{"type":"picture-ref",…}`) in front of the text, in the order given; `send` swaps each reference for the real image block
 * (`{"type":"image","source":{"type":"base64",…}}`, before the text, as the Messages documentation asks) and calls `inner.send` once.
 * Nothing else changes: the same deterministic bytes for the same pictures and text, the same one transport call, no retry. The
 * ledger therefore proves which pictures were sent without keeping their pixels. A reference whose picture this port does not hold
 * is a request that was **not sent** (`PICTURE_MISSING`), so nothing is charged; a redelivery must rebuild the port with the same pictures.
 *
 * `inner` must allow a request of up to {@link MAX_PICTURE_REQUEST_BYTES} (`maxRequestBytes`), since it sends the pictures inline.
 * Throws at construction on more than {@link MAX_PICTURES} pictures, an empty or oversized picture, or a type it does not know.
 */
export function withPictures(inner: ModelPort, pictures: readonly PictureAttachment[]): ModelPort {
  if (pictures.length < 1 || pictures.length > MAX_PICTURES) throw new Error('Pictures: one to eight pictures');
  const held = new Map<string, PictureAttachment>();
  const stored = pictures.flatMap((picture): (StoredPicture | StoredLabel)[] => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(picture.mediaType))
      throw new Error('Pictures: unsupported picture type');
    if (picture.bytes.byteLength < 1 || picture.bytes.byteLength > MAX_PICTURE_BYTES)
      throw new Error('Pictures: picture empty or too large');
    const sha256 = sha256Hex(picture.bytes);
    held.set(sha256, picture);
    return [
      ...(picture.label === undefined ? [] : [{ type: 'text', text: picture.label } as const]),
      { type: 'picture-ref', sha256, media_type: picture.mediaType, bytes: picture.bytes.byteLength },
    ];
  });

  return {
    provider: inner.provider,
    model: inner.model,
    encode(request) {
      const base = JSON.parse(decoder.decode(inner.encode(request))) as {
        messages: { role: string; content: CanonicalJson[] }[];
      };
      const [message] = base.messages;
      if (message === undefined) throw new Error('Pictures: request has no message');
      message.content = [...stored, ...message.content];
      return encoder.encode(canonicalJson(base));
    },
    observeQuota: (signal) => inner.observeQuota(signal),
    async send(body, signal): Promise<ModelReply> {
      let wire: { messages: { content: Record<string, unknown>[] }[] };
      try {
        wire = JSON.parse(decoder.decode(body)) as typeof wire;
      } catch {
        throw new ModelNotSentError('REQUEST_NOT_JSON');
      }
      for (const message of wire.messages) {
        message.content = message.content.map((block) => {
          if (block['type'] !== 'picture-ref') return block;
          const picture = typeof block['sha256'] === 'string' ? held.get(block['sha256']) : undefined;
          if (picture === undefined) throw new ModelNotSentError('PICTURE_MISSING');
          return {
            type: 'image',
            source: {
              type: 'base64',
              media_type: picture.mediaType,
              data: Buffer.from(picture.bytes).toString('base64'),
            },
          };
        });
      }
      return inner.send(encoder.encode(canonicalJson(wire as unknown as CanonicalJson)), signal);
    },
  };
}
