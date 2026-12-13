import { describe, expect, it, vi } from 'vitest';
import type { LibraryPassageSource } from '../../../content/public.js';
import {
  GROUND_MAX_PASSAGES,
  GROUND_MAX_PER_ASSET,
  GROUND_PASSAGE_CHARS,
} from '../../domain/residents/answer-support.js';
import { KEPT_OUT_MESSAGE, KEPT_OUT_TOPIC } from '../../domain/membership.js';
import { chooseGround, groundAskOf, makeReadGround, windowOf, type GroundAsk } from './answer-ground.js';

/** CI fixtures: invented Scroll text about an invented moon, never library text. */
const source = (assetId: string, title: string, ...blocks: string[]): LibraryPassageSource => ({
  assetId,
  assetRevision: 1,
  title,
  summary: '',
  blocks: blocks.map((text, index) => ({ blockId: `s${String(index + 1)}`, text })),
});

const DRIFT =
  'The moon of Veld drifts away from its planet by about 3.8 centimetres every year. Scientists measure the drift with lasers bounced off mirrors left on the surface.';
const TIDES =
  'Ocean tides rise and fall because the moon pulls on the water. There are two bulges, one facing the moon and one on the far side.';
const KETTLE = 'A kettle boils water when the heater is on.';
const QUESTION = 'How do scientists know the moon is slowly drifting away from the planet?';
/** An ask of these words alone, with no talk around them. */
const plain = (focus: string): GroundAsk => ({ focus, context: '' });

describe('the words a question is matched against', () => {
  const messages = [
    { speaker: 'Member 1', text: 'First message.' },
    { speaker: 'Member 2', text: 'Second message.' },
    { speaker: 'Member 1', text: QUESTION },
    { speaker: 'Member 2', text: 'Later message.' },
  ];

  it('matches the message being answered, and keeps the two before it and the titles as its context', () => {
    expect(
      groundAskOf({
        discussionTitle: 'Moon drift',
        content: { title: 'A Scroll title', summary: undefined },
        messages,
        focus: 3,
      }),
    ).toEqual({
      focus: QUESTION,
      context: ['Moon drift', 'A Scroll title', 'First message.', 'Second message.'].join('\n'),
    });
  });

  it('matches the newest message when the ask points at none, with the two before it as its context', () => {
    expect(groundAskOf({ discussionTitle: undefined, content: undefined, messages })).toEqual({
      focus: 'Later message.',
      context: ['Second message.', QUESTION].join('\n'),
    });
  });

  it('leaves out what keep-out replaced, which says nothing about a subject', () => {
    expect(
      groundAskOf({
        discussionTitle: KEPT_OUT_TOPIC,
        content: undefined,
        messages: [
          { speaker: 'Member 1', text: KEPT_OUT_MESSAGE },
          { speaker: 'Member 2', text: QUESTION },
        ],
        focus: 2,
      }),
    ).toEqual({ focus: QUESTION, context: '' });
  });

  it('matches the talk before when the message being answered is one keep-out replaced', () => {
    expect(
      groundAskOf({
        discussionTitle: undefined,
        content: undefined,
        messages: [
          { speaker: 'Member 1', text: QUESTION },
          { speaker: 'Member 2', text: KEPT_OUT_MESSAGE },
        ],
        focus: 2,
      }),
    ).toEqual({ focus: '', context: QUESTION });
  });

  it('has nothing of the messages to match when the focus points past the last one', () => {
    expect(groundAskOf({ discussionTitle: undefined, content: undefined, messages, focus: 9 })).toEqual({
      focus: '',
      context: '',
    });
  });

  it('has nothing to match in a discussion with no message', () => {
    expect(groundAskOf({ discussionTitle: undefined, content: undefined, messages: [] })).toEqual({
      focus: '',
      context: '',
    });
  });
});

describe('the stretch of a stop a question is shown', () => {
  it('keeps a stop that fits whole', () => {
    expect(windowOf(DRIFT, QUESTION)).toBe(DRIFT);
  });

  it('takes consecutive sentences of a long stop around the one that fits the question best, within the limit', () => {
    const filler = Array.from(
      { length: 12 },
      (_, index) => `Sentence number ${String(index + 1)} says nothing of interest here at all.`,
    );
    const stop = [...filler, 'Scientists measure the drift of the moon with lasers.', ...filler].join(' ');
    expect(stop.length).toBeGreaterThan(GROUND_PASSAGE_CHARS);
    const window = windowOf(stop, QUESTION);
    expect(window.length).toBeLessThanOrEqual(GROUND_PASSAGE_CHARS);
    expect(window).toContain('Scientists measure the drift of the moon with lasers.');
    // The words are the stop's own, in order: a quote of them is in the stop.
    expect(stop).toContain(window);
  });
});

