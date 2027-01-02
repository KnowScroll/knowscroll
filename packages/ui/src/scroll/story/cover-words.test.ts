import { titleEndsAt } from './cover-words';
import { frameOf } from './frame';

const phone = frameOf(360, 692);
const cover = (title: string, dek: string) => ({ title, dek, foot: '2 min' });
const long = cover(
  'The crown for two countries',
  'In 1905 a king said no to Norway, twice. He had an army. So did Norway, and nobody knew which would march first.',
);

describe('where the words of a cover end', () => {
  it('is higher above the ground for few words than for many', () => {
    const [few, many] = [titleEndsAt(cover('Oil', 'It came up.'), phone, 1), titleEndsAt(long, phone, 1)];
    expect(few).toBeGreaterThan(many ?? Infinity);
    // The tallest thing of a scene reaches this high, and the words are set to stay over it.
    expect(many).toBeGreaterThan(280);
  });
  it('is nowhere over the picture on a wide screen, where they stand beside it', () => {
    expect(titleEndsAt(long, frameOf(1200, 800), 1)).toBeNull();
  });
});
