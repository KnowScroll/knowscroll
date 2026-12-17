import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ShownReaction } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { ReactorSheet } from './reactor-sheet';

const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: `0199a000-0000-7000-8000-00000000000${String(n)}`,
  handle: `p${String(n)}`,
  displayName,
});
const elif = person(1, 'Elif');
const ravi = person(2, 'Ravi Menon');
const meera = person(3, 'Meera Iyer');
const all: ShownReaction[] = [
  { kind: 'spark', mine: false, count: 1, others: [ravi] },
  { kind: 'mind_blown', mine: true, count: 2, others: [ravi] },
  { kind: 'heart', mine: true, count: 2, others: [meera] },
];

const onReact = jest.fn();
const sheet = (reactions: ShownReaction[], react: typeof onReact | null = onReact, visible = true) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <ReactorSheet visible={visible} reactions={reactions} own={elif} onReact={react ?? undefined} onClose={jest.fn()} />
  </DisplayProvider>
);
const show = (...given: Parameters<typeof sheet>) => render(sheet(...given));
const names = () =>
  within(screen.getByLabelText('People who reacted'))
    .getAllByTestId(/^reactor-/)
    .map((row) => row.props.testID as string);
beforeEach(() => onReact.mockClear());

describe('who reacted', () => {
  it('lists each person once, you first, then by name, with everything they gave', async () => {
    await show(all);
    expect(names()).toEqual(['reactor-you', `reactor-${meera.personId}`, `reactor-${ravi.personId}`]);
    expect(screen.getByRole('togglebutton', { name: 'All, 5' })).toBeOnTheScreen();
    // What somebody else gave is a picture with a name, not a button.
    const others = within(screen.getByTestId(`reactor-${ravi.personId}`)).getAllByRole('img');
    expect(others.map((image) => image.props.accessibilityLabel as string)).toEqual(['Spark', 'Mind blown']);
  });

  it('shows only the people behind one kind when it is chosen, and all of them again', async () => {
    await show(all);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Spark, 1' }));
    expect(names()).toEqual([`reactor-${ravi.personId}`]);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'All, 5' }));
    expect(names()).toHaveLength(3);
  });

  it('shows everyone again each time it opens', async () => {
    await show(all);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Spark, 1' }));
    await screen.rerender(sheet(all, onReact, false));
    await screen.rerender(sheet(all));
    expect(names()).toHaveLength(3);
  });

  it('takes back one of your several reactions by its own button', async () => {
    await show(all);
    expect(screen.getByText('Tap to take back')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take back your Heart' }));
    expect(onReact).toHaveBeenCalledWith('heart', false);
  });

  it('makes the whole row the button when you gave only one', async () => {
    await show([{ kind: 'ha', mine: true, count: 1, others: [] }]);
    await fireEvent.press(screen.getByText('You'));
    expect(onReact).toHaveBeenCalledWith('ha', false);
  });

  it('lets you add yours to what others gave, only of the kind that is shown', async () => {
    await show(all);
    await fireEvent.press(screen.getByRole('button', { name: 'Add your Spark' }));
    expect(onReact).toHaveBeenCalledWith('spark', true);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart, 2' }));
    expect(screen.queryByRole('button', { name: /^Add your/ })).toBeNull();
  });

  it('offers nothing to take back or to add once the chat has ended', async () => {
    await show(all, null);
    expect(screen.queryByRole('button', { name: /^Add your/ })).toBeNull();
    expect(screen.queryByText('Tap to take back')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Take back/ })).toBeNull();
  });
});
