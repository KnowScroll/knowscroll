import { RESIDENT_COLOURS } from '@knowscroll/contracts';
import { describe, expect, it } from 'vitest';
import {
  CAST_ENGINE_MAX,
  CAST_ENGINE_MIN,
  awayResident,
  checkCast,
  nameOf,
  residentOfRole,
  roleOf,
  welcomingResident,
  type CastFacts,
  type CastProposal,
  type CastMember,
} from './cast.js';

const facts: CastFacts = { memberHandles: ['mira', 'omar.k'], colours: RESIDENT_COLOURS };

const vega = {
  role: 'explainer',
  name: 'Vega',
  voice: 'Explains plainly, one example at a time.',
  interests: ['Black holes', 'How stars age'],
  colour: 'mint',
} as const;
const rook = {
  role: 'skeptic',
  name: 'Rook',
  voice: 'Pushes back politely when a claim goes too far.',
  interests: ['Strong claims'],
  colour: 'coral',
} as const;
const wren = {
  role: 'storyteller',
  name: 'Wren',
  voice: 'Tells the human story behind a passage.',
  interests: ['History of an idea', 'The people behind it', 'Lucky accidents', 'First sightings'],
  colour: 'amber',
} as const;
const proposal = (...residents: CastProposal['residents'][number][]): CastProposal => ({ residents });

describe('a cast written for an engine room (Review Focus 5)', () => {
  it('accepts two or three residents and gives them the IDs r1, r2 and r3 in order', () => {
    const two = checkCast(proposal(vega, rook), facts);
    expect(two).toMatchObject({ ok: true });
    if (!two.ok) return;
    expect(two.cast.map((member) => [member.residentId, member.role, member.name, member.colour])).toEqual([
      ['r1', 'explainer', 'Vega', 'mint'],
      ['r2', 'skeptic', 'Rook', 'coral'],
    ]);
    const three = checkCast(proposal(vega, rook, wren), facts);
    expect(three.ok && three.cast.map((member) => member.residentId)).toEqual(['r1', 'r2', 'r3']);
    expect(CAST_ENGINE_MIN).toBe(2);
    expect(CAST_ENGINE_MAX).toBe(3);
  });

  it('refuses one resident, four residents and none', () => {
    expect(checkCast(proposal(vega), facts)).toEqual({ ok: false, refusal: 'too_few' });
    expect(checkCast(proposal(), facts)).toEqual({ ok: false, refusal: 'too_few' });
    const connector = { ...rook, role: 'connector', name: 'Linnet', colour: 'sea' } as const;
    expect(checkCast(proposal(vega, rook, wren, connector), facts)).toEqual({ ok: false, refusal: 'too_many' });
  });

  it('refuses a role outside the four, a cast with no explainer and a repeated role', () => {
    expect(checkCast(proposal(vega, { ...rook, role: 'moderator' }), facts)).toEqual({
      ok: false,
      refusal: 'unknown_role',
      index: 1,
    });
    expect(checkCast(proposal(rook, wren), facts)).toEqual({ ok: false, refusal: 'no_explainer' });
    expect(checkCast(proposal(vega, { ...rook, role: 'explainer' }), facts)).toEqual({
      ok: false,
      refusal: 'repeated_role',
      index: 1,
    });
  });

  it('refuses a name equal to a member’s handle, in any case', () => {
    expect(checkCast(proposal(vega, { ...rook, name: 'Mira' }), facts)).toEqual({
      ok: false,
      refusal: 'name_is_a_handle',
      index: 1,
    });
    expect(checkCast(proposal({ ...vega, name: 'MIRA' }, rook), facts)).toMatchObject({
      refusal: 'name_is_a_handle',
      index: 0,
    });
  });

  it('refuses a duplicate name, in any case', () => {
    expect(checkCast(proposal(vega, { ...rook, name: 'VEGA' }), facts)).toEqual({
      ok: false,
      refusal: 'repeated_name',
      index: 1,
    });
  });

  it('refuses a name that is not one capitalised word of two to sixteen letters', () => {
    for (const name of ['vega', 'V', 'Vega Rook', 'Vega2', 'Vega-Rook', '', ' ', 'Abcdefghijklmnopq', '@Vega', 'Véga!'])
      expect(checkCast(proposal({ ...vega, name }, rook), facts), name).toEqual({
        ok: false,
        refusal: 'bad_name',
        index: 0,
      });
    expect(checkCast(proposal({ ...vega, name: 'Éloïse' }, rook), facts).ok).toBe(true);
    expect(checkCast(proposal({ ...vega, name: 'Abcdefghijklmnop' }, rook), facts).ok).toBe(true);
  });

  it('refuses a voice that is empty, longer than 120 characters, more than one sentence, or carries a link or a line break', () => {
    for (const voice of [
      '',
      '   ',
      'a'.repeat(121),
      'Calm. Plain. Kind.',
      'Visit https://example.com now',
      'Two\nlines',
      'Is it true? Maybe not.',
    ])
      expect(checkCast(proposal(vega, { ...rook, voice }), facts), voice).toEqual({
        ok: false,
        refusal: 'bad_voice',
        index: 1,
      });
    expect(checkCast(proposal(vega, { ...rook, voice: 'Short and kind, with no full stop' }), facts).ok).toBe(true);
    expect(checkCast(proposal(vega, { ...rook, voice: 'a'.repeat(120) }), facts).ok).toBe(true);
  });

  it('refuses interests that are none, more than four, over 40 characters, empty or repeated', () => {
    for (const interests of [[], ['a', 'b', 'c', 'd', 'e'], ['x'.repeat(41)], [' '], ['Stars', 'stars']])
      expect(checkCast(proposal(vega, { ...rook, interests }), facts), JSON.stringify(interests)).toEqual({
        ok: false,
        refusal: 'bad_interests',
        index: 1,
      });
    expect(checkCast(proposal(vega, { ...rook, interests: ['x'.repeat(40)] }), facts).ok).toBe(true);
  });

  it('refuses a colour outside the resident colours and two residents in one colour', () => {
    expect(checkCast(proposal(vega, { ...rook, colour: '#ff0000' }), facts)).toEqual({
      ok: false,
      refusal: 'unknown_colour',
      index: 1,
    });
    expect(checkCast(proposal(vega, { ...rook, colour: 'mint' }), facts)).toEqual({
      ok: false,
      refusal: 'repeated_colour',
      index: 1,
    });
  });

  it('trims what it keeps, so a stored face has no stray spaces', () => {
    const checked = checkCast(
      proposal({ ...vega, name: ' Vega ', voice: '  Plain and kind  ', interests: ['  Stars  '] }, rook),
      facts,
    );
    expect(checked.ok && checked.cast[0]).toMatchObject({
      name: 'Vega',
      voice: 'Plain and kind',
      interests: ['Stars'],
    });
  });
});

