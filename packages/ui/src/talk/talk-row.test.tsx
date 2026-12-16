import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { talkThemes, universe } from '@knowscroll/design-tokens';
import { renderOn } from '../test-support/render';
import { TalkThemeProvider } from './talk-theme';
import { TalkGroup, TalkRow, type TalkRowProps } from './talk-row';

const onPress = jest.fn();
const row = (patch: Partial<TalkRowProps> = {}) => (
  <TalkRow
    label="Ravi Menon, unread, Did you see the second part?, 12:30"
    href="/conversations/1"
    leading={<View testID="face" />}
    name="Ravi Menon"
    line="Did you see the second part?"
    time="12:30"
    onPress={onPress}
    testID="row"
    {...patch}
  />
);
const mark = (name: string) => screen.queryByTestId(`row-${name}`, { includeHiddenElements: true });

describe('a row of Talk', () => {
  it('is one link with everything in its name, and shows the face, the name, the line and the time', async () => {
    await renderOn(row());
    const link = screen.getByRole('link', { name: 'Ravi Menon, unread, Did you see the second part?, 12:30' });
    await fireEvent.press(link);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('face')).toBeOnTheScreen();
    for (const words of ['Ravi Menon', 'Did you see the second part?', '12:30'])
      expect(screen.getByText(words)).toBeOnTheScreen();
  });

  it('says the last words in full ink while they are unread, and quietly once they are read', async () => {
    const view = await renderOn(row({ unread: true }));
    expect(mark('dot')).not.toBeNull();
    expect(screen.getByText('Did you see the second part?')).toHaveStyle({ color: talkThemes.sky.text });
    await view.unmount();
    await renderOn(row());
    expect(mark('dot')).toBeNull();
    expect(screen.getByText('Did you see the second part?')).toHaveStyle({ color: talkThemes.sky.textQuiet });
  });

  it('shows a count in orange, mentions of you in yellow, and a bell that is off', async () => {
    await renderOn(row({ count: '4', mentions: '@ 3', muted: true }));
    expect(mark('count')).toHaveTextContent('4');
    expect(mark('count')).toHaveStyle({ backgroundColor: universe.orange });
    expect(mark('mentions')).toHaveTextContent('@ 3');
    expect(mark('mentions')).toHaveStyle({ backgroundColor: universe.focus });
    expect(mark('muted')).not.toBeNull();
  });

  it('dims the face of a muted chat and keeps its words readable', async () => {
    await renderOn(<TalkThemeProvider name="daylight">{row({ muted: true })}</TalkThemeProvider>);
    expect(screen.getByTestId('row-face')).toHaveStyle({ opacity: 0.72 });
    expect(screen.getByText('Ravi Menon')).toHaveStyle({ color: talkThemes.daylight.textQuiet });
    expect(screen.getByText('Did you see the second part?')).toHaveStyle({ color: talkThemes.daylight.textQuiet });
    expect(screen.getByTestId('row-words')).not.toHaveStyle({ opacity: 0.72 });
  });

  it('keeps the words in a count or a mention while it leaves', async () => {
    function Reading() {
      const [read, setRead] = useState(false);
      return (
        <>
          {row(read ? {} : { count: '4', mentions: '@ 3' })}
          <Pressable testID="read" onPress={() => setRead(true)} />
        </>
      );
    }
    await renderOn(<Reading />);
    await fireEvent.press(screen.getByTestId('read'));
    expect(mark('count')).toHaveTextContent('4');
    expect(mark('mentions')).toHaveTextContent('@ 3');
    await waitFor(() => expect(mark('count')).toBeNull());
    expect(mark('mentions')).toBeNull();
  });

  it('has a tag beside the name, and no time where there is none to tell', async () => {
    await renderOn(row({ tag: 'Private', time: undefined }));
    expect(screen.getByText('Private')).toBeOnTheScreen();
    expect(screen.queryByText('12:30')).toBeNull();
  });

  it('is marked as the one that is open beside the list', async () => {
    await renderOn(row({ current: true }));
    expect(screen.getByRole('link')).toBeSelected();
    expect(screen.getByRole('link')).toHaveStyle({ backgroundColor: talkThemes.sky.group.selected });
  });
});

describe('a group of rows', () => {
  const group = (
    <TalkGroup
      label="People"
      rows={[
        { key: 'ravi', row: row() },
        { key: 'asha', row: row({ name: 'Asha Rao', testID: 'asha' }) },
      ]}
    />
  );

  it('has a heading and a list of its name, with a line between two rows and none after the last', async () => {
    await renderOn(group);
    expect(screen.getByRole('header', { name: 'People' })).toBeOnTheScreen();
    expect(screen.getByLabelText('People')).toHaveProp('role', 'list');
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getAllByTestId('talk-row-line', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('stands on the dark ground as it is, and on one white card in Daylight', async () => {
    const view = await renderOn(group);
    expect(screen.getByTestId('talk-group')).toHaveStyle({ backgroundColor: 'transparent' });
    await view.unmount();
    await renderOn(<TalkThemeProvider name="daylight">{group}</TalkThemeProvider>);
    expect(screen.getByTestId('talk-group')).toHaveStyle({ backgroundColor: 'rgba(255,255,255,0.82)' });
  });

  it('is nothing at all without rows', async () => {
    await renderOn(<TalkGroup label="Rooms" rows={[]} />);
    expect(screen.queryByText('Rooms')).toBeNull();
  });
});
