import { describe, expect, it } from 'vitest';
import { decodeNoticeCursor, encodeNoticeCursor } from './cursor.js';

describe('the cursor of the notice list', () => {
  const position = {
    createdAt: new Date('2026-12-12T08:00:00.123Z'),
    noticeId: '0199b000-0000-7000-8000-000000000010',
  };

  it('gives back the position it was made from, in the characters the contract allows', () => {
    const cursor = encodeNoticeCursor(position);
    expect(cursor).toMatch(/^kn1_[A-Za-z0-9_-]{8,200}$/);
    expect(decodeNoticeCursor(cursor)).toEqual(position);
  });

  it('refuses anything it did not write', () => {
    expect(decodeNoticeCursor('kn1_!!!')).toBeUndefined();
    expect(decodeNoticeCursor('krh1_abcdefgh')).toBeUndefined();
    expect(decodeNoticeCursor(`kn1_${btoa('12.not-an-id')}`)).toBeUndefined();
  });
});
