import { describe, expect, it } from 'vitest';
import { beginsWithDate, datesIn, listedByDate } from './story-dates.js';

describe('the dates in a story', () => {
  it.each([
    ['On 26 December 1900, at noon, the ship came.', ['26 December 1900']],
    ['On or about January 7, 2006, a trip went for a truck.', ['January 7, 2006']],
    ['He left in May and came back in June 1859.', ['May', 'June 1859']],
    ['In 55 BC they landed, and in 1905 nobody did.', ['55 BC', '1905']],
    ['It may rain. May he rest. They march on.', []],
    ['He paid $1,500 for 1905 bolts of 1.2005 grams, and sold 1500 pigs.', []],
    ['In 1905 ships came. The mill of 1905 was full.', ['1905', '1905']],
    ['Between 1835 and 1837 he built it, in the war of 1914–1918 it was lost.', ['1835 and 1837', '1914–1918']],
    ['In the 1880s, in mid-1905 and on a July morning.', ['1880s', '1905', 'July morning']],
    ['Two hundred men came in the winter.', []],
  ])('finds them in "%s"', (text, dates) => {
    expect(datesIn(text)).toEqual(dates);
  });

  it.each([
    ['In September, in California, the stove went for a generator.', true],
    ['But by the end of October half the page was gone.', false],
    ['By the end of October half the page was gone.', true],
    ['But in 1858 Singer made a deal.', false],
    ['Hunt died in June 1859.', false],
    ['1905 began with snow.', true],
    ['In the 1880s nobody asked.', true],
    ['In mid-1905 the ministers left.', true],
    ['On a July morning he went out.', true],
    ['On Christmas Day the boat was late.', true],
    ['On the west landing the railing was bent.', false],
  ])('knows whether "%s" begins with one', (text, begins) => {
    expect(beginsWithDate(text)).toBe(begins);
  });

  it('names the third in a row, and lets two stand', () => {
    const [dated, plain] = ['In May he left.', 'He walked.'];
    expect(listedByDate([dated, dated, plain, dated])).toEqual([]);
    expect(listedByDate([plain, dated, dated, dated, dated])).toEqual([3]);
  });
});
