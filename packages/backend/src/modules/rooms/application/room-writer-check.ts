import { z } from 'zod';
import { RESIDENT_COLOURS, RoomKitDraftSchema, type RoomKit, type RoomKitDraft } from '@knowscroll/contracts';
import { checkCast, type CastMember, type CastRefusal } from '../domain/residents/cast.js';
import { kitOfDraft, kitProblem, type KitProblem } from './kit.js';

/**
 * What the room writer proposes for an engine room (v6 5.3): a name, one sentence about it, a look from the kit's closed vocabulary
 * and two or three residents. Nothing here is trusted: `checkRoomDraft` judges every word, and the room is written from what it
 * returns, never from the model's own text.
 */
export interface RoomDraft {
  readonly name: string;
  readonly description: string;
  readonly look: RoomKitDraft;
  readonly residents: readonly {
    readonly role: string;
    readonly name: string;
    readonly voice: string;
    readonly interests: readonly string[];
    readonly colour: string;
  }[];
}

/** The room as it is stored: checked words, a kit that reads, and a cast whose IDs are code's. */
export interface CheckedRoom {
  readonly name: string;
  readonly description: string;
  readonly kit: RoomKit;
  readonly cast: readonly CastMember[];
}

export const ROOM_NAME_MAX = 40;
export const ROOM_DESCRIPTION_MAX = 140;

/** What code knows that the model is never told: the people invited, whose words (handle, name) no word of the room may carry. */
export interface RoomDraftFacts {
  /** The handles of the people in the room, which a resident's name may not equal (the cast check). */
  readonly memberHandles: readonly string[];
  /** Every word that names one of them: handles and display names. None may appear in the name or the description. */
  readonly memberWords: readonly string[];
}

export type DraftProblem =
  | 'name_length'
  | 'name_chars'
  | 'description_length'
  | 'description_sentences'
  | 'description_chars'
  | 'personal_data'
  | KitProblem
  | CastRefusal;

const LINK = /https?:\/\/|www\.|\b[\p{L}\p{N}-]+\.(?:com|org|net|io|app|co|in)\b/iu;
const LINE_BREAK = /[\p{Cc}\p{Zl}\p{Zp}]/u;
/** A run of seven digits, however spaced or dashed: a number someone could call. */
const NUMBER_RUN = /(?:\d[\s().-]*){7,}/u;
const sentencesIn = (text: string): number =>
  text
    .split(/[.!?…]+(?:\s+|$)/u)
    .map((part) => part.trim())
    .filter((part) => part !== '').length;
const lengthOf = (text: string): number => [...text].length;

const namesAMember = (text: string, words: readonly string[]): boolean => {
  const lower = text.toLowerCase();
  return words.some((word) => word.trim().length >= 2 && lower.includes(word.trim().toLowerCase()));
};

/**
 * The first rule a draft breaks, or the checked room. Rules: a name of 1 to 40 characters and a description of one sentence of
 * at most 140, with no link, `@`, address, number or line break and no word that names one of the people invited; a look whose
 * palette reads (`kitProblem`); and a cast that `checkCast` accepts, whose names also name nobody invited.
 */
export function checkRoomDraft(
  draft: RoomDraft,
  facts: RoomDraftFacts,
): { readonly ok: true; readonly room: CheckedRoom } | { readonly ok: false; readonly problem: DraftProblem } {
  const refuse = (problem: DraftProblem) => ({ ok: false as const, problem });
  const name = draft.name.trim();
  const description = draft.description.trim();
  if (name === '' || lengthOf(name) > ROOM_NAME_MAX) return refuse('name_length');
  if (LINE_BREAK.test(name) || name.includes('@') || LINK.test(name)) return refuse('name_chars');
  if (description === '' || lengthOf(description) > ROOM_DESCRIPTION_MAX) return refuse('description_length');
  if (
    LINE_BREAK.test(description) ||
    /[@]/u.test(description) ||
    LINK.test(description) ||
    NUMBER_RUN.test(description)
  )
    return refuse('description_chars');
  if (sentencesIn(description) > 1) return refuse('description_sentences');
  if (namesAMember(name, facts.memberWords) || namesAMember(description, facts.memberWords))
    return refuse('personal_data');
  const kit = kitProblem(draft.look);
  if (kit !== undefined) return refuse(kit);
  const cast = checkCast(
    { residents: draft.residents },
    { memberHandles: facts.memberHandles, colours: RESIDENT_COLOURS },
  );
  if (!cast.ok) return refuse(cast.refusal);
  if (cast.cast.some((member) => namesAMember(member.name, facts.memberWords))) return refuse('personal_data');
  return { ok: true, room: { name, description, kit: kitOfDraft(draft.look), cast: cast.cast } };
}

/** The fixed hints of the one repair, one for each word a draft can be refused with. Never model text. */
export const ROOM_WRITER_HINTS = {
  name_length: 'Give the room a name of one to forty characters.',
  name_chars: 'Write the name as plain words: no link, no @ and no line break.',
  description_length: 'Describe the room in at most 140 characters.',
  description_sentences: 'Describe the room in exactly one sentence.',
  description_chars: 'Write the description as plain words: no link, no @, no address and no number.',
  personal_data: 'Name no person: use only words about the topic.',
  ink_contrast: 'Choose an ink that reads on the ground: a much lighter or darker swatch than the ground.',
  accent_contrast: 'Choose an accent that stands out from the ground.',
  same_swatch: 'Use three different swatches for the ground, the accent and the ink.',
  too_few: 'Write at least two residents.',
  too_many: 'Write at most three residents.',
  unknown_role: 'Give each resident one of the four roles: explainer, skeptic, storyteller, connector.',
  no_explainer: 'One of the residents must be the explainer.',
  repeated_role: 'Give each resident a different role.',
  bad_name: 'Give each resident a first name of one capitalised word of two to sixteen letters.',
  name_is_a_handle: 'Give each resident another name.',
  repeated_name: 'Give each resident a different name.',
  bad_voice: 'Write each voice as one short sentence of at most 120 characters, with no link.',
  bad_interests: 'Give each resident one to four short, different interests.',
  unknown_colour: 'Give each resident one of the colours offered.',
  repeated_colour: 'Give each resident a different colour.',
} as const satisfies Record<DraftProblem, string>;

/**
 * What the model may answer: the closed vocabulary for the look, bounded strings for the rest, and every rule `checkRoomDraft`
 * holds as one refusal with a fixed hint, so the harness's one repair says what to fix and nothing more.
 */
export function roomWriterSchema(facts: RoomDraftFacts): z.ZodType<RoomDraft> {
  return z
    .strictObject({
      name: z.string().max(200),
      description: z.string().max(600),
      look: RoomKitDraftSchema,
      residents: z
        .array(
          z.strictObject({
            role: z.string().max(24),
            name: z.string().max(64),
            voice: z.string().max(400),
            interests: z.array(z.string().max(120)).max(8),
            colour: z.string().max(24),
          }),
        )
        .max(6),
    })
    .superRefine((draft, context) => {
      const checked = checkRoomDraft(draft, facts);
      if (!checked.ok)
        context.addIssue({
          code: 'custom',
          path: [],
          message: 'Invalid room',
          params: { safeCode: checked.problem },
        });
    });
}
