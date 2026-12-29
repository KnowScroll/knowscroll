import { createHash } from 'node:crypto';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canonicalJson, canonicalSha256, utf8ByteLength } from './index.js';
import { sha256Hex } from './sha256.js';
import { mentionsWebAddress, plainText } from './primitives.js';
import { fastestMs } from './test-support/timing.js';
import { countWords } from './text.js';

/** Strings over any UTF-16 code unit, lone surrogates included. */
const anyUnits = fc.string({
  unit: fc.integer({ min: 0, max: 0xffff }).map((unit) => String.fromCharCode(unit)),
  maxLength: 300,
});

describe('sha256Hex', () => {
  it('matches the FIPS 180-4 test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    expect(sha256Hex('a'.repeat(1_000))).toBe(createHash('sha256').update('a'.repeat(1_000), 'utf8').digest('hex'));
  });

  it('equals Node’s SHA-256 of the UTF-8 encoding for any string, lone surrogates included', () => {
    fc.assert(
      fc.property(fc.oneof(anyUnits, fc.string({ unit: 'grapheme', maxLength: 200 })), (text) => {
        expect(sha256Hex(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
      }),
      { numRuns: 300 },
    );
  });
});

describe('utf8ByteLength', () => {
  it('equals Buffer.byteLength for any string', () => {
    fc.assert(
      fc.property(anyUnits, (text) => {
        expect(utf8ByteLength(text)).toBe(Buffer.byteLength(text, 'utf8'));
      }),
    );
  });
});

describe('canonicalJson', () => {
  const json = fc.jsonValue({ maxDepth: 3 });

  it('does not depend on key order and parses back to the same value', () => {
    fc.assert(
      fc.property(json, (value) => {
        const reversed = JSON.parse(JSON.stringify(value), (_key, member: unknown) =>
          member !== null && typeof member === 'object' && !Array.isArray(member)
            ? Object.fromEntries(Object.entries(member).reverse())
            : member,
        ) as unknown;
        expect(canonicalJson(reversed)).toBe(canonicalJson(value));
        expect(JSON.parse(canonicalJson(value))).toEqual(JSON.parse(JSON.stringify(value)));
        expect(canonicalSha256(reversed)).toBe(canonicalSha256(value));
      }),
    );
  });

  it('omits undefined members and refuses values that are not JSON', () => {
    expect(canonicalJson({ b: 1, a: undefined, c: [true, null] })).toBe('{"b":1,"c":[true,null]}');
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(TypeError);
    expect(() => canonicalJson({ a: () => 1 })).toThrow(TypeError);
    expect(() => canonicalJson(new Date(0))).toThrow(TypeError);
    expect(() => canonicalJson(1n)).toThrow(TypeError);
  });
});

describe('plain text', () => {
  const schema = plainText(1, 200);

  it('accepts trimmed NFC single-line text', () => {
    expect(schema.safeParse('Twice a month the Sun helps.').success).toBe(true);
    expect(schema.safeParse('Café \u{1F30D} “it”').success).toBe(true);
  });

  it('refuses untrimmed, non-NFC, multi-line and control-character text, and lone surrogates', () => {
    for (const text of [
      ' leading',
      'trailing ',
      'two\nlines',
      'tab\there',
      'line\u2028separator',
      'Cafe\u0301',
      'bell\u0007',
      'lone \ud800 high',
      'lone \udc00 low',
      'reversed \udc00\ud800 pair',
    ]) {
      expect(schema.safeParse(text).success, text).toBe(false);
    }
  });

  it('refuses web addresses and host names (readers never see sources)', () => {
    for (const text of [
      'see https://example.org',
      'www.example',
      'read science.nasa.gov today',
      'mailto:someone',
      'ftp://host',
    ]) {
      expect(mentionsWebAddress(text), text).toBe(true);
      expect(schema.safeParse(text).success, text).toBe(false);
    }
    for (const text of ['U.S. and U.K.', 'e.g. this', 'Node.js', '1.46 times', 'np.exp is not a host']) {
      expect(mentionsWebAddress(text), text).toBe(false);
    }
  });
});

describe('web address detection is linear (re-review of #254, MA-1)', () => {
  it('finds the same addresses as before, and the host names with an underscore too', () => {
    for (const text of [
      'http://x',
      'HTTPS://EXAMPLE.ORG',
      'a+b.c-d://e',
      'Visit WWW.example now',
      'MAILTO:someone',
      'a.com',
      'x-y.example.NET',
      'science.nasa.gov',
      'see 1.2.in the text',
      'sub.domain.co.uk/page',
      'my_site.com',
      'wwwx.com is not www.',
    ]) {
      expect(mentionsWebAddress(text), text).toBe(true);
    }
    for (const text of [
      'plain words, and a. b. c.',
      'a..com',
      '.com',
      '-.com',
      'version 1.2.3',
      'the community',
      'ratio 3:4 or 12://',
      'np.linalg.norm',
      'com.example.package',
    ]) {
      expect(mentionsWebAddress(text), text).toBe(false);
    }
  });

  it('scans in time linear in the text: a long dotted or hyphenated string costs milliseconds', () => {
    for (const unit of ['a.', 'a-b-', 'abc.def.', '1.2.', 'A.b-C.', 'np.linalg.norm.']) {
      const text = unit.repeat(Math.ceil(100_000 / unit.length));
      expect(
        fastestMs(() => mentionsWebAddress(text), 3),
        unit,
      ).toBeLessThan(50);
    }
  });

  it('runs no scan on text over its length cap: the cap is the only refusal', () => {
    // Text that would also fail every other check: a web address, a control character, not NFC.
    const hostile = `${'a.com\u0007 Cafe\u0301 '.repeat(100)}end`;
    for (const [schema, name] of [[plainText(1, 50), 'plainText']] as const) {
      const result = schema.safeParse(hostile);
      expect(result.success, name).toBe(false);
      expect(
        result.error?.issues.map((issue) => issue.code),
        name,
      ).toEqual(['too_big']);
      // Within the cap the same text is refused for what it is.
      const within = schema.safeParse(hostile.slice(0, 30)).error?.issues.map((issue) => issue.code);
      expect(within, name).toContain('custom');
      expect(within, name).not.toContain('too_big');
    }
  });

  it('costs milliseconds on a long over-limit field of every text kind', () => {
    const long = 'a.'.repeat(60_000);
    for (const [schema, name] of [[plainText(1, 90), 'plainText']] as const) {
      expect(
        fastestMs(() => schema.safeParse(long), 3),
        name,
      ).toBeLessThan(50);
    }
  });
});

describe('text helpers', () => {
  it('counts whitespace-separated words', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('  one two\nthree  ')).toBe(3);
  });
});
