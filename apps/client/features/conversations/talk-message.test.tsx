import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import type { ReactionWish } from '@knowscroll/client-core';
import type { MessageReactionKind } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { TalkMessage, type AvailableTalkMessage, type TalkMessageProps } from './talk-message';
import { finger, placeViews } from './talk-test-places';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const elif = { kind: 'person' as const, personId: id(90), handle: 'elif', displayName: 'Elif' };
const ravi = { kind: 'person' as const, personId: id(91), handle: 'ravi', displayName: 'Ravi Menon' };
const words = 'ohh. that’s the second bulge';
const reaction = (kind: MessageReactionKind, ...people: (typeof ravi)[]) => ({
  kind,
  people,
  mine: people.includes(elif),
});
const said = (reactions: ReturnType<typeof reaction>[] = []): AvailableTalkMessage => ({
  status: 'available',
  messageId: id(1),
  sequence: 1,
  author: ravi,
  recordedAt: '2026-10-24T08:00:00.000Z',
  body: { kind: 'text', text: words },
  reactions,
});

const onReply = jest.fn();
const onReact = jest.fn();
const onReport = jest.fn();
const hidden = { includeHiddenElements: true };

const at = (more: Partial<TalkMessageProps> = {}, reducedMotion = true) => {
  const message = more.message ?? said();
  return (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>
      <TalkMessage
        message={message}
        all={[message]}
        wishes={[]}
        mine={false}
        ownPersonId={elif.personId}
        lit={false}
        open
        body={{ kind: 'text', text: words }}
        onReply={onReply}
        onReact={onReact}
        onReport={onReport}
        onJump={jest.fn()}
        {...more}
      />
    </DisplayProvider>
  );
};

beforeEach(() => {
  jest.useFakeTimers();
  placeViews();
  for (const call of [onReply, onReact, onReport]) call.mockClear();
});
afterEach(() => jest.useRealTimers());
const pass = (time: number) => act(() => jest.advanceTimersByTime(time));
const menu = () => screen.queryByLabelText('Message options');
const bubble = () => screen.getByTestId('bubble-1', hidden);

