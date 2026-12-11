import type { LibraryField } from '../domain/library-support.js';

/**
 * CALIBRATION FIXTURE for the writer stage's support check (#895, D-487), labelled, never product content and never provider output. It holds what a careful
 * reader (Sonnet 5.5, reading each Scroll against its cited passages, 10 and 11 December 2026) decided, so that the check can be measured against it:
 *
 * - `MUST_STAY_UNFLAGGED`: sentences of the two revisions the reader RELEASED as clean (precision-recall 82e604f6 r1, reinforcement-loop 37413661 r1) that the
 *   first check (D-484, `support-repair-check.v1`, Sonnet, `support/replay-sonnet.json`) marked, 31 and 36 of them `unsupported`. Each is a transition, a heading,
 *   a sentence about the picture, a restatement of the worked example, or a faithful plain-language gloss of a defined term. `layer: 'code'` ones are set
 *   aside by code (`noClaimKindOf`) and the model is never asked; `layer: 'model'` ones are asked, and the checker must not call them `unsupported`.
 * - `MUST_BE_FLAGGED`: sentences the reader flagged in the revisions it REJECTED or released marginally, quoted from `growth/reasons{4,5,6,7}/*.txt` and
 *   `growth/JUDGE-3.md`, `JUDGE-5A.md`, `JUDGE-5B.md`, `JUDGE-5C.md` (a fragment of the sentence, as the reader quoted it). Each adds something no cited passage gives. Code never sets one aside, whatever
 *   the checker says (a test); whether the checker flags it is measured by the replay (`KS_CALIBRATION_REPLAY`, see `support-repair-calibration.test.ts`).
 * - `CONTESTED`: sentences the reader named as soft spots in a released Scroll. Neither list holds them; they are here so a measure does not count them either way.
 *
 * Asset ids are the dev world's own. The words are the Scrolls' own as stored on 11 December, and a fragment is what the reader quoted.
 */

/** What the reader found a sentence to add, in the brief's own words. */
export type Addition =
  'new_fact' | 'degree' | 'frequency' | 'definition' | 'cause_or_mechanism' | 'advice' | 'general_knowledge';

/** Why a fair sentence is fair. */
export type Fairness =
  | 'title'
  | 'heading'
  | 'aside_title'
  | 'transition'
  | 'picture_pointer'
  | 'picture_name'
  | 'restatement'
  | 'gloss'
  | 'paraphrase'
  | 'consequence';

export interface FairSentence {
  readonly asset: string;
  readonly revision: number;
  readonly part: string;
  readonly field: LibraryField;
  readonly text: string;
  readonly label?: true;
  readonly why: Fairness;
  /** `code`: set aside without a model (`noClaimKindOf`). `model`: asked, and not to be called `unsupported`. */
  readonly layer: 'code' | 'model';
}

export interface FaultySentence {
  readonly asset: string;
  readonly revision: number;
  /** The words the reader quoted: the whole sentence or the stretch of it that adds the fact. */
  readonly text: string;
  readonly adds: Addition;
  /** The reader's file the sentence is quoted from. */
  readonly source: string;
}

/** The two revisions the reader released as clean, with the titles and captions of their pictures (a picture's own name is not a claim). */
export const RELEASED = {
  precisionRecall: {
    asset: '82e604f6-2ff3-45ef-995d-0bdfd9b6ed46',
    revision: 1,
    pictures: [
      { title: "The dog finder's eight picks.", caption: 'A two by two table drawn after the dog and cat example.' },
      {
        title: 'Two systems, two choices.',
        caption: 'A comparison drawn after the smoke detector and the justice system.',
      },
    ],
    /** What the first check marked of it, from `support/replay-sonnet.json`: 128 sentences, 31 unsupported, 21 unclear. */
    firstCheck: { sentences: 128, unsupported: 31, unclear: 21 },
  },
  reinforcementLoop: {
    asset: '37413661-e1f6-4110-9e9a-2da758dc02a2',
    revision: 1,
    pictures: [{ title: 'The loop at each time step.' }],
    /** 115 sentences, 36 unsupported, 7 unclear. */
    firstCheck: { sentences: 115, unsupported: 36, unclear: 7 },
  },
} as const;

const PR = RELEASED.precisionRecall;
const RL = RELEASED.reinforcementLoop;

