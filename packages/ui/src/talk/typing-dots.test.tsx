import { screen } from '@testing-library/react-native';
import { renderOn } from '../test-support/render';
import { TypingDots } from './typing-dots';

describe('the dots while a friend writes', () => {
  it('are one thing with one name, and not three', async () => {
    await renderOn(<TypingDots label="Ravi Menon is typing" testID="dots" />);
    expect(screen.getByRole('img', { name: 'Ravi Menon is typing' })).toBeOnTheScreen();
    expect(screen.getAllByTestId('typing-dot', { includeHiddenElements: true })).toHaveLength(3);
    expect(screen.queryByText(/typing/)).toBeNull();
  });
});
