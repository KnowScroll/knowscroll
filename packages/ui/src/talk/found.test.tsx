import { View } from 'react-native';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { talkThemes, universe } from '@knowscroll/design-tokens';
import { renderOn } from '../test-support/render';
import { FootPill, FoundGroup, FoundRow, FoundText, type FoundRowProps } from './found';
import { TalkRow } from './talk-row';
import { TalkThemeProvider } from './talk-theme';

const pieces = [
  { text: 'spring ', found: false },
  { text: 'tide', found: true },
  { text: 's next', found: false },
];
const onPress = jest.fn();
const row = (patch: Partial<FoundRowProps> = {}) => (
  <FoundRow
    label="You, with Ravi Menon, Today: spring tides next"
    href="/conversations/1"
    onPress={onPress}
    leading={<View testID="face" />}
    who="You"
    where="with Ravi Menon"
    day="Today"
    pieces={pieces}
    testID="hit"
    {...patch}
  />
);

beforeEach(() => onPress.mockReset());

describe('what a search found', () => {
  it('marks the words, and is one text', async () => {
    await renderOn(<FoundText variant="rowLine" color="#FFFFFF" pieces={pieces} />);
    expect(screen.getByText('spring tides next')).toBeOnTheScreen();
    const marks = screen.getAllByTestId('found-words');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('tide');
    // Ink on yellow in both looks.
    expect(marks[0]).toHaveStyle({ backgroundColor: universe.focus, color: universe.ink });
  });

  it('is a link that says who wrote it, where, when and the words', async () => {
    await renderOn(row());
    const link = screen.getByRole('link', { name: 'You, with Ravi Menon, Today: spring tides next' });
    for (const words of ['You', 'with Ravi Menon', 'Today', 'spring tides next'])
      expect(within(link).getByText(words)).toBeOnTheScreen();
    expect(within(link).getByTestId('face')).toBeOnTheScreen();
    await fireEvent.press(link);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows at most two lines of a message', async () => {
    await renderOn(row());
    expect(screen.getByText('spring tides next')).toHaveProp('numberOfLines', 2);
  });

  it('is tinted while its message is open beside the results', async () => {
    const view = await renderOn(row({ current: true }));
    expect(screen.getByTestId('hit')).toHaveStyle({ backgroundColor: talkThemes.sky.group.selected });
    await view.unmount();
    await renderOn(row());
    expect(screen.getByTestId('hit')).not.toHaveStyle({ backgroundColor: talkThemes.sky.group.selected });
  });

  it('stands in a list under a heading, with how many there are', async () => {
    await renderOn(<FoundGroup label="Messages" count="30+" rows={[{ key: '1', row: row() }]} />);
    expect(screen.getByRole('header', { name: 'Messages' })).toBeOnTheScreen();
    expect(screen.getByText('30+')).toBeOnTheScreen();
    expect(screen.getByLabelText('Messages')).toBeOnTheScreen();
  });

  it('draws nothing for a kind that has nothing', async () => {
    await renderOn(<FoundGroup label="Messages" count="0" rows={[]} />);
    expect(screen.queryByText('Messages')).toBeNull();
  });

  it('marks the words in the name of a chat too', async () => {
    await renderOn(
      <TalkRow
        label="Moon & tides"
        href="/threads/1"
        onPress={onPress}
        leading={<View />}
        name="Moon & tides"
        found={[
          { text: 'Moon & ', found: false },
          { text: 'tide', found: true },
          { text: 's', found: false },
        ]}
        line="Thread · 3 people"
        testID="row"
      />,
    );
    expect(screen.getByText('Moon & tides')).toBeOnTheScreen();
    expect(screen.getByTestId('found-words')).toHaveTextContent('tide');
  });
});

describe('the way back to the newest message', () => {
  it.each(['sky', 'daylight'] as const)('is a dark button with light words (%s)', async (name) => {
    await renderOn(
      <TalkThemeProvider name={name}>
        <FootPill icon="chevronDown" label="Back to latest" onPress={onPress} testID="back-to-latest" />
      </TalkThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Back to latest' });
    expect(button).toHaveStyle({ backgroundColor: universe.ink });
    expect(screen.getByText('Back to latest')).toHaveStyle({ color: universe.paper });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
