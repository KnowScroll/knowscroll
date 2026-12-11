/** Where a page of notices ends: the notice last listed, by time and ID, the order the list is in. */
export interface NoticePosition {
  readonly createdAt: Date;
  readonly noticeId: string;
}

const PREFIX = 'kn1_';

/** An opaque cursor for a position. It grants nothing: every read checks who is asking. */
export function encodeNoticeCursor(position: NoticePosition): string {
  const text = `${String(position.createdAt.getTime())}.${position.noticeId}`;
  return PREFIX + btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The position a cursor names, or `undefined` for anything this module did not write. */
export function decodeNoticeCursor(cursor: string): NoticePosition | undefined {
  if (!cursor.startsWith(PREFIX)) return undefined;
  try {
    const base64 = cursor.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/');
    const text = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    const match = /^(\d{1,16})\.([0-9a-f-]{36})$/.exec(text);
    if (match === null) return undefined;
    const createdAt = new Date(Number(match[1]));
    return Number.isNaN(createdAt.getTime()) ? undefined : { createdAt, noticeId: match[2]! };
  } catch {
    return undefined;
  }
}
