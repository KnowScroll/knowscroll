import { describe, expect, it } from 'vitest';
import { mapParagraphs, type CitingPart } from './paragraph-map.js';

const OPENING = 'The Liverpool and Manchester Railway opened on 15 September 1830 before a great crowd.';
const RIDERS = 'In its first full year the line carried 460,000 passengers between the two towns.';
const part = (id: string, text: string, ...passages: string[]): CitingPart => ({ id, text, passages });

describe('where an old paragraph is told now', () => {
  const later = [
    part('p1', 'Nobody had asked for a railway.'),
    part('p2', 'The line opens in September 1830, and a crowd comes to look.', OPENING),
    part('p3', 'In a year it carries 460,000 people.', RIDERS),
  ];

  it('is the paragraph that rests on the same passage and keeps enough of its words', () => {
    const earlier = [
      part('b1', 'On 15 September 1830 the railway opened, and a great crowd watched.', OPENING),
      part('b2', 'The first year brought 460,000 passengers, far more people than anyone had planned for.', RIDERS),
    ];
    expect(mapParagraphs(earlier, later)).toEqual({ b1: 'p2', b2: 'p3' });
  });

  it('is none when the passage is the same and the matter is not', () => {
    expect(mapParagraphs([part('b1', 'Steam engines need water, coal and patience.', OPENING)], later)).toEqual({
      b1: null,
    });
  });

  it('is none when the words are alike and rest on nothing in common', () => {
    expect(
      mapParagraphs([part('b1', 'The line opens in September 1830.', 'Another source altogether, about it.')], later),
    ).toEqual({ b1: null });
  });

  it('is the paragraph with the same words, whatever it cites and whatever its id is', () => {
    expect(mapParagraphs([part('b9', 'Nobody had asked  for a railway.')], later)).toEqual({ b9: 'p1' });
  });

  it('finds a passage that was cut shorter when it was cited again', () => {
    const cut = part('b1', 'The railway opened in September 1830.', OPENING.slice(0, 60));
    expect(mapParagraphs([cut], later)).toEqual({ b1: 'p2' });
  });
});
