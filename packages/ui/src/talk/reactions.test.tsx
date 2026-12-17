import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { universe } from '@knowscroll/design-tokens';
import { getAnimatedStyle } from 'react-native-reanimated';
import { DisplayProvider } from '../display/display';
import { EmojiContext } from '../emoji';
import { expectPressed, renderOn } from '../test-support/render';
import { ReactionChips, type ChipReaction } from './reaction-chips';
import { ReactionPicker } from './reaction-picker';
import { MORE } from './hold-place';
import { REACTION_KINDS } from './reaction-kinds';

const parrot = { text: ':party-parrot:', party: { code: 'party-parrot', name: 'party parrot' } };
/** With emoji as the app cuts and says them. */
const inApp = (children: ReactNode) => (
  <EmojiContext
    value={{
      cut: (text) => [text === parrot.text ? parrot : { text }],
      say: (text) => (text === parrot.text ? parrot.party.name : text),
      moving: false,
    }}
  >
    {children}
  </EmojiContext>
);
const chip = (kind: ChipReaction['kind'], count: number, mine = false): ChipReaction => ({ kind, count, mine });

describe('ReactionChips', () => {
  const onTakeBack = jest.fn();
  const onWho = jest.fn();
  beforeEach(() => {
    onTakeBack.mockClear();
    onWho.mockClear();
  });
  const chips = (reactions: readonly ChipReaction[], more: object = {}) => (
    <ReactionChips reactions={reactions} align="start" onTakeBack={onTakeBack} onWho={onWho} {...more} />
  );
  const at = (reactions: readonly ChipReaction[], more: object = {}, reducedMotion = true) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>{chips(reactions, more)}</DisplayProvider>
  );

  it('takes your own off with one tap, and shows who for anybody else’s', async () => {
    await renderOn(chips([chip('mind_blown', 2, true), chip('heart', 1)]));
    await fireEvent.press(screen.getByRole('button', { name: 'Mind blown, 2 people, including you' }));
    expect(onTakeBack).toHaveBeenCalledWith('mind_blown');
    expect(onWho).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Heart, 1 person' }));
    expect(onWho).toHaveBeenCalledTimes(1);
    expect(onTakeBack).toHaveBeenCalledTimes(1);
  });

  it('shows who for your own too with a long press, and when nothing can be said here any more', async () => {
    const { rerender } = await render(at([chip('ha', 2, true)]));
    const own = () => screen.getByTestId('reaction-chip-ha');
    expect(own()).toHaveProp('accessibilityHint', 'Takes back your reaction');
    await fireEvent(own(), 'longPress');
    expect(onWho).toHaveBeenCalledTimes(1);
    await rerender(at([chip('ha', 2, true)], { onTakeBack: undefined }));
    expect(own()).toHaveProp('accessibilityHint', 'Shows who reacted');
    await fireEvent.press(own());
    expect(onWho).toHaveBeenCalledTimes(2);
  });

  it('rings yours in cobalt, and writes the number only when there is more than one', async () => {
    await renderOn(chips([chip('spark', 1, true), chip('heart', 3)]));
    expect(screen.getByTestId('reaction-chip-spark')).toHaveStyle({ borderColor: universe.cobalt, borderWidth: 2.5 });
    expect(screen.getByTestId('reaction-chip-heart')).not.toHaveStyle({ borderColor: universe.cobalt });
    expect(screen.queryByText('1')).toBeNull();
    expect(screen.getByText('3')).toBeOnTheScreen();
  });

  it('holds all five on one message, each with a finger-sized target', async () => {
    await renderOn(chips(REACTION_KINDS.map((kind) => chip(kind, 12))));
    expect(screen.getAllByRole('button')).toHaveLength(5);
    expect(screen.getByTestId('reaction-chips')).toHaveStyle({ flexWrap: 'wrap' });
    for (const button of screen.getAllByRole('button')) {
      const { hitSlop } = button.props as { hitSlop: { top: number; bottom: number } };
      expect(32 + hitSlop.top + hitSlop.bottom).toBeGreaterThanOrEqual(44);
    }
  });

  it('draws any other emoji, and says it as the app says emoji (D-516)', async () => {
    await renderOn(inApp(chips([chip('heart', 1), chip(':party-parrot:', 2, true), chip('🎉', 1)])));
    expect(screen.getByRole('button', { name: 'party parrot, 2 people, including you' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '🎉, 1 person' })).toBeOnTheScreen();
    expect(screen.getByTestId('party-party-parrot', { includeHiddenElements: true })).toHaveStyle({ width: 24 });
    expect(screen.getByText('🎉', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('keeps the place of one that goes between the others', async () => {
    const order = () =>
      screen
        .getAllByTestId(/^reaction-chip-/, { includeHiddenElements: true })
        .map((one) => (one.props['testID'] as string).replace('reaction-chip-', ''));
    const { rerender } = await render(at([chip('heart', 1), chip('🎉', 1, true), chip('👍', 1)], {}, false));
    await rerender(at([chip('spark', 1, true), chip('heart', 1), chip('👍', 1)], {}, false));
    expect(order()).toEqual(['spark', 'heart', '🎉', '👍']);
  });

  it('is nothing without reactions', async () => {
    await renderOn(chips([]));
    expect(screen.queryByTestId('reaction-chips')).toBeNull();
  });

  it('lets one that was taken back leave before it goes', async () => {
    jest.useFakeTimers();
    const { rerender } = await render(at([chip('heart', 1, true)], {}, false));
    await rerender(at([], {}, false));
    expect(screen.getByTestId('reaction-chip-heart', { includeHiddenElements: true })).toBeOnTheScreen();
    // It is going: it can no longer be tapped.
    await fireEvent.press(screen.getByTestId('reaction-chip-heart', { includeHiddenElements: true }));
    expect(onTakeBack).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(600));
    expect(screen.queryByTestId('reaction-chips')).toBeNull();
    jest.useRealTimers();
  });

  it('keeps the place of one that is still flying to it', async () => {
    const onPlace = jest.fn();
    await render(at([chip('heart', 1, true)], { landing: 'heart', onPlace }));
    expect(screen.getByTestId('reaction-place-heart', { includeHiddenElements: true })).toHaveStyle({ opacity: 0 });
  });

  it('leaves a chip somebody else gave in sight while yours flies to it', async () => {
    await render(at([chip('heart', 2, true)], { landing: 'heart', onPlace: jest.fn() }));
    expect(screen.getByTestId('reaction-place-heart', { includeHiddenElements: true })).toHaveStyle({ opacity: 1 });
  });

  it('does not let that chip pop in a second time when yours has landed on it', async () => {
    const read = getAnimatedStyle as unknown as (piece: unknown) => { opacity: number };
    const theirs = [chip('heart', 1)];
    const both = [chip('heart', 2, true)];
    const { rerender } = await render(at([], {}, false));
    await rerender(at(theirs, {}, false));
    await rerender(at(both, { landing: 'heart', onPlace: jest.fn() }, false));
    await rerender(at(both, {}, false));
    expect(read(screen.getByTestId('reaction-pop-heart')).opacity).toBe(1);
  });
});

describe('ReactionPicker', () => {
  const onPick = jest.fn();
  beforeEach(() => onPick.mockClear());
  const picker = (more: object = {}) => (
    <ReactionPicker held={new Set(['heart'] as const)} size={54} onPick={onPick} {...more} />
  );

  it('offers the five by name, with the ones you gave pressed', async () => {
    await renderOn(picker());
    expect(screen.getAllByRole('togglebutton')).toHaveLength(5);
    expectPressed(screen.getByRole('togglebutton', { name: 'Heart' }), true);
    expectPressed(screen.getByRole('togglebutton', { name: 'Spark' }), false);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Mind blown' }));
    expect(onPick).toHaveBeenCalledWith('mind_blown');
  });

  it('ends with a + for any other emoji, where there is one to open', async () => {
    const onMore = jest.fn();
    const { unmount } = await renderOn(picker());
    expect(screen.queryByTestId('react-more')).toBeNull();
    await unmount();
    await renderOn(picker({ onMore }));
    const more = screen.getByRole('button', { name: 'Any other emoji' });
    expect(more).toHaveProp('aria-haspopup', 'dialog');
    await fireEvent.press(more);
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('lifts the + when a finger is on it', async () => {
    await renderOn(picker({ onMore: jest.fn(), over: MORE }));
    expect(screen.getByText('More', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('shows the name of the one under the finger, and of no other', async () => {
    await renderOn(picker({ over: 'mind_blown' }));
    expect(screen.getByText('Mind blown', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByText('Spark', { includeHiddenElements: true })).toBeNull();
  });

  it('shows a name for the pointer and for the keyboard too', async () => {
    jest.useFakeTimers();
    await renderOn(picker());
    await fireEvent(screen.getByTestId('react-spark'), 'hoverIn');
    expect(screen.getByText('Spark', { includeHiddenElements: true })).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('react-spark'), 'hoverOut');
    await act(() => jest.advanceTimersByTime(400));
    expect(screen.queryByText('Spark', { includeHiddenElements: true })).toBeNull();
    await fireEvent(screen.getByTestId('react-question'), 'focus');
    expect(screen.getByText('Question', { includeHiddenElements: true })).toBeOnTheScreen();
    jest.useRealTimers();
  });

  it('lifts none when the menu gives the first one the focus without a keyboard', async () => {
    await renderOn(picker());
    await fireEvent(screen.getByTestId('react-spark'), 'focus', { target: { matches: () => false } });
    expect(screen.queryByText('Spark', { includeHiddenElements: true })).toBeNull();
  });
});
