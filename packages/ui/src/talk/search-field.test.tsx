import { useState } from 'react';
import { View } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { talkThemes } from '@knowscroll/design-tokens';
import { renderOn } from '../test-support/render';
import { SearchField, type SearchFieldProps } from './search-field';
import { TalkThemeProvider } from './talk-theme';

function Field({ start = '', ...props }: Partial<SearchFieldProps> & { readonly start?: string }) {
  const [typed, setTyped] = useState(start);
  return <SearchField label="Search names and messages" value={typed} onChange={setTyped} {...props} />;
}
const field = (name = 'Search names and messages') => screen.getByLabelText(name);

describe('the search field of Talk', () => {
  it('has its name in it until something is typed', async () => {
    await renderOn(<Field />);
    expect(field()).toHaveProp('placeholder', 'Search names and messages');
    await fireEvent.changeText(field(), 'tide');
    expect(field()).toHaveProp('value', 'tide');
  });

  it('is cleared with its ×, which is there once something is typed', async () => {
    await renderOn(<Field />);
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    await fireEvent.changeText(field(), 'tide');
    await fireEvent.press(screen.getByRole('button', { name: 'Clear' }));
    expect(field()).toHaveProp('value', '');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('closes with its × and with Escape where it stands in a list’s place', async () => {
    const onClose = jest.fn();
    await renderOn(<Field onClose={onClose} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close search' }));
    await fireEvent(field(), 'keyPress', { nativeEvent: { key: 'Escape' } });
    expect(onClose).toHaveBeenCalledTimes(2);
    await fireEvent(field(), 'keyPress', { nativeEvent: { key: 'a' } });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('steers a list with its keys, but not while a Japanese keyboard is still making a word', async () => {
    const onKey = jest.fn(() => true);
    const preventDefault = jest.fn();
    await renderOn(<Field list={{ id: 'all', active: undefined, onKey }} />);
    const press = (nativeEvent: object) => fireEvent(field(), 'keyPress', { nativeEvent, preventDefault });
    await press({ key: 'Enter', isComposing: true });
    // Safari says so of the Enter that ends the word.
    await press({ key: 'Enter', isComposing: false, keyCode: 229 });
    expect(onKey).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
    await press({ key: 'Enter', isComposing: false, keyCode: 13 });
    expect(onKey).toHaveBeenCalledWith('Enter');
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it('shows the one chat it searches, which its name says', async () => {
    await renderOn(
      <Field
        label="Search your chat with Ravi Menon"
        placeholder="Search"
        where={{ face: <View testID="face" />, name: 'Ravi Menon' }}
      />,
    );
    expect(field('Search your chat with Ravi Menon')).toHaveProp('placeholder', 'Search');
    expect(screen.getByTestId('search-where', { includeHiddenElements: true })).toHaveTextContent('Ravi Menon');
    expect(screen.getByTestId('face', { includeHiddenElements: true })).toBeTruthy();
    // It is not read out a second time.
    expect(screen.queryByText('Ravi Menon')).toBeNull();
  });

  it('asks the phone and the browser not to keep or change what is typed', async () => {
    await renderOn(<Field />);
    expect(field()).toHaveProp('autoComplete', 'off');
    expect(field()).toHaveProp('autoCorrect', false);
    expect(field()).toHaveProp('spellCheck', false);
  });

  it.each(['sky', 'daylight'] as const)('has an edge while it is written in (%s)', async (name) => {
    await renderOn(
      <TalkThemeProvider name={name}>
        <Field />
      </TalkThemeProvider>,
    );
    const box = screen.getByTestId('search-box');
    expect(box).toHaveStyle({ borderColor: 'transparent', backgroundColor: talkThemes[name].input.fill });
    await fireEvent(field(), 'focus');
    expect(box).toHaveStyle({ borderColor: talkThemes[name].focus });
  });
});