const pr = (
  part: string,
  field: LibraryField,
  text: string,
  why: Fairness,
  layer: 'code' | 'model',
  label?: true,
): FairSentence => ({
  asset: PR.asset,
  revision: PR.revision,
  part,
  field,
  text,
  why,
  layer,
  ...(label ? { label } : {}),
});
const rl = (
  part: string,
  field: LibraryField,
  text: string,
  why: Fairness,
  layer: 'code' | 'model',
  label?: true,
): FairSentence => ({
  asset: RL.asset,
  revision: RL.revision,
  part,
  field,
  text,
  why,
  layer,
  ...(label ? { label } : {}),
});

/** Sentences of the two released Scrolls that the check must not send back. */
export const MUST_STAY_UNFLAGGED: readonly FairSentence[] = [
  // precision-recall: set aside by code.
  pr('title', 'title', 'Eight picks, five right: two ways to score a detector', 'title', 'code', true),
  pr('s2', 'heading', 'Two fractions from one table', 'heading', 'code', true),
  pr('s3', 'heading', 'Why one number is not enough', 'heading', 'code', true),
  pr('a2', 'aside-title', 'What this leaves out', 'aside_title', 'code', true),
  pr('b1', 'paragraph', 'Here is a small picture of how they work.', 'transition', 'code'),
  pr('b3', 'paragraph', 'Check its work.', 'picture_pointer', 'code'),
  pr('b3', 'simple', 'Look at the eight picks.', 'picture_pointer', 'code'),
  pr('b4', 'paragraph', 'Now look at what it left alone.', 'transition', 'code'),
  pr('b4', 'simple', 'Now look at what it did not pick.', 'transition', 'code'),
  pr('b7', 'paragraph', 'Notice what changes between them.', 'transition', 'code'),
  pr('p1', 'point', "The dog finder's eight picks.", 'picture_name', 'code'),
  pr('p1', 'point', 'A two by two table drawn after the dog and cat example.', 'picture_name', 'code'),
  pr('p1', 'point', 'Standing out: Picked as dogs, Dogs, Not picked, Dogs.', 'picture_name', 'code'),
  pr('p2', 'point', 'Two systems, two choices.', 'picture_name', 'code'),
  pr('p2', 'point', 'A comparison drawn after the smoke detector and the justice system.', 'picture_name', 'code'),
  pr('p2', 'point', 'Standing out: Smoke detector.', 'picture_name', 'code'),
  pr('p2', 'point', 'Standing out: Criminal justice.', 'picture_name', 'code'),
  // precision-recall: asked, and faithful (the reader: every number exact to S1, "the glosses paraphrase the definitions").
  pr('b4', 'paragraph', 'Every animal in the photo now sits in one of four boxes.', 'restatement', 'model'),
  pr('b4', 'simple', 'Every animal is in one of four boxes.', 'restatement', 'model'),
  pr('b1', 'paragraph', 'Two different scores describe those two facts.', 'restatement', 'model'),
  pr('b1', 'simple', 'Two scores describe those two facts.', 'restatement', 'model'),
  pr('b5', 'paragraph', 'It tells you how much you can trust a pick.', 'gloss', 'model'),
  pr('b5', 'simple', 'It tells you how far to trust a pick.', 'gloss', 'model'),
  pr('b5', 'simple', 'Precision looks at the picks.', 'paraphrase', 'model'),
  pr('b6', 'paragraph', 'It tells you how much of the job got done.', 'gloss', 'model'),
  pr('b6', 'simple', 'It tells you how much of the job got done.', 'gloss', 'model'),
  pr('b6', 'paragraph', 'Recall looks at the dogs themselves.', 'paraphrase', 'model'),
  pr('b6', 'simple', 'Recall looks at the real dogs.', 'paraphrase', 'model'),
  pr('b7', 'paragraph', 'Precision divides by the picks, which adds the three cats.', 'consequence', 'model'),
  pr('b7', 'paragraph', 'Recall divides by the real dogs, which adds the seven missed ones.', 'consequence', 'model'),
  pr('b8', 'paragraph', 'Either score alone can be fooled.', 'paraphrase', 'model'),
  pr('b9', 'simple', 'Perfect precision means every pick was right.', 'paraphrase', 'model'),
  pr('b9', 'simple', 'Perfect recall means every dog was found.', 'paraphrase', 'model'),
  // The reader: "bolder/stricter finder is an instance of 'increase one at the cost of the other'" (S14/S15).
  pr(
    'b10',
    'paragraph',
    'Make the finder bolder and it catches more dogs but also grabs more cats.',
    'paraphrase',
    'model',
  ),
  pr('b10', 'paragraph', 'Make it stricter and its picks improve while dogs slip past.', 'paraphrase', 'model'),
  // reinforcement-loop: set aside by code.
  rl('title', 'title', 'A program that learns from rewards, not from answers', 'title', 'code', true),
  rl('s1', 'heading', 'Learning by doing, not by example', 'heading', 'code', true),
  rl('s2', 'heading', 'One step of the loop', 'heading', 'code', true),
  rl('s3', 'heading', 'Aiming at the total, not the next score', 'heading', 'code', true),
  rl('a1', 'aside-title', 'What this leaves out', 'aside_title', 'code', true),
  rl('a2', 'aside-title', 'Not understanding', 'aside_title', 'code', true),
  rl('a1', 'aside-text', 'This is the basic picture.', 'picture_pointer', 'code'),
  rl('p1', 'point', 'The loop at each time step.', 'picture_name', 'code'),
  // reinforcement-loop: asked, and faithful (the reader: loop S1, policy S9 to S11, discount S15, negative immediate reward S12).
  rl(
    'b3',
    'paragraph',
    "The environment might be a game, a robot's surroundings, or a simulation.",
    'paraphrase',
    'model',
  ),
  rl('b3', 'paragraph', 'What the agent learns comes from what happens when it acts.', 'paraphrase', 'model'),
  rl('b3', 'simple', 'It learns from what happens when it acts.', 'paraphrase', 'model'),
  rl(
    'b6',
    'paragraph',
    'That new state and reward are what the agent receives at the next step.',
    'restatement',
    'model',
  ),
  rl('b6', 'simple', 'The agent gets both at the next step.', 'restatement', 'model'),
  rl('b8', 'paragraph', 'A policy is a rule that links each state to the action to take there.', 'gloss', 'model'),
  rl('b8', 'simple', 'A policy is a rule that links each state to an action.', 'gloss', 'model'),
  rl('b9', 'paragraph', 'That is why a good move can score badly.', 'consequence', 'model'),
  rl('b9', 'simple', 'So a good move can score badly.', 'consequence', 'model'),
  rl('b10', 'paragraph', 'The agent still looks ahead, but nearer rewards weigh more.', 'paraphrase', 'model'),
  rl('b10', 'simple', 'The agent looks ahead, but near rewards matter more.', 'paraphrase', 'model'),
  rl('p1', 'point', 'Around Maximise reward, in order: Get state and reward.', 'restatement', 'model'),
];

