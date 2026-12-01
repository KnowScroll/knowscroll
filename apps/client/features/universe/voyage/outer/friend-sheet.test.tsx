import { fireEvent, render, screen } from '@testing-library/react-native';
import { FRIEND_KICKER, FriendSheet } from './friend-sheet';

describe('a friend’s card at the outer stop', () => {
  it('is a dialog that names the friend, with Visit and Close', async () => {
    const onVisit = jest.fn();
    const onClose = jest.fn();
    await render(<FriendSheet name="Ravi" onVisit={onVisit} onClose={onClose} />);
    expect(screen.getByTestId('outer-friend-sheet')).toHaveProp('role', 'dialog');
    expect(screen.getByTestId('outer-friend-sheet')).toHaveProp('accessibilityLabel', 'Another universe, Ravi');
    expect(screen.getByText(FRIEND_KICKER)).toBeOnTheScreen();
    expect(screen.getByTestId('outer-friend-name')).toHaveTextContent('Ravi');
    // No count and no claim about what the friend shares: the roster does not say.
    expect(screen.queryByText(/share/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Visit' }));
    expect(onVisit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onVisit).toHaveBeenCalledTimes(1);
  });
});
