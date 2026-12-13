/** The cast of a room: the residents that live in it, each a role with a face written for this room (D-163, v6 5.4). No database, clock or model. */
import { isResidentRole, type ResidentId, type ResidentRole } from './roles.js';

/**
 * One resident of a room. `residentId` is stable inside the room; the `role` decides what it may do (`roles.ts`); the rest is its
 * face, written for this room and shown to members: a name, a one-line voice, a few interests and a colour from the resident
 * colours of the wire contract.
 */
export interface CastMember {
  readonly residentId: ResidentId;
  readonly role: ResidentRole;
  readonly name: string;
  readonly voice: string;
  readonly interests: readonly string[];
  readonly colour: string;
}

/** An engine room has two or three residents (v6 5.4). A library room keeps exactly the two it has always had. */
export const CAST_ENGINE_MIN = 2;
export const CAST_ENGINE_MAX = 3;

/** The longest voice, in characters: one short sentence. */
export const VOICE_MAX_CHARS = 120;
export const INTERESTS_MAX = 4;
export const INTEREST_MAX_CHARS = 40;

/** What a writer proposes for one resident. Nothing here is trusted: `checkCast` judges every field. */
export interface ProposedResident {
  readonly role: string;
  readonly name: string;
  readonly voice: string;
  readonly interests: readonly string[];
  readonly colour: string;
}
export interface CastProposal {
  readonly residents: readonly ProposedResident[];
}

/** What code knows about the room when it checks a proposal. */
export interface CastFacts {
  /** The handles of the room's members, which a resident's name may not equal. */
  readonly memberHandles: readonly string[];
  /** The colours a resident may wear, from the wire contract. */
  readonly colours: readonly string[];
}

export type CastRefusal =
  | 'too_few'
  | 'too_many'
  | 'unknown_role'
  | 'no_explainer'
  | 'repeated_role'
  | 'bad_name'
  | 'name_is_a_handle'
  | 'repeated_name'
  | 'bad_voice'
  | 'bad_interests'
  | 'unknown_colour'
  | 'repeated_colour';

export type CastCheck =
  | { readonly ok: true; readonly cast: readonly CastMember[] }
  /** `index` is the place of the resident in the proposal that broke the rule; absent for a rule about the whole cast. */
  | { readonly ok: false; readonly refusal: CastRefusal; readonly index?: number };

/** One word of two to sixteen letters that starts with a capital. */
const NAME = /^\p{Lu}\p{L}{1,15}$/u;
const LINK = /https?:\/\/|www\./iu;
const LINE_BREAK = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const lengthOf = (text: string): number => [...text].length;
const sentencesIn = (text: string): number =>
  text
    .split(/[.!?…]+(?:\s+|$)/u)
    .map((part) => part.trim())
    .filter((part) => part !== '').length;

/**
 * Whether a proposed cast is one a room may have, and the cast it makes. Models propose, code checks: IDs and positions are code's
 * (`r1`, `r2`, `r3` in the order given), every word is judged here, and the first rule broken is the refusal, with the place of the
 * resident that broke it. Rules: two or three residents, each of one of the four roles, at least one Explainer and no role twice;
 * a name of one capitalised word of two to sixteen letters, unique in the room whatever its case and never a member's handle; a voice
 * of one sentence of at most 120 characters with no link or line break; one to four interests of at most 40 characters; and distinct
 * colours from the resident colours.
 */
export function checkCast(proposal: CastProposal, facts: CastFacts): CastCheck {
  const { residents } = proposal;
  if (residents.length < CAST_ENGINE_MIN) return { ok: false, refusal: 'too_few' };
  if (residents.length > CAST_ENGINE_MAX) return { ok: false, refusal: 'too_many' };
  const handles = new Set(facts.memberHandles.map((handle) => handle.toLowerCase()));
  const roles = new Set<string>();
  const names = new Set<string>();
  const colours = new Set<string>();
  const cast: CastMember[] = [];
  for (const [index, resident] of residents.entries()) {
    const refuse = (refusal: CastRefusal): CastCheck => ({ ok: false, refusal, index });
    if (!isResidentRole(resident.role)) return refuse('unknown_role');
    if (roles.has(resident.role)) return refuse('repeated_role');
    roles.add(resident.role);
    const name = resident.name.trim();
    if (!NAME.test(name)) return refuse('bad_name');
    if (handles.has(name.toLowerCase())) return refuse('name_is_a_handle');
    if (names.has(name.toLowerCase())) return refuse('repeated_name');
    names.add(name.toLowerCase());
    const voice = resident.voice.trim();
    if (
      voice === '' ||
      lengthOf(voice) > VOICE_MAX_CHARS ||
      LINE_BREAK.test(voice) ||
      LINK.test(voice) ||
      sentencesIn(voice) > 1
    )
      return refuse('bad_voice');
    const interests = resident.interests.map((interest) => interest.trim());
    if (
      interests.length < 1 ||
      interests.length > INTERESTS_MAX ||
      interests.some(
        (interest) => interest === '' || lengthOf(interest) > INTEREST_MAX_CHARS || LINE_BREAK.test(interest),
      ) ||
      new Set(interests.map((interest) => interest.toLowerCase())).size !== interests.length
    )
      return refuse('bad_interests');
    if (!facts.colours.includes(resident.colour)) return refuse('unknown_colour');
    if (colours.has(resident.colour)) return refuse('repeated_colour');
    colours.add(resident.colour);
    cast.push({
      residentId: `r${String(index + 1)}`,
      role: resident.role,
      name,
      voice,
      interests,
      colour: resident.colour,
    });
  }
  if (!roles.has('explainer')) return { ok: false, refusal: 'no_explainer' };
  return { ok: true, cast };
}

/** The resident with this ID, if the cast has it. */
export const memberOf = (cast: readonly CastMember[], residentId: ResidentId): CastMember | undefined =>
  cast.find((member) => member.residentId === residentId);

/** The first resident that plays this role. `checkCast` allows a role once, so a written cast has at most one. */
export const residentOfRole = (cast: readonly CastMember[], role: ResidentRole): CastMember | undefined =>
  cast.find((member) => member.role === role);

/**
 * The resident that writes "while you were away": the Skeptic when the room has one, else the Explainer, which every written cast has.
 * None only for an empty cast.
 */
export const awayResident = (cast: readonly CastMember[]): CastMember | undefined =>
  residentOfRole(cast, 'skeptic') ?? residentOfRole(cast, 'explainer') ?? cast[0];

/** The resident that welcomes a member who has not read the AI notice: the Explainer, else the first resident. */
export const welcomingResident = (cast: readonly CastMember[]): CastMember | undefined =>
  residentOfRole(cast, 'explainer') ?? cast[0];

/** The name a resident goes by in this cast, or its ID when the cast has no such resident. */
export const nameOf = (cast: readonly CastMember[], residentId: ResidentId): string =>
  memberOf(cast, residentId)?.name ?? residentId;

/** The role of a resident of this cast. */
export const roleOf = (cast: readonly CastMember[], residentId: ResidentId): ResidentRole | undefined =>
  memberOf(cast, residentId)?.role;