describe('reading a cast', () => {
  const cast: readonly CastMember[] = [
    { residentId: 'r1', role: 'explainer', name: 'Vega', voice: 'v', interests: ['i'], colour: 'mint' },
    { residentId: 'r2', role: 'skeptic', name: 'Rook', voice: 'v', interests: ['i'], colour: 'coral' },
  ];
  it('finds a resident by its ID, and the resident of a role', () => {
    expect(nameOf(cast, 'r2')).toBe('Rook');
    expect(nameOf([], 'r2')).toBe('r2');
    expect(roleOf(cast, 'r1')).toBe('explainer');
    expect(roleOf(cast, 'r3')).toBeUndefined();
    expect(residentOfRole(cast, 'skeptic')?.residentId).toBe('r2');
    expect(residentOfRole(cast, 'storyteller')).toBeUndefined();
  });

  it('has the Skeptic write "while you were away" and the Explainer welcome, with a fallback for a cast without a Skeptic', () => {
    expect(awayResident(cast)?.residentId).toBe('r2');
    expect(welcomingResident(cast)?.residentId).toBe('r1');
    const [explainer] = cast as [CastMember];
    expect(awayResident([explainer])?.residentId).toBe('r1');
    expect(awayResident([])).toBeUndefined();
    expect(welcomingResident([])).toBeUndefined();
  });
});
