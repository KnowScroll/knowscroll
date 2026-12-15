import { useState } from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { talkThemes } from '@knowscroll/design-tokens';
import { DisplayProvider } from '@knowscroll/ui';
import { Composer } from './composer';
import { insertMention, mentionedOption, mentionQuery, type MentionOption } from './mention-input';

const face = (initial: string) => ({ colour: '#0F2A22', foreground: '#FFFBF0', initial });
const resident = (id: string, name: string, label: string): MentionOption => ({
  id,
  kind: 'resident',
  name,
  insert: name,
  label,
  section: 'residents',
  face: face(name.slice(0, 1)),
});
const person = (name: string, handle: string, section: 'here' | 'room'): MentionOption => ({
  id: `person-${handle}`,
  kind: 'person',
  name,
  insert: handle,
  label: section === 'here' ? 'in the room now' : 'in this room',
  section,
  face: face(name.slice(0, 1)),
});

/** The roles of what the menu owns directly: the web checker wants only groups and menu items there. */
const menuChildRoles = () =>
  screen
    .getByLabelText('People and residents to mention')
    .children.map((child) => (typeof child === 'string' ? 'text' : (child.props.role as string | undefined)));

/** A group is a container, not one thing to focus, so it is found by its name and checked for its role. */
const groupNamed = (name: string) => {
  const found = screen.queryAllByLabelText(name).filter((node) => node.props.role === 'group');
  return found.length === 0 ? undefined : found[0];
};
const groupNames = () =>
  screen
    .getByLabelText('People and residents to mention')
    .children.flatMap((child) =>
      typeof child !== 'string' && child.props.role === 'group' ? [child.props.accessibilityLabel as string] : [],
    );

const residents: readonly MentionOption[] = [
  resident('explainer', 'Nova', 'AI · Explainer'),
  resident('skeptic', 'Halley', 'AI · Skeptic'),
];

function Draft({
  onSend,
  options = residents,
}: {
  readonly onSend: (text: string) => void;
  readonly options?: readonly MentionOption[];
}) {
  const [value, setValue] = useState('');
  return (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <Composer name="General" value={value} onChange={setValue} onSend={onSend} mentions={options} />
    </DisplayProvider>
  );
}

it('uses whole recipient boundaries and replaces only the token at the caret', () => {
  expect(mentionQuery('mail asha@nova.example', 10)).toBeUndefined();
  const text = 'hello @No and the rest';
  expect(insertMention(text, mentionQuery(text, 9)!, 'Nova')).toEqual({ text: 'hello @Nova and the rest', caret: 12 });
  expect(mentionedOption('@Novae is not Nova', residents)).toBeUndefined();
  expect(mentionedOption('@Halley and @Nova', residents)?.name).toBe('Halley');
  expect(mentionedOption('@Someone', residents)).toBeUndefined();
});

it('filters the actual roster, inserts on touch and shows its AI target without sending', async () => {
  const send = jest.fn();
  await render(<Draft onSend={send} options={[resident('custom', 'Vega', 'AI · Explainer')]} />);
  const input = screen.getByLabelText('Message General');
  await fireEvent(input, 'focus');
  await fireEvent.changeText(input, '@');
  expect(screen.getByLabelText('People and residents to mention')).toBeOnTheScreen();
  expect(screen.queryByText('@Nova')).not.toBeOnTheScreen();
  await fireEvent.changeText(input, '@ve');
  await fireEvent.press(screen.getByLabelText('Mention Vega, AI · Explainer'));
  expect(input.props.value).toBe('@Vega ');
  expect(screen.getByText('To Vega · AI · Explainer')).toBeOnTheScreen();
  expect(send).not.toHaveBeenCalled();
  await fireEvent.changeText(input, '@Vega how are you');
  await fireEvent.press(screen.getByLabelText('Send message'));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith('@Vega how are you');
});

it('shows unavailable residents and never picks or commissions them', async () => {
  const send = jest.fn();
  await render(<Draft onSend={send} options={[{ ...residents[0]!, disabled: true, status: 'Resting for now' }]} />);
  const input = screen.getByLabelText('Message General');
  await fireEvent(input, 'focus');
  await fireEvent.changeText(input, '@');
  expect(screen.getByText('Resting for now')).toBeOnTheScreen();
  expect(screen.getByLabelText('Mention Nova, AI · Explainer, Resting for now')).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});