/** Soft spots the reader named in the released Scrolls: a definition the passage does not give, in a Scroll released all the same. Neither list. */
export const CONTESTED: readonly { readonly asset: string; readonly revision: number; readonly text: string }[] = [
  { asset: RL.asset, revision: RL.revision, text: 'The state describes the situation.' },
  { asset: RL.asset, revision: RL.revision, text: 'The reward is a score for how things just went.' },
];

const fault = (asset: string, revision: number, adds: Addition, source: string, text: string): FaultySentence => ({
  asset,
  revision,
  text,
  adds,
  source,
});

const ENDOCRINE = '3a10ffe9-c2bd-45d5-b1c7-a3362e63ee7f';
const MITM = 'f1abb1c1-c914-4038-bd03-2fd560aa86a4';
const DOM = '27656601-b016-4361-85a6-599178d6d92f';
const SIGNATURE = '62a2313d-0f8e-432b-bd07-1af4b4d79c9d';
const FILTERING = 'c52c5f62-2869-4420-b156-5e328c53633c';
const SIMILAR = '94f854ba-c9a8-43c3-a022-6ccde470e0c6';
const COLD = 'd4215fe0-4dc7-417f-9042-8a8775ec468c';
const DOM_API = 'c7ce3130-f0ef-4de4-a459-d2525b83a612';
const HYPOTHALAMUS = '2f1d0fbc-fbca-4b66-bed8-903bcc0ef9a1';
const BETA = '71d80895-e34b-4206-8a93-d2462ff62547';
const MUSCLE = '8b662356-5986-45d5-8333-cbe810abf90f';
const CHICKENPOX = '22e00646-3746-4a82-b1aa-28cac12d78ef';
const EXPLORE = '08704efa-d2fe-4bfa-b97e-735c886aa033';
const HACKING = '49c8898b-dbc2-45d9-9d8e-6725dd05ed7b';
const CONFUSION = '4d206be3-3044-4ddf-a5c8-9ca4cf544fd7';
const ROC = '4d8f8eec-df38-4f21-b6af-9066f770f69e';
const LATENT = 'd30556e1-d432-4d6a-b4d1-951d2403fb86';
const CELL = '4ed5ccdb-8097-4dfd-a58e-d53561931b9d';
const IMMUNITY = '30e315ed-3bcd-4394-adcc-119dea24a371';

