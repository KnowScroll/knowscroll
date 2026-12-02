import { fireEvent, render, screen } from '@testing-library/react-native';
import type { UniverseMapSession } from './universe-session';
import type { UniversePlace } from './universe-places';
import { SystemCard } from './universe-cards';

const place = { id: 'system-1', label: 'Tides' } as unknown as UniversePlace;
const sessionOf = () => {
  const focus = jest.fn(() => true);
  return { focus, session: { focus, select: jest.fn() } as unknown as UniverseMapSession };
};

describe('the card of a system picked on the far map', () => {
  it('calls it a star in the new look, and the way in "Open star"', async () => {
    const { focus, session } = sessionOf();
    await render(<SystemCard session={session} place={place} star />);
    expect(screen.getByText('A star')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open star' }));
    expect(focus).toHaveBeenCalledWith('system-1');
    expect(screen.queryByText('A system')).toBeNull();
  });

  it('says system as ever without it', async () => {
    await render(<SystemCard session={sessionOf().session} place={place} />);
    expect(screen.getByText('A system')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Open system' })).toBeOnTheScreen();
  });
});
