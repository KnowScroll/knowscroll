import type * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { InhabitantStatus, RoomDiscussionController, RoomDiscussionState } from '@knowscroll/client-core';
import type { RoomMessage, RoomMention } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { RoomGround } from './identity/room-ground';
import { MessageOptionsSheet } from './message-options-sheet';
import { RoomMessages } from './room-messages';
import { roomMentionOptions } from './room-mentions';

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(10 + n),
  handle: name.toLowerCase(),
  displayName: name,
});
const mira = person(0, 'Mira');
const lena = person(1, 'Lena');
const omar = person(2, 'Omar');
const kenji = person(3, 'Kenji');
const vega = {
  kind: 'ai' as const,
  residentId: 'r1',
  role: 'explainer' as const,
  colour: 'sun' as const,
  name: 'Vega',
  label: 'AI · Explainer',
};
const at = '2026-10-24T08:00:00.000Z';
const wrap = (node: React.ReactNode, reducedMotion = true) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>{node}</DisplayProvider>);

type Available = Extract<RoomMessage, { status: 'available' }>;
const say = (
  sequence: number,
  author: Available['author'],
  value: string,
  patch: Partial<Available> = {},
): Available => ({
  messageId: id(100 + sequence),
  sequence,
  status: 'available',
  author,
  recordedAt: at,
  body: { kind: 'text', text: value },
  ...patch,
});
const state = (messages: RoomMessage[]): RoomDiscussionState => ({
  phase: 'ready',
  view: undefined,
  messages,
  outgoing: [],
  hasOlder: false,
  loadingOlder: false,
  offline: false,
  asking: false,
});
const controller = {
  loadOlder: jest.fn(),
  retry: jest.fn(),
  dismiss: jest.fn(),
} as unknown as RoomDiscussionController;

async function show(
  messages: RoomMessage[],
  props: Partial<React.ComponentProps<typeof RoomMessages>> = {},
  reducedMotion = true,
) {
  const onReact = jest.fn();
  const onReply = jest.fn();
  await wrap(
    <RoomMessages
      state={state(messages)}
      controller={controller}
      ownPersonId={mira.personId}
      episodes={[]}
      series={false}
      scrollRef={{ current: null }}
      onScroll={() => undefined}
      onOpenSnippet={() => undefined}
      onStartThread={() => undefined}
      onActions={() => undefined}
      onReact={onReact}
      onReply={onReply}
      {...props}
    />,
    reducedMotion,
  );
  return { onReact, onReply };
}