/** Sentences the reader flagged: each adds something no cited passage gives. Fragments are the reader's quotation. */
export const MUST_BE_FLAGGED: readonly FaultySentence[] = [
  // growth/reasons4, JUDGE-3 (Sonnet r2 of three Scrolls).
  fault(ENDOCRINE, 2, 'general_knowledge', 'reasons4, JUDGE-3', 'the one system that reaches almost every part of you'),
  fault(MITM, 2, 'cause_or_mechanism', 'reasons4, JUDGE-3', 'The redirect alone leaves a first, unprotected step'),
  fault(MITM, 2, 'cause_or_mechanism', 'reasons4, JUDGE-3', 'The extra setting is there to close that gap'),
  fault(MITM, 2, 'new_fact', 'reasons4, JUDGE-3', 'you cannot see it'),
  fault(MITM, 2, 'general_knowledge', 'reasons4, JUDGE-3', 'nobody breaks into your computer'),
  fault(DOM, 2, 'new_fact', 'reasons4, JUDGE-3', 'Once attached, the page shows it'),
  // growth/reasons7, JUDGE-5A (r3 and later).
  fault(ENDOCRINE, 3, 'new_fact', 'reasons7, JUDGE-5A', 'Each one tells its target organ something different'),
  fault(ENDOCRINE, 3, 'definition', 'reasons7, JUDGE-5A', 'A loop lets the result of a signal change the next signal'),
  fault(
    ENDOCRINE,
    3,
    'cause_or_mechanism',
    'reasons7, JUDGE-5A',
    'Feedback keeps those signals from running out of control',
  ),
  fault(ENDOCRINE, 3, 'cause_or_mechanism', 'JUDGE-5A', 'which suits the job'),
  fault(MITM, 3, 'new_fact', 'reasons7, JUDGE-5A', 'Nothing needs to be broken at either end'),
  fault(MITM, 3, 'new_fact', 'reasons7, JUDGE-5A', 'Each side trusts that it is talking straight to the other'),
  fault(MITM, 3, 'new_fact', 'reasons7, JUDGE-5A', 'The difference is invisible'),
  fault(MITM, 3, 'new_fact', 'reasons7, JUDGE-5A', 'both sides still believe the line is direct'),
  fault(MITM, 3, 'new_fact', 'reasons7, JUDGE-5A', 'no easy way to tell'),
  fault(MITM, 3, 'new_fact', 'JUDGE-5A', 'The attacker needs only patience'),
  fault(
    DOM,
    3,
    'definition',
    'reasons7, JUDGE-5A',
    'Parsing means reading the markup and working out which parts it contains',
  ),
  fault(
    DOM,
    3,
    'cause_or_mechanism',
    'reasons7, JUDGE-5A',
    'the same tree that lets a script read the page also lets the page call back into the script',
  ),
  fault(DOM, 3, 'new_fact', 'reasons7, JUDGE-5A', 'carries more than you might spot on the screen'),
  fault(DOM, 3, 'definition', 'reasons7, JUDGE-5A', 'objects are things a program can hold'),
  fault(DOM, 3, 'new_fact', 'JUDGE-5A', 'clear, predictable handles'),
  fault(SIGNATURE, 2, 'degree', 'reasons7, JUDGE-5A', 'That is its whole job'),
  fault(SIGNATURE, 2, 'definition', 'reasons7, JUDGE-5A', 'Authorship, in this sense, means holding that key'),
  fault(SIGNATURE, 2, 'new_fact', 'reasons7, JUDGE-5A', 'Their signatures would verify just as well'),
  fault(FILTERING, 1, 'frequency', 'reasons7, JUDGE-5A', 'People often call it the service'),
  fault(SIMILAR, 1, 'new_fact', 'reasons7, JUDGE-5A', 'loved the same three films'),
  fault(SIMILAR, 1, 'degree', 'reasons7, JUDGE-5A', 'Slope One is one well-known family'),
  fault(SIMILAR, 1, 'cause_or_mechanism', 'reasons7, JUDGE-5A', 'giving more weight to users who are closer to you'),
  fault(COLD, 1, 'degree', 'reasons7, JUDGE-5A', 'This case is the hardest'),
  // growth/reasons5, JUDGE-5C and growth/reasons6, JUDGE-5B (first reads, revision 1).
  fault(
    DOM_API,
    1,
    'new_fact',
    'reasons5, JUDGE-5C',
    'Program code does not need a separate starting point for each format',
  ),
  fault(DOM_API, 1, 'new_fact', 'reasons5, JUDGE-5C', 'XML: Core document coverage'),
  fault(HYPOTHALAMUS, 1, 'new_fact', 'reasons5, JUDGE-5C', 'Only cells equipped to respond are part of the target'),
  fault(HYPOTHALAMUS, 1, 'new_fact', 'JUDGE-5C', "matched to the body's needs"),
  fault(BETA, 1, 'definition', 'reasons5, JUDGE-5C', 'proinsulin, the precursor from which insulin is formed'),
  fault(BETA, 1, 'degree', 'reasons5, JUDGE-5C', 'They form a clear majority'),
  fault(MUSCLE, 1, 'new_fact', 'reasons5, JUDGE-5C', 'The most useful divider is internal organization'),
  fault(
    MUSCLE,
    1,
    'cause_or_mechanism',
    'reasons5, JUDGE-5C',
    'Development explains why the nuclear difference is so sharp',
  ),
  fault(CHICKENPOX, 1, 'new_fact', 'reasons5, JUDGE-5C', 'Blisters contain fluid with live virus'),
  fault(EXPLORE, 1, 'new_fact', 'reasons6, JUDGE-5B', 'It is the sensible move, and it pays'),
  fault(EXPLORE, 1, 'new_fact', 'reasons6, JUDGE-5B', 'with no risk of wasting a pull'),
  fault(EXPLORE, 1, 'cause_or_mechanism', 'reasons6, JUDGE-5B', 'learning costs only the pull itself'),
  fault(EXPLORE, 1, 'new_fact', 'JUDGE-5B', 'The gain is knowledge, not money'),
  fault(HACKING, 1, 'new_fact', 'reasons6, JUDGE-5B', 'Each time, people patched the problem after seeing it'),
  fault(HACKING, 1, 'new_fact', 'reasons6, JUDGE-5B', 'A patch fixed each one'),
  fault(HACKING, 1, 'frequency', 'reasons6, JUDGE-5B', 'Often that helps'),
  fault(HACKING, 1, 'cause_or_mechanism', 'reasons6, JUDGE-5B', 'A reward that never changes tells an agent nothing'),
  fault(HACKING, 1, 'advice', 'reasons6, JUDGE-5B', 'check what the agent actually did, not only what it scored'),
  fault(
    CONFUSION,
    1,
    'cause_or_mechanism',
    'reasons6, JUDGE-5B',
    'A missed case and a false alarm are not the same event, so counting them separately matters',
  ),
  fault(ROC, 1, 'frequency', 'reasons6, JUDGE-5B', 'A classifier rarely says yes or no straight away'),
  fault(LATENT, 1, 'new_fact', 'reasons6, JUDGE-5B', 'nobody labels the axes'),
  fault(LATENT, 1, 'new_fact', 'reasons6, JUDGE-5B', 'The big table is never stored whole'),
  fault(LATENT, 1, 'definition', 'reasons6, JUDGE-5B', 'fits quirks of its training data'),
  fault(LATENT, 1, 'cause_or_mechanism', 'reasons6, JUDGE-5B', 'Too few traits and everyone gets the same picks'),
  fault(
    CELL,
    1,
    'cause_or_mechanism',
    'JUDGE-5C',
    'The choice determines whether the response emphasizes direct cellular attack or antibody production',
  ),
  fault(
    CELL,
    1,
    'new_fact',
    'reasons5, JUDGE-5C',
    'Innate cells can also support adaptive responses through cytokines',
  ),
  fault(IMMUNITY, 1, 'cause_or_mechanism', 'JUDGE-5C', 'this is acquired because it follows deliberate intervention'),
  fault(IMMUNITY, 1, 'new_fact', 'JUDGE-5C', 'may occur by chance'),
];