describe('the stretch of a long stop, when two sentences hold the same words of the question', () => {
  it('is the one around the sentence that also holds words of the talk before it', () => {
    const filler = Array.from(
      { length: 16 },
      (_, index) => `Line ${String(index + 1)} of the filler says nothing at all.`,
    );
    const stop = [...filler, 'A laser is very bright.', ...filler, 'A laser reaches the moon mirror.', ...filler].join(
      ' ',
    );
    expect(stop.length).toBeGreaterThan(2 * GROUND_PASSAGE_CHARS);
    expect(windowOf(stop, 'Tell me about the laser', 'How fast does the moon drift?')).toContain(
      'A laser reaches the moon',
    );
    expect(windowOf(stop, 'Tell me about the laser')).toContain('A laser is very bright.');
  });
});

describe('the passages chosen for a question (D-301)', () => {
  const library = [
    source('00000000-0000-4000-8000-00000000000a', 'Tides', TIDES),
    source('00000000-0000-4000-8000-00000000000b', 'Drift', DRIFT),
    source('00000000-0000-4000-8000-00000000000c', 'Kettles', KETTLE),
  ];

  it('offers the passage that fits the question, under the handle e1, and not a passage about something else', () => {
    const chosen = chooseGround(library, plain(QUESTION));
    expect(chosen).toEqual([
      {
        handle: 'e1',
        assetId: '00000000-0000-4000-8000-00000000000b',
        assetRevision: 1,
        blockId: 's1',
        text: DRIFT,
      },
    ]);
  });

  it('does not offer a passage that shares one word with the question', () => {
    // The tides passage shares only "moon" with the question, which is not enough to be about it.
    expect(chooseGround([library[0]!], plain(QUESTION))).toEqual([]);
  });

  it('offers nothing when the question has no key word', () => {
    expect(chooseGround(library, plain('Why? Is it so?'))).toEqual([]);
    expect(chooseGround(library, plain(''))).toEqual([]);
  });

  it('puts the best fit first, and breaks a tie by the library’s own order', () => {
    const near = 'Scientists know the moon is slowly drifting away from the planet because lasers show it.';
    const first = source('00000000-0000-4000-8000-0000000000a1', 'A', DRIFT);
    const second = source('00000000-0000-4000-8000-0000000000a2', 'B', near);
    const chosen = chooseGround([first, second], plain(QUESTION));
    expect(chosen.map((passage) => [passage.handle, passage.assetId])).toEqual([
      ['e1', second.assetId],
      ['e2', first.assetId],
    ]);
    // The same library and the same words choose the same passages, which a redelivered job relies on.
    expect(chooseGround([first, second], plain(QUESTION))).toEqual(chosen);
    // Two stops that fit the same: the library's order decides.
    const twin = source('00000000-0000-4000-8000-0000000000a3', 'C', DRIFT);
    expect(chooseGround([twin, first], plain(QUESTION)).map((passage) => passage.assetId)).toEqual([
      twin.assetId,
      first.assetId,
    ]);
  });

  it('takes no more than two stops of one Scroll and no more than four in all', () => {
    const long = source('00000000-0000-4000-8000-0000000000b1', 'One long Scroll', DRIFT, DRIFT, DRIFT, DRIFT);
    expect(chooseGround([long], plain(QUESTION))).toHaveLength(GROUND_MAX_PER_ASSET);
    const many = Array.from({ length: 7 }, (_, index) =>
      source(`00000000-0000-4000-8000-0000000000c${String(index)}`, `Scroll ${String(index)}`, DRIFT),
    );
    const chosen = chooseGround(many, plain(QUESTION));
    expect(chosen).toHaveLength(GROUND_MAX_PASSAGES);
    expect(chosen.map((passage) => passage.handle)).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(chosen.map((passage) => passage.assetId)).toEqual(many.slice(0, 4).map((scroll) => scroll.assetId));
  });
});

