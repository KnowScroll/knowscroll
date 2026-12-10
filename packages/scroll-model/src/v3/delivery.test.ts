import { describe, expect, it } from 'vitest';
import { FULL_V1_CAPABILITIES } from '../negotiation.js';
import { fixture } from '../test-support/fixtures.js';
import { validDocumentV3, withV3 } from '../test-support/v3-fixtures.js';
import { negotiate, parseCapabilities } from '../negotiation.js';
import { negotiateV3, parseDocumentV3, pictureKindsOf } from './delivery.js';
import { SCROLL_DOCUMENT_V3_SCHEMA_VERSION } from './document.js';
import { ORIGINAL_PICTURE_KINDS, PICTURE_KINDS, type Picture } from './pictures.js';
import { validateDocumentV3 } from './validate.js';

const document = validDocumentV3();
const wire = (): Record<string, unknown> => JSON.parse(JSON.stringify(document)) as Record<string, unknown>;

describe('the client path of a v3 document', () => {
  it('parses a stored document and skips what costs a hash unless asked', () => {
    expect(parseDocumentV3(wire())).toMatchObject({ kind: 'valid', notices: [] });
    const tampered = { ...wire(), integrity: { method: 'canonical-json-sha256.v1', sha256: 'a'.repeat(64) } };
    expect(parseDocumentV3(tampered).kind).toBe('valid');
    expect(parseDocumentV3(tampered, { verify: true })).toEqual({
      kind: 'invalid',
      issues: [{ code: 'integrity_mismatch', path: 'integrity' }],
    });
    expect(validateDocumentV3(tampered).kind).toBe('invalid');
    const measures = { ...wire(), measures: { ...document.measures, totalWeight: document.measures.totalWeight + 1 } };
    expect(parseDocumentV3(measures).kind).toBe('valid');
    expect(parseDocumentV3(measures, { verify: true }).kind).toBe('invalid');
  });

  it('still refuses what is structurally wrong, with codes and paths and never throwing', () => {
    expect(parseDocumentV3(null)).toMatchObject({ kind: 'invalid' });
    expect(parseDocumentV3({ ...wire(), schemaVersion: 'scroll-document.v2' })).toMatchObject({ kind: 'invalid' });
    expect(parseDocumentV3({ ...wire(), prompt: 'secret' })).toMatchObject({ kind: 'invalid' });
    expect(parseDocumentV3({ ...wire(), asides: [] })).toMatchObject({ kind: 'invalid' });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(parseDocumentV3(cyclic)).toEqual({ kind: 'invalid', issues: [{ code: 'document_not_object', path: '$' }] });
  });

  it('still applies the rules that cost nothing, so a client never draws a document that breaks them', () => {
    const noLimits = { ...wire(), asides: [{ ...document.asides[1], id: 'aside-two' }] };
    expect(parseDocumentV3(noLimits)).toEqual({
      kind: 'invalid',
      issues: [{ code: 'limits_aside_missing', path: 'asides' }],
    });
  });

  it('offers the document whole to a client that declares the schema, and to no other', () => {
    const v3 = { ...FULL_V1_CAPABILITIES, documentSchemas: [SCROLL_DOCUMENT_V3_SCHEMA_VERSION] };
    expect(negotiateV3(document, v3)).toEqual({ kind: 'negotiated', document });
    expect(negotiateV3(document, FULL_V1_CAPABILITIES)).toEqual({
      kind: 'unsupported-document',
      schemaVersion: SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
    });
  });

  it('refuses capabilities that are not capabilities', () => {
    expect(negotiateV3(document, { documentSchemas: 3 }).kind).toBe('invalid-capabilities');
    expect(negotiateV3(document, null).kind).toBe('invalid-capabilities');
  });
});

describe('picture kinds in the capabilities of a client (#895)', () => {
  const curve: Picture = {
    id: 'loss-curve',
    kind: 'curve',
    title: 'Loss against step size',
    x: { label: 'Step size' },
    y: { label: 'Loss' },
    curves: [{ id: 'main', shape: 'bowl' }],
    items: [{ id: 'low', label: 'The low point', at: 5 }],
    lines: [],
    reveal: 'all',
  };
  /** The kettle document with a third picture, a curve, shown by its last beat. */
  const withCurve = withV3(document, (draft) => {
    draft.pictures.push(curve);
    const last = draft.sections[1]?.beats[2];
    if (last !== undefined) last.show = { picture: 'loss-curve', state: { upTo: 1 } };
  });
  const v3 = { ...FULL_V1_CAPABILITIES, documentSchemas: [SCROLL_DOCUMENT_V3_SCHEMA_VERSION] };

  it('admits a document with a curve, and lists the kinds of its pictures once each', () => {
    expect(validateDocumentV3(withCurve).kind).toBe('valid');
    expect(pictureKindsOf(withCurve)).toEqual(['flow', 'statement', 'curve']);
    expect(pictureKindsOf(document)).toEqual(['flow', 'statement']);
  });

  it('draws the first six kinds when a client declares none, so it is never sent a newer one', () => {
    expect(negotiateV3(document, v3)).toEqual({ kind: 'negotiated', document });
    expect(negotiateV3(withCurve, v3)).toEqual({ kind: 'unsupported-picture-kind', pictureKinds: ['curve'] });
  });

  it('draws what a client declares, and no more', () => {
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: [...ORIGINAL_PICTURE_KINDS] })).toEqual({
      kind: 'unsupported-picture-kind',
      pictureKinds: ['curve'],
    });
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: [...PICTURE_KINDS] })).toEqual({
      kind: 'negotiated',
      document: withCurve,
    });
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: ['curve', 'statement', 'flow'] }).kind).toBe('negotiated');
    expect(negotiateV3(document, { ...v3, pictureKinds: ['curve'] })).toEqual({
      kind: 'unsupported-picture-kind',
      pictureKinds: ['flow', 'statement'],
    });
  });

  it('keeps a kind this build does not know, so a newer client is not refused for naming it', () => {
    const newer = { ...v3, pictureKinds: [...PICTURE_KINDS, 'hologram'] };
    expect(parseCapabilities(newer)).toMatchObject({ kind: 'capabilities' });
    expect(negotiateV3(withCurve, newer).kind).toBe('negotiated');
  });

  it('still refuses a schema it does not declare first, and refuses badly formed kinds', () => {
    expect(negotiateV3(withCurve, { ...FULL_V1_CAPABILITIES, pictureKinds: [...PICTURE_KINDS] })).toEqual({
      kind: 'unsupported-document',
      schemaVersion: SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
    });
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: 'curve' }).kind).toBe('invalid-capabilities');
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: [3] }).kind).toBe('invalid-capabilities');
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: [''] }).kind).toBe('invalid-capabilities');
    expect(negotiateV3(withCurve, { ...v3, pictureKinds: ['k'.repeat(33)] }).kind).toBe('invalid-capabilities');
    expect(
      negotiateV3(withCurve, { ...v3, pictureKinds: Array.from({ length: 33 }, (_, index) => `kind-${index}`) }).kind,
    ).toBe('invalid-capabilities');
  });

  it('leaves the negotiation of a v1 document unchanged, whether or not the kinds are declared', () => {
    const v1 = fixture('attention-slowly').document;
    const plain = negotiate(v1, FULL_V1_CAPABILITIES);
    expect(plain.kind).toBe('negotiated');
    expect(negotiate(v1, { ...FULL_V1_CAPABILITIES, pictureKinds: [...PICTURE_KINDS] })).toEqual(plain);
    expect(negotiate(v1, { ...FULL_V1_CAPABILITIES, pictureKinds: [] })).toEqual(plain);
  });
});
