import { RESIDENT_COLOURS } from '@knowscroll/contracts';
import { checkCast, type CastCheck, type ProposedResident } from '../../domain/residents/cast.js';
import { isResidentRole, type ResidentRole } from '../../domain/residents/roles.js';

/**
 * The faces an operator writes to try the engine before the room writer exists (PR 7): one fixed face for each role, written
 * by hand and shown to members like any other. A room's own writer will give a room its own names; these are only so a
 * dev room has residents that read like residents.
 */
export const FIXED_FACES: Readonly<Record<ResidentRole, Omit<ProposedResident, 'role'>>> = {
  explainer: {
    name: 'Vega',
    voice: 'Explains plainly, one clear example at a time.',
    interests: ['Plain explanations', 'Finds from the library', 'Where an idea comes from'],
    colour: 'mint',
  },
  skeptic: {
    name: 'Rook',
    voice: 'Pushes back politely when a claim goes too far.',
    interests: ['Strong claims', 'What the evidence says', 'Myths that stick'],
    colour: 'coral',
  },
  storyteller: {
    name: 'Wren',
    voice: 'Tells the story behind an idea, never past what the library says.',
    interests: ['How an idea began', 'The people behind it', 'Lucky accidents'],
    colour: 'amber',
  },
  connector: {
    name: 'Linnet',
    voice: 'Links one idea to another, only where the library or the room gives a reason.',
    interests: ['Links between topics', 'What the room said before', 'Surprising neighbours'],
    colour: 'sea',
  },
};

/** What a word that is no role gets, so `checkCast` refuses it as an unknown role and not as anything else. */
const NO_FACE: Omit<ProposedResident, 'role'> = { name: '', voice: '', interests: [], colour: '' };

/**
 * The cast for these roles, in the order given, from the fixed faces and through `checkCast`, so a cast written by an operator keeps
 * every rule a written one keeps. `roles` are words an operator typed, so an unknown one is refused, not guessed.
 */
export function planOperatorCast(roles: readonly string[], memberHandles: readonly string[]): CastCheck {
  return checkCast(
    {
      residents: roles.map((role) => ({
        role,
        ...(isResidentRole(role) ? FIXED_FACES[role] : NO_FACE),
      })),
    },
    { memberHandles, colours: RESIDENT_COLOURS },
  );
}
