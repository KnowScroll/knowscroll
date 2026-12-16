/**
 * Keyset positions for the three conversation reads. A cursor is a short base64url record of
 * where the last page ended. It carries nothing the caller does not already hold and grants
 * nothing: every read rechecks membership, and a position that does not fit the request is
 * refused as stale. No key is involved, so cursors survive restarts and work across API instances.
 */

import { UUID_BYTES, uuidFromBytes, uuidToBytes } from './uuid-bytes.js';

const VERSION = 1;

export interface InboxPosition {
  /** Milliseconds since the epoch of the last conversation's activity time. */
  readonly activityMs: number;
  readonly conversationId: string;
}
export interface HistoryPosition {
  readonly conversationId: string;
  /** The oldest message sequence the caller already has; the page holds older ones. */
  readonly beforeSequence: number;
}
export interface ChangesPosition {
  readonly conversationId: string;
  /** The last change sequence the caller has seen; the page holds newer ones. */
  readonly afterChangeSequence: number;
}

/** One position as a token: a number and an ID behind the prefix that says what kind of position it is. */
export function encodePosition(prefix: string, fields: { readonly number: number; readonly uuid: string }): string {
  const bytes = Buffer.alloc(1 + 8 + UUID_BYTES);
  bytes[0] = VERSION;
  bytes.writeBigUInt64BE(BigInt(fields.number), 1);
  uuidToBytes(fields.uuid).copy(bytes, 9);
  return `${prefix}_${bytes.toString('base64url')}`;
}

/** The position back from its token, or nothing when the token is not one of this kind. */
export function decodePosition(
  prefix: string,
  token: string,
): { readonly number: number; readonly uuid: string } | undefined {
  if (!token.startsWith(`${prefix}_`)) return undefined;
  const body = token.slice(prefix.length + 1);
  const bytes = Buffer.from(body, 'base64url');
  // Reject non-canonical spellings so one position has exactly one token.
  if (bytes.length !== 1 + 8 + UUID_BYTES || bytes.toString('base64url') !== body || bytes[0] !== VERSION)
    return undefined;
  const number = Number(bytes.readBigUInt64BE(1));
  if (!Number.isSafeInteger(number)) return undefined;
  return { number, uuid: uuidFromBytes(bytes.subarray(9)) };
}

export const inboxCursor = {
  encode: (position: InboxPosition) =>
    encodePosition('kci1', { number: position.activityMs, uuid: position.conversationId }),
  decode(token: string): InboxPosition | undefined {
    const fields = decodePosition('kci1', token);
    // A time past the range of a Date cannot be queried; treat it as a position that does not exist.
    if (!fields || !Number.isFinite(new Date(fields.number).getTime())) return undefined;
    return { activityMs: fields.number, conversationId: fields.uuid };
  },
};

export const historyCursor = {
  encode: (position: HistoryPosition) =>
    encodePosition('kch1', { number: position.beforeSequence, uuid: position.conversationId }),
  decode(token: string): HistoryPosition | undefined {
    const fields = decodePosition('kch1', token);
    return fields && { conversationId: fields.uuid, beforeSequence: fields.number };
  },
};

/**
 * The position of the page that comes right after a history page, towards now, as a field of that page: it has as many
 * messages again. Nothing when the page reached the conversation's last message.
 */
export function newerThan(page: {
  readonly position: HistoryPosition;
  readonly limit: number;
  readonly lastSequence: number;
}): { readonly newer?: string } {
  const { position, limit, lastSequence } = page;
  if (position.beforeSequence > lastSequence) return {};
  return { newer: historyCursor.encode({ ...position, beforeSequence: position.beforeSequence + limit }) };
}

export const changesCursor = {
  encode: (position: ChangesPosition) =>
    encodePosition('kcc1', { number: position.afterChangeSequence, uuid: position.conversationId }),
  decode(token: string): ChangesPosition | undefined {
    const fields = decodePosition('kcc1', token);
    return fields && { conversationId: fields.uuid, afterChangeSequence: fields.number };
  },
};
