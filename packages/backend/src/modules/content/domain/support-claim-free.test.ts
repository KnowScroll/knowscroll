import { describe, expect, it } from 'vitest';
import { Picture, PictureState, describePicture } from '@knowscroll/scroll-model';
import { splitSentences } from './ask-support.js';
import type { LibraryField } from './library-support.js';
import { claimFreeGround, isSignpost, pictureOwnWords, plainWordsOf } from './support-claim-free.js';

/** Labelled CI fixtures: invented sentences, and sentences of the Scrolls careful readers read (D-484a), never provider output. */

const at = (field: LibraryField, text: string, ownWords?: ReadonlySet<string>) =>
  claimFreeGround({ field, text }, ownWords);

describe('a title claims nothing (rule: part)', () => {
  it.each(['title', 'dek', 'heading', 'aside-title'] as const)(
    'the %s is not asked about, whatever it says',
    (field) => {
      expect(at(field, 'Eight picks, five right: two ways to score a detector')).toBe('structure');
      expect(at(field, 'Two fractions from one table')).toBe('structure');
      expect(at(field, 'Why the Equator Barely Notices Earth’s Tilt')).toBe('structure');
    },
  );

  it('is not a rule for prose: a paragraph, a plainer restatement, an aside’s text, a quotation and the closing sum-up that say the same words are asked about', () => {
    for (const field of ['paragraph', 'simple', 'aside-text', 'line', 'caption'] as const)
      expect(at(field, 'Two fractions from one table')).toBeUndefined();
  });
});

describe('the words of a picture (rule: part and form)', () => {
  const ownWords = pictureOwnWords({
    title: 'The dog finder’s eight picks',
    caption: 'A two by two table drawn after the dog and cat example.',
  });

  it('are not asked about when they are the picture’s own title and caption, in any case and with or without the full stop', () => {
    expect(at('point', 'The dog finder’s eight picks.', ownWords)).toBe('structure');
    expect(at('point', "The dog finder's eight picks", ownWords)).toBe('structure');
    expect(at('point', 'A two by two table drawn after the dog and cat example.', ownWords)).toBe('structure');
    expect(plainWordsOf('A TWO by two table, drawn!')).toBe('a two by two table drawn');
    // A sentence that is not one of the two is not exempt on that ground.
    expect(at('point', 'Both ways take two steps, but they begin in different places.', ownWords)).toBeUndefined();
    expect(at('point', 'The dog finder’s eight picks.')).toBeUndefined();
  });

  it('are not asked about when code wrote them from the picture’s structure: what stands out, the order, the places', () => {
    for (const text of [
      'Standing out: Picked as dogs, Dogs, Not picked, Dogs.',
      'In order: Your browser; Attacker; Web server.',
      'In a ring, in order: Spring; Summer; and back to Spring.',
      'Around The Sun, in order: Spring; Summer.',
      'Places: Home, School.',
      'Bar chart.',
      'A sketch, not to scale.',
      'The table shows: Both choices.',
    ])
      expect(at('point', text)).toBe('structure');
  });

  it('are asked about when they carry what the writer says about the subject: a lit part’s note, a grid row, a chart value', () => {
    for (const text of [
      'Picked as dogs, Dogs: These are the true positives.',
      'Receives the traffic and replies, unaware of the extra stop.',
      'Smoke detector: Built for Recall: catch all real danger; Its cost Many false alarms.',
      'Earth: 147 million km.',
      'Links, each from the first to the second: A to B (heavy).',
    ])
      expect(at('point', text)).toBeUndefined();
  });

  it('follows the sentences describePicture writes: the scaffold of a flow, a cycle and a grid is exempt, the note and the cell words are not', () => {
    const flow = Picture.parse({
      id: 'water',
      kind: 'flow',
      title: 'How water reaches a tap',
      caption: 'A simplified route',
      steps: [
        { id: 'rain', label: 'Rain falls', note: 'It lands on hills.' },
        { id: 'reservoir', label: 'A reservoir fills' },
      ],
    });
    const grid = Picture.parse({
      id: 'choices',
      kind: 'grid',
      title: 'Choosing a route',
      columns: [{ id: 'fast', label: 'Fast' }],
      rows: [{ id: 'cheap', label: 'Cheap' }],
      cells: [{ id: 'cheap-fast', row: 'cheap', column: 'fast', text: 'Bus', note: 'Runs every ten minutes.' }],
    });
    const verdicts = (picture: Picture, state: object) => {
      const own = pictureOwnWords(picture);
      return splitSentences(describePicture(picture, PictureState.parse(state))).map(
        (text) => [text, at('point', text, own)] as const,
      );
    };
    expect(verdicts(flow, { lit: ['rain'] })).toEqual([
      ['How water reaches a tap.', 'structure'],
      ['Standing out: Rain falls.', 'structure'],
      ['It lands on hills.', undefined],
      ['In order: Rain falls; A reservoir fills.', 'structure'],
      ['A simplified route.', 'structure'],
    ]);
    expect(verdicts(grid, { lit: ['cheap-fast'] })).toEqual([
      ['Choosing a route.', 'structure'],
      ['Standing out: Cheap, Fast.', 'structure'],
      ['Runs every ten minutes.', undefined],
      ['Cheap: Fast Bus.', undefined],
    ]);
  });
});