it('lists who is here, then the room’s other people, then its residents, and inserts a person by handle', async () => {
  const send = jest.fn();
  await render(
    <Draft
      onSend={send}
      options={[
        person('Lena', 'lena', 'here'),
        person('Omar', 'omar.k', 'here'),
        person('Kenji', 'kenji', 'room'),
        resident('explainer', 'Vega', 'AI · Explainer'),
      ]}
    />,
  );
  const input = screen.getByLabelText('Message General');
  await fireEvent(input, 'focus');
  await fireEvent.changeText(input, '@');
  // Each part is a group named by its title; the menu owns only groups, and the written title is not read a second time.
  expect(groupNames()).toEqual(['Here now', 'In this room', 'Living here']);
  expect(menuChildRoles()).toEqual(['group', 'group', 'group']);
  expect(screen.queryAllByRole('header')).toHaveLength(0);
  expect(within(groupNamed('Here now')!).getAllByRole('menuitem')).toHaveLength(2);
  expect(within(groupNamed('In this room')!).getAllByRole('menuitem')).toHaveLength(1);
  expect(within(groupNamed('Living here')!).getAllByRole('menuitem')).toHaveLength(1);
  expect(screen.getAllByRole('menuitem').map((node) => node.props.accessibilityLabel as string)).toEqual([
    'Mention Lena, in the room now',
    'Mention Omar, in the room now',
    'Mention Kenji, in this room',
    'Mention Vega, AI · Explainer',
  ]);
  // A person is found by what they are called or by their handle.
  await fireEvent.changeText(input, '@om');
  expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  await fireEvent.changeText(input, '@omar.');
  await fireEvent.press(screen.getByLabelText('Mention Omar, in the room now'));
  expect(input.props.value).toBe('@omar.k ');
  // A person is not an AI: nothing says the draft is addressed to a resident.
  expect(screen.queryByText(/^To /u)).not.toBeOnTheScreen();
  expect(send).not.toHaveBeenCalled();
});

it('draws no "Living here" part in a room without residents, and names a handle that is also a resident’s name as the person', async () => {
  await render(<Draft onSend={jest.fn()} options={[person('Kenji', 'kenji', 'room')]} />);
  const input = screen.getByLabelText('Message General');
  await fireEvent(input, 'focus');
  await fireEvent.changeText(input, '@');
  expect(groupNames()).toEqual(['In this room']);
  expect(groupNamed('Living here')).toBeUndefined();
  expect(
    mentionedOption('@vega', [person('Vega Q', 'vega', 'room'), resident('explainer', 'Vega', 'AI · Explainer')]),
  ).toBeUndefined();
});

it('with nothing to match, the menu holds one disabled item that says so, and no bare text', async () => {
  await render(<Draft onSend={jest.fn()} options={residents} />);
  const input = screen.getByLabelText('Message General');
  await fireEvent(input, 'focus');
  await fireEvent.changeText(input, '@zzz');
  expect(menuChildRoles()).toEqual(['menuitem']);
  expect(screen.getByRole('menuitem', { name: /No matching people/u })).toBeDisabled();
  expect(groupNames()).toEqual([]);
});

it('selects by keyboard instead of sending, and Escape dismisses without deleting the draft', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  try {
    const send = jest.fn();
    await render(<Draft onSend={send} />);
    const input = screen.getByLabelText('Message General');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '@');
    await fireEvent(input, 'keyPress', { nativeEvent: { key: 'ArrowDown' }, preventDefault: jest.fn() });
    await fireEvent(input, 'keyPress', { nativeEvent: { key: 'Enter' }, preventDefault: jest.fn() });
    expect(input.props.value).toBe('@Halley ');
    expect(send).not.toHaveBeenCalled();
    await fireEvent.changeText(input, '@N');
    await fireEvent(input, 'keyPress', { nativeEvent: { key: 'Escape' }, preventDefault: jest.fn() });
    expect(screen.queryByLabelText('People and residents to mention')).not.toBeOnTheScreen();
    expect(input.props.value).toBe('@N');
    await fireEvent.changeText(input, '@No');
    const preventDefault = jest.fn();
    await fireEvent(input, 'keyPress', { nativeEvent: { key: 'Tab', shiftKey: true }, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('People and residents to mention')).not.toBeOnTheScreen();
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
  }
});

it('stands on the ground with no bar, and keeps one on a page that has no ground', async () => {
  const bar = { backgroundColor: talkThemes.sky.bar.fill };
  const box = { name: 'Ravi', value: '', onChange: jest.fn(), onSend: jest.fn() };
  const view = await render(<Composer {...box} />);
  expect(screen.getByTestId('composer')).not.toHaveStyle(bar);
  await view.rerender(<Composer {...box} bar />);
  expect(screen.getByTestId('composer')).toHaveStyle(bar);
});
