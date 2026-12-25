import { setStringAsync } from 'expo-clipboard';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { InhabitantStatus } from '@knowscroll/client-core';
import type { RoomMessage, RoomMention } from '@knowscroll/contracts';
import { talkThemes } from '@knowscroll/design-tokens';
import { finger, openMenu, placeViews } from '../conversations/talk-test-places';
import { RoomGround } from './identity/room-ground';
import { showRoomMessages } from './room-messages-fixture';
import { roomMentionOptions } from './room-mentions';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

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
const show = (messages: RoomMessage[], more: Parameters<typeof showRoomMessages>[1] = {}) =>
  showRoomMessages(messages, { ownPersonId: mira.personId, ...more });

beforeEach(placeViews);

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

  it('puts a message that names the reader on a yellow band, and says so to a screen reader once', async () => {
    const text = '@mira did Part 2 say how big the ring would look?';
    const mentions: RoomMention[] = [{ kind: 'person', person: mira, ...place(text, '@mira') }];
    await show([say(1, omar, text, { mentions, mentionsYou: true }), say(2, lena, 'a plain message')]);
    expect(screen.getAllByText('Mentions you')).toHaveLength(1);
    expect(screen.getByLabelText('mentions Mira')).toBeOnTheScreen();
    expect(screen.getAllByTestId('mention-band')).toHaveLength(1);
    expect(screen.getByTestId('mention-band')).toHaveStyle({
      backgroundColor: talkThemes.sky.mentionBand,
      // It reaches the edges of the window, and its message stands where the others do.
      marginHorizontal: -20,
      paddingHorizontal: 20,
    });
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

  it('asks to reply when the message is dragged right past 56 px, and not on a short drag', async () => {
    const { onReply } = await show([say(1, lena, 'is it dark, then?')], { reducedMotion: false });
    const row = screen.getByTestId('message-1');
    for (const [to, times] of [
      [40, 0],
      [90, 1],
    ] as const) {
      await fireEvent(row, 'touchStart', finger(10, 10));
      await fireEvent(row, 'touchMove', finger(20, 11));
      await fireEvent(row, 'touchMove', finger(to, 12));
      await fireEvent(row, 'touchEnd', finger(to, 12));
      expect(onReply).toHaveBeenCalledTimes(times);
    }
    expect(onReply).toHaveBeenCalledWith(expect.objectContaining({ messageId: id(101) }));
  });
});

describe('reactions under a message', () => {
  const reacted = say(1, lena, 'worth a spark', {
    reactions: [
      { kind: 'spark', mine: true, people: [lena, mira] },
      { kind: 'heart', mine: false, people: [omar] },
    ],
  });

  it('draws one chip for each kind with its count, and says who is among them', async () => {
    await show([reacted]);
    expect(screen.getByLabelText('Spark, 2 people, including you')).toBeOnTheScreen();
    expect(screen.getByLabelText('Heart, 1 person')).toBeOnTheScreen();
  });

  it('takes the reader’s own back on a tap, and says who gave anybody else’s', async () => {
    const { onReact } = await show([reacted]);
    await fireEvent.press(screen.getByTestId('reaction-chip-spark'));
    expect(onReact).toHaveBeenLastCalledWith(reacted, 'spark', false);
    onReact.mockClear();
    await fireEvent.press(screen.getByTestId('reaction-chip-heart'));
    expect(onReact).not.toHaveBeenCalled();
    expect(screen.getByText('Omar')).toBeOnTheScreen();
  });

  it('shows the counts but takes nothing back when the room cannot be posted in', async () => {
    const { onReact } = await show([reacted], { canPost: false });
    await fireEvent.press(screen.getByLabelText(/^Spark, 2 people/u));
    expect(onReact).not.toHaveBeenCalled();
  });
});