describe('a signpost claims nothing (rule: form)', () => {
  it('is an imperative that points at the picture or the next step, with or without a figure it refers to', () => {
    for (const text of [
      'Check its work.',
      'Look at the eight picks.',
      'Now look at what it left alone.',
      'Now look at what it did not pick.',
      'Notice what changes between them.',
      'Start with the two parties.',
      'Compare the salivary glands.',
      'Tap a box to read what it means.',
      'See how the loop closes.',
      'Think of everything that exchange contains.',
      'Picture a cafe or an airport.',
    ])
      expect(at('paragraph', text), text).toBe('signpost');
  });

  it('is "Here is …" or "Let us …" with no figure', () => {
    expect(at('paragraph', 'Here is a small picture of how they work.')).toBe('signpost');
    expect(at('simple', 'Here’s why the tilt matters.')).toBe('signpost');
    expect(at('paragraph', 'Let us look at the case.')).toBe('signpost');
    expect(at('paragraph', 'Here are three cats.')).toBeUndefined();
  });

  it('is a plain admission of what the pages do not say', () => {
    expect(at('aside-text', 'The pages do not say why.')).toBe('signpost');
    expect(at('aside-text', 'The pages do not say why, but the Sun is overhead at the pole.')).toBeUndefined();
  });

  it('is only prose: a quotation, a picture’s words and the closing sum-up are never signposts', () => {
    expect(at('line', 'Look at the eight picks.')).toBeUndefined();
    expect(at('caption', 'Look at the eight picks.')).toBeUndefined();
    expect(at('point', 'Look at the eight picks.')).toBeUndefined();
  });

  it('never exempts a sentence that gives a reason, a condition, advice or a second clause', () => {
    for (const text of [
      'Look at it, because it is short.',
      'Check the key before you sign.',
      'Always check the key.',
      'You have to check what the agent actually did.',
      'Check that the lock is closed.',
      'Notice that precision is lower.',
      'Look at the picks, which are all dogs.',
      'Look at the picks: five are dogs.',
      'Look at the picks but not the cats.',
      'Start early and never stop.',
      'Compare them, then pick the better one.',
      'Never look at the sun.',
    ])
      expect(isSignpost(text), text).toBe(false);
  });

  it('never exempts a scene that carries a figure of its own, a long sentence or a question', () => {
    expect(isSignpost('Imagine a photograph with ten cats and twelve dogs.')).toBe(false);
    expect(isSignpost('Picture the nearest and farthest points of the orbit drawn to scale.')).toBe(false);
    expect(isSignpost('Look at the picks the program made and then at the cats it wrongly picked along the way.')).toBe(
      false,
    );
    expect(isSignpost('Do you see the pattern?')).toBe(false);
    expect(isSignpost('')).toBe(false);
  });

  it('never exempts a statement, however short', () => {
    for (const text of [
      'Nothing needs to be broken at either end.',
      'The difference is invisible.',
      'Recall looks at the real dogs.',
      'You need both.',
      'Distance was never the lever.',
      'That is its whole job.',
    ])
      expect(at('paragraph', text), text).toBeUndefined();
  });
});