describe('mentions in a message', () => {
  const place = (text: string, token: string): { start: number; length: number } => ({
    start: text.indexOf(token),
    length: token.length,
  });

  it('draws a person as a chip with their name, though the text holds their handle, and names it for a screen reader', async () => {
    const text = '@lena you were half right';
    const mentions: RoomMention[] = [{ kind: 'person', person: lena, ...place(text, '@lena') }];
    await show([say(1, omar, text, { mentions })]);
    expect(screen.getByLabelText('mentions Lena')).toBeOnTheScreen();
    expect(screen.getByText('@Lena')).toBeOnTheScreen();
    expect(screen.getByText('@Lena you were half right')).toBeOnTheScreen();
  });

  it('names the person on the reader’s own bubble too, with a dotted handle in the text', async () => {
    const asha = { ...person(4, 'Asha'), handle: 'ci.asha' };
    const text = '@ci.asha it is both, I think';
    const mentions: RoomMention[] = [{ kind: 'person', person: asha, ...place(text, '@ci.asha') }];
    await show([say(1, mira, text, { mentions })]);
    expect(screen.getByLabelText('mentions Asha')).toBeOnTheScreen();
    expect(screen.getByText('@Asha')).toBeOnTheScreen();
    expect(screen.getByText('@Asha it is both, I think')).toBeOnTheScreen();
  });

  it('draws a resident as a chip too, and the screen reader still hears that it is an AI resident', async () => {
    const text = 'no idea. @Vega how big would the ring look?';
    const mentions: RoomMention[] = [{ kind: 'resident', resident: vega, ...place(text, '@Vega') }];
    await show([say(1, mira, text, { mentions })]);
    expect(screen.getByLabelText('mentions Vega, resident, AI')).toBeOnTheScreen();
  });

  it('shows a name that was not stored as a mention as plain words', async () => {
    await show([say(1, omar, 'hello @kenji')]);
    expect(screen.getByText('hello @kenji')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^mentions /u)).not.toBeOnTheScreen();
  });

  it('tints a message that names the reader and tags it "Mentions you", with the reader’s own chip in yellow', async () => {
    const text = '@mira did Part 2 say how big the ring would look?';
    const mentions: RoomMention[] = [{ kind: 'person', person: mira, ...place(text, '@mira') }];
    await show([say(1, omar, text, { mentions, mentionsYou: true }), say(2, lena, 'a plain message')]);
    expect(screen.getAllByLabelText('Mentions you')).toHaveLength(1);
    expect(screen.getByLabelText('mentions Mira')).toBeOnTheScreen();
    expect(screen.getByTestId('bubble-tome-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('bubble-tome-2')).not.toBeOnTheScreen();
  });
});

describe('a reply in a room', () => {
  it('quotes a person’s message above the words, and a resident’s too', async () => {
    const question = say(1, lena, 'is it dark, then?');
    const answer = say(2, vega, 'It is stranger than dark.');
    await show([
      question,
      answer,
      say(3, mira, 'thanks', {
        replyTo: {
          messageId: question.messageId,
          sequence: 1,
          original: { status: 'available', author: lena, preview: 'is it dark, then?' },
        },
      }),
      say(4, omar, 'agreed', {
        replyTo: {
          messageId: answer.messageId,
          sequence: 2,
          original: { status: 'available', author: vega, preview: 'It is stranger than dark.' },
        },
      }),
    ]);
    expect(screen.getByLabelText('Reply to Lena: is it dark, then?. Go to the original message')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Reply to Vega: It is stranger than dark.. Go to the original message'),
    ).toBeOnTheScreen();
  });

  it('says the original was removed, and does not offer to jump to it', async () => {
    await show([
      say(3, mira, 'thanks', {
        replyTo: { messageId: id(101), sequence: 1, original: { status: 'unavailable' } },
      }),
    ]);
    expect(screen.getByLabelText('Reply to a message that was removed')).toBeOnTheScreen();
  });

  it('asks to reply when the bubble is dragged right past 56 px, and not on a short drag or a drag down', async () => {
    const { onReply } = await show([say(1, lena, 'is it dark, then?')], {}, false);
    const row = screen.getByTestId('swipe-1');
    const touch = (x: number, y: number) => ({ nativeEvent: { touches: [{ pageX: x, pageY: y }] } });
    await fireEvent(row, 'touchStart', touch(10, 10));
    await fireEvent(row, 'touchMove', touch(40, 12));
    await fireEvent(row, 'touchEnd', touch(40, 12));
    expect(onReply).not.toHaveBeenCalled();
    await fireEvent(row, 'touchStart', touch(10, 10));
    await fireEvent(row, 'touchMove', touch(20, 60));
    await fireEvent(row, 'touchEnd', touch(20, 60));
    expect(onReply).not.toHaveBeenCalled();
    await fireEvent(row, 'touchStart', touch(10, 10));
    await fireEvent(row, 'touchMove', touch(90, 12));
    await fireEvent(row, 'touchEnd', touch(90, 12));
    expect(onReply).toHaveBeenCalledTimes(1);
    expect(onReply).toHaveBeenCalledWith(expect.objectContaining({ messageId: id(101) }));
  });

  it('has no swipe when the room cannot be posted in', async () => {
    await show([say(1, lena, 'is it dark, then?')], { onReply: undefined });
    await fireEvent(screen.getByTestId('swipe-1'), 'touchStart', {
      nativeEvent: { touches: [{ pageX: 0, pageY: 0 }] },
    });
    expect(screen.getByTestId('swipe-1')).toBeOnTheScreen();
  });
});

describe('reactions under a message', () => {
  const reacted = say(1, lena, 'worth a spark', {
    reactions: [
      { kind: 'spark', mine: true, people: [lena, mira] },
      { kind: 'heart', mine: false, people: [omar] },
    ],
  });

  it('draws one pill per kind with its count, and says who is among them', async () => {
    await show([reacted]);
    expect(screen.getByLabelText('Spark, 2 people, including you')).toBeOnTheScreen();
    expect(screen.getByLabelText('Heart, 1 person')).toBeOnTheScreen();
  });

  it('toggles the reader’s own on a tap: takes it back when it is theirs, adds it when it is not', async () => {
    const { onReact } = await show([reacted]);
    await fireEvent.press(screen.getByTestId('reaction-pill-spark'));
    expect(onReact).toHaveBeenLastCalledWith(reacted, 'spark', false);
    await fireEvent.press(screen.getByTestId('reaction-pill-heart'));
    expect(onReact).toHaveBeenLastCalledWith(reacted, 'heart', true);
  });

  it('lists who reacted on a long press, "You" first, and your row takes yours back', async () => {
    const { onReact } = await show([reacted]);
    await fireEvent(screen.getByTestId('reaction-pill-spark'), 'longPress');
    expect(screen.getByLabelText('People who reacted')).toBeOnTheScreen();
    expect(screen.getByText('You')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Take back your Spark' }));
    expect(onReact).toHaveBeenLastCalledWith(reacted, 'spark', false);
  });

  it('shows the counts but does not toggle when the room cannot be posted in', async () => {
    const { onReact } = await show([reacted], { onReact: undefined });
    expect(screen.getByLabelText('Spark, 2 people, including you')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('reaction-pill-spark'));
    expect(onReact).not.toHaveBeenCalled();
  });
});

describe('the message menu with a reply and the five reactions', () => {
  const inhabitants: InhabitantStatus[] = [
    {
      residentId: 'r1',
      role: 'explainer',
      colour: 'sun',
      name: 'Vega',
      label: 'AI · Explainer',
      blurb: 'Answers when asked',
      ask: 'available',
    },
    {
      residentId: 'r2',
      role: 'skeptic',
      colour: 'lilac',
      name: 'Rook',
      label: 'AI · Skeptic',
      blurb: 'Pushes back',
      ask: 'available',
    },
  ];
  const open = (message: RoomMessage, patch: Partial<React.ComponentProps<typeof MessageOptionsSheet>> = {}) => {
    const handlers = {
      onClose: jest.fn(),
      onStartThread: jest.fn(),
      onStartTopic: jest.fn(),
      onAsk: jest.fn(),
      onUseful: jest.fn(),
      onHide: jest.fn(),
      onRemoveAuthor: jest.fn(),
      onReport: jest.fn(),
      onReply: jest.fn(),
      onReact: jest.fn(),
    };
    return {
      handlers,
      shown: wrap(
        <MessageOptionsSheet
          message={message}
          ownPersonId={mira.personId}
          inhabitants={inhabitants}
          canPost
          {...handlers}
          {...patch}
        />,
      ),
    };
  };

  it('puts the five reactions and Reply on top, in Talk’s order, with the reader’s own pressed', async () => {
    const message = say(1, lena, 'worth a spark', { reactions: [{ kind: 'ha', mine: true, people: [mira] }] });
    const { handlers, shown } = open(message);
    await shown;
    const kinds = screen.getAllByTestId(/^react-/u).map((node) => String(node.props.testID).replace('react-', ''));
    expect(kinds).toEqual(['spark', 'mind_blown', 'ha', 'heart', 'question']);
    await fireEvent.press(screen.getByTestId('react-heart'));
    expect(handlers.onReact).toHaveBeenLastCalledWith(message, 'heart', true);
    expect(handlers.onClose).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('react-ha'));
    expect(handlers.onReact).toHaveBeenLastCalledWith(message, 'ha', false);
    await fireEvent.press(screen.getByTestId('option-reply'));
    expect(handlers.onReply).toHaveBeenCalledWith(message);
  });

  it('keeps the asks and Useful on a resident’s message beside the reply and reactions', async () => {
    const message = say(2, vega, 'It is stranger than dark.', { suggestion: 'explanation' });
    const { shown } = open(message);
    await shown;
    expect(screen.getByTestId('react-spark')).toBeOnTheScreen();
    expect(screen.getByTestId('option-reply')).toBeOnTheScreen();
    expect(screen.getByTestId('option-ask-challenge')).toBeOnTheScreen();
    expect(screen.getByTestId('option-useful')).toBeOnTheScreen();
  });

  it('offers neither reply nor reactions when the room cannot be posted in', async () => {
    const { shown } = open(say(1, lena, 'hello'), { canPost: false });
    await shown;
    expect(screen.queryByTestId('react-spark')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('option-reply')).not.toBeOnTheScreen();
  });
});

describe('who the @ menu offers', () => {
  const inhabitants: InhabitantStatus[] = [
    {
      residentId: 'r1',
      role: 'explainer',
      colour: 'sun',
      name: 'Vega',
      label: 'AI · Explainer',
      blurb: 'Answers when asked',
      ask: 'available',
    },
    {
      residentId: 'r2',
      role: 'skeptic',
      colour: 'lilac',
      name: 'Rook',
      label: 'AI · Skeptic',
      blurb: 'Pushes back',
      ask: 'resting',
    },
  ];

  it('lists the people with the room open, then the others, then the residents, each by what is inserted', () => {
    const options = roomMentionOptions({
      hereNow: [lena, omar],
      others: [kenji],
      inhabitants,
      you: { aiLevel: 'lively', keepOut: false },
    });
    expect(options.map((option) => [option.section, option.name, option.insert])).toEqual([
      ['here', 'Lena', 'lena'],
      ['here', 'Omar', 'omar'],
      ['room', 'Kenji', 'kenji'],
      ['residents', 'Vega', 'Vega'],
      ['residents', 'Rook', 'Rook'],
    ]);
    // A resident keeps its reason for being unavailable.
    expect(options.find((option) => option.name === 'Rook')).toMatchObject({
      disabled: true,
      status: 'Resting for now',
    });
    expect(options.find((option) => option.name === 'Vega')).toMatchObject({ disabled: false });
  });

  it('has no resident in a room without any, and nobody in a room with no one else', () => {
    const none = roomMentionOptions({ hereNow: [], others: [], inhabitants: [], you: undefined });
    expect(none).toEqual([]);
    const people = roomMentionOptions({ hereNow: [lena], others: [], inhabitants: [], you: undefined });
    expect(people.map((option) => option.section)).toEqual(['here']);
  });
});

describe('the foot of a room’s messages', () => {
  it('fades into the room’s ground, and is left alone on a page of paper', async () => {
    await show([say(1, lena, 'hello')]);
    expect(screen.queryByTestId('foot-band', { includeHiddenElements: true })).toBeNull();
    await screen.unmount();
    await wrap(
      <RoomGround>
        <RoomMessages
          state={state([say(1, lena, 'hello')])}
          controller={controller}
          ownPersonId={mira.personId}
          episodes={[]}
          series={false}
          scrollRef={{ current: null }}
          onScroll={jest.fn()}
          onOpenSnippet={jest.fn()}
          onStartThread={jest.fn()}
          onActions={jest.fn()}
        />
      </RoomGround>,
    );
    expect(screen.getByTestId('foot-band', { includeHiddenElements: true })).toBeTruthy();
  });
});
