import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';
import type { ReactionWish } from '@knowscroll/client-core';
import type { MessageReactionKind } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { TalkMessage, type AvailableTalkMessage, type TalkMessageProps } from './talk-message';
import { finger, lifted, placeViews } from './talk-test-places';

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

describe('a message that was jumped to', () => {
  it('has the yellow light round it, also when it is a card, and its copy in the menu has none', async () => {
    const light = () => screen.queryAllByTestId('bubble-light', hidden);
    const card = { kind: 'card' as const, node: <Text>a shared Scroll</Text> };
    const { rerender } = await render(at({ body: card }));
    expect(light()).toHaveLength(0);
    await rerender(at({ body: card, lit: true }));
    expect(light()).toHaveLength(1);
    await fireEvent(screen.getByText('a shared Scroll'), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    expect(menu()).toBeOnTheScreen();
    expect(light()).toHaveLength(1);
  });
});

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
    await fireEvent(bubble(), 'touchEnd', lifted());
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
    const end = lifted();
    await fireEvent(bubble(), 'touchEnd', end);
    expect(end.preventDefault).toHaveBeenCalled();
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
    await fireEvent(bubble(), 'touchEnd', lifted());
    expect(onReact).toHaveBeenCalledWith(expect.objectContaining({ sequence: 1 }), 'mind_blown', true);
    await pass(600);
    expect(menu()).toBeNull();
  });

  it('does not take the slide to a reaction for a swipe to reply', async () => {
    await render(at({}, false));
    // As React gives a touch out: to the message first, then to the row round it, unless the message stopped it.
    const touch = async (name: string, event: ReturnType<typeof lifted>) => {
      await fireEvent(bubble(), name, event);
      if (!event.stopPropagation.mock.calls.length) await fireEvent(screen.getByTestId('message-1'), name, event);
    };
    const down = { ...finger(60, 420), ...lifted() };
    await touch('touchStart', down);
    await pass(360);
    for (const across of [80, 110, 160, 200]) await touch('touchMove', { ...finger(across, 420), ...lifted() });
    await touch('touchEnd', lifted());
    expect(onReply).not.toHaveBeenCalled();
    expect(menu()).toBeOnTheScreen();
  });

  it('picks nothing for a held finger that only trembles, even with a reaction under it', async () => {
    await render(at());
    await fireEvent(bubble(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    const { left, top } = StyleSheet.flatten(screen.getByTestId('hold-picker').props.style as object) as {
      left: number;
      top: number;
    };
    await fireEvent.press(screen.getByTestId('hold-scrim', hidden));
    await pass(600);
    const heart = { x: left + 10 + 27, y: top + 30 };
    await fireEvent(bubble(), 'touchStart', finger(heart.x, heart.y));
    await pass(360);
    await fireEvent(bubble(), 'touchMove', finger(heart.x + 4, heart.y));
    await fireEvent(bubble(), 'touchEnd', lifted());
    expect(onReact).not.toHaveBeenCalled();
    expect(menu()).toBeOnTheScreen();
  });

  it('keeps the menu of the finger when the browser sends a right click for the same long touch', async () => {
    await render(at());
    const web = jest.replaceProperty(Platform, 'OS', 'web');
    try {
      await screen.rerender(at());
      const place = () => screen.getByTestId('message-place-1', hidden);
      const click = { preventDefault: jest.fn() };
      await fireEvent(place(), 'touchStart', finger(120, 420));
      await fireEvent(place(), 'contextMenu', click);
      expect(click.preventDefault).toHaveBeenCalled();
      expect(menu()).toBeNull();
      await fireEvent(place(), 'touchEnd', lifted());
      await fireEvent(place(), 'contextMenu', click);
      expect(menu()).toBeOnTheScreen();
    } finally {
      web.restore();
    }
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

describe('the keys of a message', () => {
  /** A key pressed in something a message opened. It is drawn outside the message and still reaches it through React. */
  const inMenu = (key: string) => ({
    key,
    preventDefault: jest.fn(),
    target: {},
    currentTarget: { contains: () => false },
  });

  it('R in its open menu closes the menu and then replies', async () => {
    await render(at());
    await fireEvent(bubble(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    await fireEvent(screen.getByTestId('message-1', hidden), 'keyDown', inMenu('r'));
    await pass(600);
    expect(menu()).toBeNull();
    expect(onReply).toHaveBeenCalledTimes(1);
  });

  it('does nothing for R and E in the list of who reacted', async () => {
    await render(at({ message: said([reaction('ha', ravi)]) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ha, 1 person' }));
    for (const key of ['r', 'e']) await fireEvent(screen.getByTestId('message-1', hidden), 'keyDown', inMenu(key));
    await pass(600);
    expect(onReply).not.toHaveBeenCalled();
    expect(menu()).toBeNull();
  });

  it('asks to reply once the menu has gone, so the message box can take the cursor', async () => {
    await render(at());
    await fireEvent(bubble(), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Reply' }));
    expect(onReply).not.toHaveBeenCalled();
    await pass(600);
    expect(menu()).toBeNull();
    expect(onReply).toHaveBeenCalledTimes(1);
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
    await fireEvent(row, 'touchEnd', lifted());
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