describe('what the passages are matched to (#1009)', () => {
  const id = (n: number) => `00000000-0000-4000-8000-0000000000d${String(n)}`;

  it('matches the question being answered: the talk before it cannot push out the passage on the question', () => {
    const measured = source(
      id(1),
      'Measuring',
      'Scientists measure how fast the moon drifts away with lasers and mirrors.',
    );
    const tidal = source(id(2), 'Tidal pull', 'Scientists say the moon pulls the ocean water into two tidal bulges.');
    const ask = {
      focus: 'How do scientists measure how fast the moon drifts away?',
      // Earlier talk about tides shares many words with the second passage, and none with the question.
      context: 'Ocean tides rise and fall.\nThe water bulges twice a day, tidal bulges on the ocean.',
    };
    expect(chooseGround([tidal, measured], ask).map((passage) => passage.assetId)).toEqual([id(1), id(2)]);
  });

  it('never lets the talk before a question outweigh one more word of the question, however much of it a stop holds', () => {
    const talk = source(
      id(15),
      'Tides',
      'Scientists say ocean tides, water bulges and gravity pulls come twice daily in each orbit.',
    );
    const onQuestion = source(id(16), 'Drift', 'Lunar drift is tiny each year.');
    const ask = {
      focus: 'How do scientists measure lunar drift?',
      context: 'Ocean tides, water bulges, gravity pulls twice daily, orbit.',
    };
    // The first stop holds one word of the question and nine of the talk; the second holds two words of the question.
    expect(chooseGround([talk, onQuestion], ask).map((passage) => passage.assetId)).toEqual([id(16), id(15)]);
  });

  it('weighs a word that few passages use above a word that nearly all of them use', () => {
    const common = 'Every page of the web travels as packets.';
    const browser = source(id(3), 'Tabs', 'The web browser keeps each tab in its own process.');
    const address = source(id(4), 'Names', 'The web address is turned into a number by a name server.');
    const filler = [5, 6].map((n) =>
      source(id(n), `Filler ${String(n)}`, `${common} Tabs come later.`, 'A browser shows it.'),
    );
    // "web" is in nearly every stop and "browser" in three; "address" is in one, so the stop that holds it fits best.
    const chosen = chooseGround([browser, ...filler, address], plain('How does my browser find the web address?'));
    expect(chosen[0]?.assetId).toBe(id(4));
  });

  it('counts a word of the question that the Scroll’s title holds and the passage does not', () => {
    const titled = source(id(7), 'Why the moon drifts', 'Scientists measure the distance to the moon with lasers.');
    const untitled = source(id(8), 'Lasers', 'Scientists measure the distance to the moon with lasers.');
    const chosen = chooseGround([untitled, titled], plain('Do scientists know why the moon drifts?'));
    expect(chosen.map((passage) => passage.assetId)).toEqual([id(7), id(8)]);
  });

  it('reads a question with no key word ("Why?") as the talk before it', () => {
    const library = [source(id(9), 'Drift', DRIFT), source(id(10), 'Kettles', KETTLE)];
    expect(chooseGround(library, { focus: 'Why?', context: QUESTION }).map((passage) => passage.assetId)).toEqual([
      id(9),
    ]);
    expect(chooseGround(library, { focus: 'Why?', context: '' })).toEqual([]);
  });

  it('matches a follow-up that names one thing ("the laser part") with the question before it', () => {
    const library = [
      source(id(11), 'Drift', DRIFT),
      source(id(12), 'Lasers at home', 'A laser pointer is a toy, not a tool.'),
    ];
    // The drift passage holds "lasers" from the follow-up and the question's words; the toy passage holds only "laser".
    expect(
      chooseGround(library, { focus: 'I’m curious about the laser part', context: QUESTION }).map(
        (passage) => passage.assetId,
      ),
    ).toEqual([id(11)]);
  });

  it('puts first, of two stops that hold the follow-up’s word, the one that holds more of the question before it', () => {
    const toy = source(id(17), 'Lasers at home', 'A laser pointer can light up the moon on a clear night.');
    const drift = source(id(18), 'Drift', DRIFT);
    const ask = { focus: 'I’m curious about the laser part', context: QUESTION };
    expect(chooseGround([toy, drift], ask).map((passage) => passage.assetId)).toEqual([id(18), id(17)]);
  });

  it('offers no passage that holds only the talk before the question and none of the question’s words', () => {
    const tides = source(id(13), 'Tides', TIDES);
    const ask = {
      focus: 'What makes a kettle boil?',
      context: 'Ocean tides rise and fall because the moon pulls on the water.',
    };
    expect(chooseGround([tides, source(id(14), 'Kettles', KETTLE)], ask).map((passage) => passage.assetId)).toEqual([
      id(14),
    ]);
  });
});

describe('the ground reader', () => {
  it('reads the topic’s Scrolls and chooses from them, and reads nothing for words with no subject', async () => {
    const read = vi.fn(() => Promise.resolve([source('00000000-0000-4000-8000-00000000000b', 'Drift', DRIFT)]));
    const readGround = makeReadGround(read);
    const topic = { kind: 'system', id: 'a-system' } as const;
    expect(await readGround(topic, { focus: '   ', context: ' ' })).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    expect(await readGround(topic, plain(QUESTION))).toHaveLength(1);
    expect(read).toHaveBeenCalledWith(topic, 100);
  });
});
