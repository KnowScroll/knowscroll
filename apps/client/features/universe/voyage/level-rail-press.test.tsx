import { render, screen } from '@testing-library/react-native';
import { LevelRail } from './level-rail';
import type { RailStop } from './rail-stops';

const STOPS: readonly RailStop[] = [
  { stop: 'universe', name: 'Universe', current: false },
  { stop: 'star', name: 'Star', current: true },
  { stop: 'planet', name: 'Planet', current: false },
];

describe('the level rail’s press areas (#932)', () => {
  it('reaches 48 px every way from a stop drawn 44, without drawing any larger', async () => {
    await render(<LevelRail stops={STOPS} height={800} desktop={false} onGo={() => undefined} />);
    for (const name of ['Go to Universe', 'Go to Star', 'Go to Planet']) {
      const stop = screen.getByRole('button', { name });
      expect(stop).toHaveProp('hitSlop', { top: 2, bottom: 2, left: 2, right: 2 });
      expect(stop).toHaveStyle({ height: 44, minWidth: 44 });
    }
  });
});
