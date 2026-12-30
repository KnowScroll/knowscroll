import { createMotion } from './motion';
import { pageOf, scrolledAt } from './page';
import { sliderInput } from './slider-input';

const pair = { from: { label: '1801', words: '1801, 17%' }, to: { label: '1891', words: '1891, 54%' } };

it('moves the picture with the arrow keys for a reader who wants stills, who has no clock', () => {
  const motion = createMotion(300);
  const shape = { height: 692, unit: 360 / 412, beside: false, safeBottom: 0, peek: 0 };
  const page = pageOf([{ kind: 'told', height: 114, shares: true, card: 0 }], shape);
  motion.lay(page, shape, new Set([0]));
  motion.scrolled(scrolledAt(page, 1));
  motion.settle();
  const seen: number[] = [];
  motion.follow(({ share }) => seen.push(share));
  const { onKeyDown } = sliderInput(motion, pair) as { onKeyDown: (event: object) => void };
  const slider = document.createElement('div');
  for (const key of ['ArrowLeft', 'ArrowRight'])
    onKeyDown({ key, preventDefault: () => undefined, currentTarget: slider });
  expect(seen).toEqual([1, 0, 1]);
  expect(slider.getAttribute('aria-valuetext')).toBe('1891, 54%');
});
