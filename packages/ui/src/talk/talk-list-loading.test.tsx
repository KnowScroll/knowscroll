import { screen } from '@testing-library/react-native';
import { renderOn } from '../test-support/render';
import { TalkListLoading } from './talk-list-loading';

describe('Talk’s list while it is read', () => {
  it('keeps the headings in their places over rows without words, and says once what is going on', async () => {
    await renderOn(
      <TalkListLoading
        label="Loading your chats"
        groups={[
          { label: 'Threads', rows: 2 },
          { label: 'People', rows: 3 },
        ]}
      />,
    );
    expect(screen.getByLabelText('Loading your chats')).toBeBusy();
    expect(screen.getByText('Threads')).toBeOnTheScreen();
    expect(screen.getByText('People')).toBeOnTheScreen();
    expect(screen.getAllByTestId('talk-row-loading')).toHaveLength(5);
  });
});