describe('holding a message', () => {
  it('fills a ring round the finger and opens the menu after 350 ms', async () => {
    await render(at());
    await fireEvent(bubble(), 'touchStart', finger(120, 420));
    await pass(200);
    expect(screen.getByTestId('hold-ring', hidden)).toBeOnTheScreen();
    expect(menu()).toBeNull();
    await pass(160);
    expect(menu()).toBeOnTheScreen();
    expect(screen.queryByTestId('hold-ring', hidden)).toBeNull();
  });

  it('shows no ring and no menu for a tap, a scroll or a second finger', async () => {
    await render(at());
    await fireEvent(bubble(), 'touchStart', finger(120, 420));
    await pass(50);
    expect(screen.queryByTestId('hold-ring', hidden)).toBeNull();
    await fireEvent(bubble(), 'touchEnd', { preventDefault: jest.fn() });
    await pass(500);
    expect(menu()).toBeNull();

    await fireEvent(bubble(), 'touchStart', finger(120, 420));
    await pass(100);
    await fireEvent(bubble(), 'touchMove', finger(121, 440));
    await pass(500);
    expect(menu()).toBeNull();

    await fireEvent(bubble(), 'touchStart', {
      nativeEvent: {
        touches: [
          { pageX: 120, pageY: 420 },
          { pageX: 180, pageY: 420 },
        ],
      },
    });
    await pass(500);
    expect(menu()).toBeNull();
  });

  it('stays open when the finger lifts, and takes the click that would follow', async () => {
    await render(at());
    await fireEvent(bubble(), 'touchStart', finger(120, 420));
    await pass(360);
    const preventDefault = jest.fn();
    await fireEvent(bubble(), 'touchEnd', { preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    await pass(600);
    expect(menu()).toBeOnTheScreen();
    expect(onReact).not.toHaveBeenCalled();
  });

  it('gives the reaction the finger slides to, without lifting first', async () => {
    await render(at());
    await fireEvent(bubble(), 'touchStart', finger(120, 420));
    await pass(360);
    const { left, top } = StyleSheet.flatten(screen.getByTestId('hold-picker').props.style as object) as {
      left: number;
      top: number;
    };
    await fireEvent(bubble(), 'touchMove', finger(left + 10 + 58 + 27, top + 30));
    expect(screen.getByText('Mind blown', hidden)).toBeOnTheScreen();
    await fireEvent(bubble(), 'touchEnd', { preventDefault: jest.fn() });
    expect(onReact).toHaveBeenCalledWith(expect.objectContaining({ sequence: 1 }), 'mind_blown', true);
    // Sliding to a reaction is not a swipe to reply.
    expect(onReply).not.toHaveBeenCalled();
    await pass(600);
    expect(menu()).toBeNull();
  });

  it('never shows ⋯ for a finger, whose menu is already open', async () => {
    // A card keeps its ⋯ on a phone too, for a screen reader.
    await render(at({ body: { kind: 'card', node: <Text>a card</Text> } }));
    const options = () => screen.getByTestId('message-hover-1-options', hidden);
    const card = () => screen.getByTestId('message-place-1', hidden);
    await fireEvent(card(), 'touchStart', finger(120, 420));
    await pass(360);
    expect(menu()).toBeOnTheScreen();
    expect(options()).toHaveStyle({ opacity: 0 });
    await fireEvent.press(screen.getByTestId('hold-scrim', hidden));
    await pass(600);
    await fireEvent(card(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    expect(options()).toHaveStyle({ opacity: 1 });
  });

  it('hides the message under its lifted copy, and shows it again as the chat comes back', async () => {
    await render(at());
    const place = () => screen.getByTestId('message-place-1', hidden);
    await fireEvent(bubble(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    expect(place()).toHaveStyle({ opacity: 0 });
    await fireEvent.press(screen.getByTestId('hold-scrim', hidden));
    expect(menu()).toBeOnTheScreen();
    expect(place()).not.toHaveStyle({ opacity: 0 });
  });

  it('names the R key only where there is a keyboard to press it on', async () => {
    await render(at());
    await fireEvent(bubble(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    expect(screen.getByRole('menuitem', { name: 'Reply' })).not.toHaveProp('accessibilityHint', 'Key R');
  });
});

describe('reactions on a message', () => {
  const heart = [reaction('heart', elif, ravi)];

  it('takes yours off with one tap', async () => {
    await render(at({ message: said(heart) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Heart, 2 people, including you' }));
    expect(onReact).toHaveBeenCalledWith(expect.anything(), 'heart', false);
  });

  it('shows what you just chose at once, before the server has it', async () => {
    const wishes: ReactionWish[] = [{ messageId: id(1), kind: 'spark', present: true }];
    await render(at({ message: said([reaction('spark', ravi)]), wishes }));
    expect(screen.getByRole('button', { name: 'Spark, 2 people, including you' })).toBeOnTheScreen();
  });

  it('marks the ones you gave in the picker, and picking one takes it back', async () => {
    await render(at({ message: said(heart) }));
    await fireEvent(bubble(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
    expect(onReact).toHaveBeenCalledWith(expect.anything(), 'heart', false);
  });

  it('opens the list of who with a tap on somebody else’s, and closes it when nobody is left', async () => {
    const { rerender } = await render(at({ message: said([reaction('ha', ravi)]) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ha, 1 person' }));
    expect(screen.getByRole('header', { name: 'Reactions' })).toBeOnTheScreen();
    expect(screen.getByText('Ravi Menon')).toBeOnTheScreen();
    await rerender(at({ message: said() }));
    expect(screen.queryByRole('header', { name: 'Reactions' })).toBeNull();
    // Somebody reacting later does not open it again.
    await rerender(at({ message: said([reaction('ha', ravi)]) }));
    expect(screen.queryByRole('header', { name: 'Reactions' })).toBeNull();
  });

  it('only shows who once the chat has ended', async () => {
    await render(at({ message: said(heart), open: false }));
    await fireEvent.press(screen.getByRole('button', { name: 'Heart, 2 people, including you' }));
    expect(onReact).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Reactions' })).toBeOnTheScreen();
  });
});

describe('swiping a message to the right', () => {
  const swipe = async (to: number, down = 0) => {
    const row = screen.getByTestId('message-1');
    await fireEvent(row, 'touchStart', finger(10, 100));
    for (const part of [0.3, 0.6, 1]) await fireEvent(row, 'touchMove', finger(10 + to * part, 100 + down * part));
    await fireEvent(row, 'touchEnd', { preventDefault: jest.fn() });
  };

  it('asks to reply past 56 px, and not for less, or when the finger goes down', async () => {
    await render(at({}, false));
    await swipe(50);
    await swipe(70, 90);
    expect(onReply).not.toHaveBeenCalled();
    await swipe(60);
    expect(onReply).toHaveBeenCalledTimes(1);
  });

  it('fills the arrow when it catches', async () => {
    await render(at({}, false));
    const row = screen.getByTestId('message-1');
    const caught = () => screen.getByTestId('reply-arrow', hidden).props.style as object;
    await fireEvent(row, 'touchStart', finger(10, 100));
    await fireEvent(row, 'touchMove', finger(40, 100));
    const before = StyleSheet.flatten(caught()) as { backgroundColor: string };
    await fireEvent(row, 'touchMove', finger(72, 100));
    const after = StyleSheet.flatten(caught()) as { backgroundColor: string };
    expect(after.backgroundColor).not.toBe(before.backgroundColor);
  });

  it('does nothing when motion is reduced: Reply is in the menu', async () => {
    await render(at({}, true));
    await swipe(90);
    expect(onReply).not.toHaveBeenCalled();
  });
});