describe('the menu of a message in a room', () => {
  const residents = (ask: InhabitantStatus['ask'] = 'available'): InhabitantStatus[] => [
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
      ask,
    },
  ];
  const rows = () =>
    screen.getAllByTestId(/^menu-(?!card)/u).map((row) => (row.props['testID'] as string).replace('menu-', ''));
  const closed = () => waitFor(() => expect(screen.queryByLabelText('Message options')).toBeNull());
  const pick = async (words: string, row: string) => {
    await openMenu(words);
    await fireEvent.press(screen.getByTestId(`menu-${row}`));
    await closed();
  };

  it('has the five reactions, Reply and Copy, then what a room adds, then Report', async () => {
    const message = say(1, lena, 'worth a spark', { reactions: [{ kind: 'ha', mine: true, people: [mira] }] });
    const { onReact, onReply } = await show([message], { residents: residents() });
    await openMenu('worth a spark');
    const order = ['reply', 'copy', 'start-topic', 'ask-about', 'ask-other_side', 'ask-challenge', 'useful', 'report'];
    expect(rows()).toEqual(order);
    expect(screen.getByRole('menuitem', { name: 'Ask Vega about this' })).toBeOnTheScreen();
    expect(screen.getByRole('togglebutton', { name: 'Ha' })).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ checked: true }),
    );
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
    expect(onReact).toHaveBeenLastCalledWith(message, 'heart', true);
    await closed();
    await pick('worth a spark', 'reply');
    expect(onReply).toHaveBeenCalledWith(message);
  });

  it('starts a topic, asks Vega about it, argues the other side, challenges it and marks it useful', async () => {
    const message = say(1, lena, 'So the Moon alone explains the tides');
    const calls = await show([message], { residents: residents() });
    await pick('So the Moon alone explains the tides', 'start-topic');
    expect(calls.onStartTopic).toHaveBeenCalledWith(message);
    for (const kind of ['about', 'other_side', 'challenge'] as const) {
      await pick('So the Moon alone explains the tides', `ask-${kind}`);
      expect(calls.onAsk).toHaveBeenLastCalledWith(kind, message.messageId);
    }
    await pick('So the Moon alone explains the tides', 'useful');
    expect(calls.onUseful).toHaveBeenLastCalledWith(message.messageId, true);
  });

  it('takes a mark back, and never offers Useful or Report on one’s own message', async () => {
    const { onUseful } = await show([say(1, lena, 'a clear answer', { usefulByYou: true }), say(2, mira, 'my own')], {
      residents: residents(),
    });
    expect(screen.getByText('You marked this useful')).toBeOnTheScreen();
    await pick('a clear answer', 'useful');
    expect(onUseful).toHaveBeenLastCalledWith(id(101), false);
    await openMenu('my own');
    expect(rows()).toEqual(['reply', 'copy', 'start-topic', 'ask-about', 'ask-other_side', 'ask-challenge']);
  });

  it('keeps the asks and Useful on a resident’s answer, which can be reported too', async () => {
    const answer = say(2, vega, 'It is stranger than dark.', { suggestion: 'explanation' });
    const { onReport } = await show([answer], { residents: residents() });
    await openMenu('It is stranger than dark.');
    expect(rows()).toEqual(expect.arrayContaining(['reply', 'ask-challenge', 'useful', 'report']));
    await fireEvent.press(screen.getByTestId('menu-report'));
    expect(onReport).toHaveBeenCalledWith(answer);
  });

  it('names a resident that cannot be asked now with the reason, and its row does nothing', async () => {
    const { onAsk } = await show([say(1, lena, 'words')], { residents: residents('resting') });
    await openMenu('words');
    expect(screen.getAllByText('Rook is resting for now')).toHaveLength(2);
    expect(screen.getByTestId('menu-ask-challenge')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('menu-ask-challenge'));
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('only copies and reports in a room that is closed', async () => {
    await show([say(1, lena, 'words')], { canPost: false, residents: residents() });
    await openMenu('words');
    expect(rows()).toEqual(['copy', 'report']);
    expect(screen.queryByRole('togglebutton', { name: 'Heart' })).not.toBeOnTheScreen();
  });

  it('copies the words as they were written, so a name in them still names that person', async () => {
    const words = '@lena you were half right';
    const mentions: RoomMention[] = [{ kind: 'person', person: lena, start: 0, length: 5 }];
    await show([say(1, omar, words, { mentions })]);
    await pick('@Lena you were half right', 'copy');
    expect(jest.mocked(setStringAsync)).toHaveBeenLastCalledWith(words);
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
  it('fades into the room’s ground', async () => {
    await show([say(1, lena, 'hello')], { around: (node) => <RoomGround>{node}</RoomGround> });
    expect(screen.getByTestId('foot-band', { includeHiddenElements: true })).toBeTruthy();
  });
});
