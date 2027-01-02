import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import type { InhabitantStatus, OutgoingRoomMessage, ReelAsk } from '@knowscroll/client-core';
import { ROOM_NOT_COVERED_LINE, ROOM_SWATCHES, type RoomMessage } from '@knowscroll/contracts';
import { talkThemes } from '@knowscroll/design-tokens';
import { openMenu, placeViews } from '../conversations/talk-test-places';
import { actionsFor } from './room-message-actions';
import { showRoomMessages } from './room-messages-fixture';

const asha = {
  kind: 'person' as const,
  personId: '0199c000-0000-7000-8000-00000000000a',
  handle: 'ci.asha',
  displayName: 'Asha',
};
const ravi = {
  kind: 'person' as const,
  personId: '0199c000-0000-7000-8000-00000000000b',
  handle: 'ci.ravi',
  displayName: 'Ravi',
};
const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const at = '2026-10-24T08:00:00.000Z';

const text = (sequence: number, author: typeof asha, value: string): RoomMessage => ({
  messageId: id(100 + sequence),
  sequence,
  status: 'available',
  author,
  recordedAt: at,
  body: { kind: 'text', text: value },
});
/** A message of the fixture with the star it earned the room (R3 F4). */
const marked = (
  message: RoomMessage,
  patch: Partial<Pick<Extract<RoomMessage, { status: 'available' }>, 'star'>>,
): RoomMessage => ({ ...(message as Extract<RoomMessage, { status: 'available' }>), ...patch });
const skeptic: RoomMessage = {
  messageId: id(200),
  sequence: 3,
  status: 'available',
  author: { kind: 'ai', residentId: 'r2', role: 'skeptic', colour: 'lilac', name: 'Halley', label: 'AI · Skeptic' },
  recordedAt: at,
  body: { kind: 'text', text: 'Does that assume requests arrive in bursts?' },
  suggestion: 'assumption',
};
const reel = { kind: 'reel' as const, title: 'What one answer costs', summary: '', language: 'en' };
const card: RoomMessage = {
  messageId: id(201),
  sequence: 4,
  status: 'available',
  author: ravi,
  recordedAt: at,
  body: {
    kind: 'content',
    content: { status: 'available', target: { assetId: id(300), assetRevision: 1 }, metadata: reel },
    note: 'look at this',
  },
};

const styleOf = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props['style'] as object) as {
    borderColor?: string;
    backgroundColor?: string;
    color?: string;
  };
const residents: InhabitantStatus[] = [
  {
    residentId: 'r2',
    role: 'skeptic',
    colour: 'lilac',
    name: 'Halley',
    label: 'AI · Skeptic',
    blurb: 'Pushes back on claims',
    ask: 'available',
  },
];
const show = (messages: RoomMessage[], more: Parameters<typeof showRoomMessages>[1] = {}) =>
  showRoomMessages(messages, { ownPersonId: asha.personId, residents, ...more });

beforeEach(placeViews);

describe('room messages', () => {
  it('labels an AI inhabitant before its words and names the kind, as an ordinary message (R3 C1)', async () => {
    await show([text(1, asha, 'More traffic means a bigger bill?'), skeptic]);
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
    expect(screen.getByText('Does that assume requests arrive in bursts?')).toBeOnTheScreen();
    expect(screen.getByText('An assumption to check')).toBeOnTheScreen();
    expect(screen.getByTestId(`challenge-${skeptic.messageId}`)).toBeOnTheScreen();
    // A person's message carries no AI label, and the caller's own is not named.
    expect(screen.queryByText('Asha')).not.toBeOnTheScreen();
  });

  it('offers nothing to challenge under a resident’s fixed "the library does not cover that" line', async () => {
    const gap: RoomMessage = {
      ...skeptic,
      messageId: id(202),
      sequence: 3,
      body: { kind: 'text', text: ROOM_NOT_COVERED_LINE },
    };
    await show([text(1, asha, 'Why does the Moon drift away?'), gap]);
    expect(screen.getByText(ROOM_NOT_COVERED_LINE)).toBeOnTheScreen();
    expect(screen.queryByTestId(`challenge-${gap.messageId}`)).not.toBeOnTheScreen();
    expect(screen.queryByTestId(`other-side-${gap.messageId}`)).not.toBeOnTheScreen();
    expect(actionsFor(gap, asha.personId).canAsk).toBe(false);
    // A person who writes the same words is still a person's message: they can be asked about.
    expect(actionsFor({ ...gap, author: asha }, undefined).canAsk).toBe(true);
  });

  it('draws a resident’s bubble with an edge in the colour its cast row carries, and its label in that colour too', async () => {
    const nova: RoomMessage = {
      ...skeptic,
      messageId: id(201),
      sequence: 4,
      author: {
        kind: 'ai',
        residentId: 'r1',
        role: 'explainer',
        colour: 'cobalt',
        name: 'Nova',
        label: 'AI · Explainer',
      },
    };
    await show([skeptic, nova, text(5, ravi, 'and me?')]);
    expect(styleOf(screen.getByTestId('bubble-3')).borderColor).toBe(ROOM_SWATCHES.lilac);
    expect(styleOf(screen.getByTestId('bubble-4')).borderColor).toBe(ROOM_SWATCHES.cobalt);
    expect(Object.values(ROOM_SWATCHES)).not.toContain(styleOf(screen.getByTestId('bubble-5')).borderColor);
    expect(screen.getAllByTestId('ai-tag').map((tag) => styleOf(tag).backgroundColor)).toEqual([
      ROOM_SWATCHES.lilac,
      ROOM_SWATCHES.cobalt,
    ]);
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'AI, Explainer' })).toBeOnTheScreen();
  });

  it('puts a person’s messages in a run under one name in their colour, with one time, and gives every resident’s its own head', async () => {
    const second: RoomMessage = { ...skeptic, messageId: id(205), sequence: 4 };
    await show([text(1, ravi, 'one'), text(2, ravi, 'two'), skeptic, second]);
    expect(screen.getAllByText('Ravi')).toHaveLength(1);
    expect(styleOf(screen.getByText('Ravi')).color).toBe(talkThemes.sky.nameOf(ravi.personId));
    expect(screen.getAllByTestId('resident-header')).toHaveLength(2);
    expect(screen.getAllByTestId('message-time')).toHaveLength(3);
  });

  it('names the day in a capsule above the messages', async () => {
    await show([text(1, ravi, 'one')]);
    expect(screen.getByText(/^Sat 24 Oct/u)).toBeOnTheScreen();
  });

  it('names a resident beside its label and says why it spoke when it was not asked', async () => {
    const unprompted: RoomMessage = { ...skeptic, trigger: 'overstated_claim' };
    await show([text(1, asha, 'so we have proven it'), unprompted]);
    expect(screen.getByText('Halley')).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
    expect(screen.getByTestId('resident-why')).toHaveTextContent('Asking about something said very strongly');
    // A resident that answered an ask gives no reason: it was asked.
    await show([skeptic]);
    expect(screen.getByTestId('resident-header')).toBeOnTheScreen();
    expect(screen.queryByTestId('resident-why')).not.toBeOnTheScreen();
  });

  describe('a scene the residents held while a person was here', () => {
    const mira = { ...asha, displayName: 'Mira', handle: 'ci.mira' };
    const vega = {
      kind: 'ai' as const,
      residentId: 'r1',
      role: 'explainer' as const,
      colour: 'cobalt' as const,
      name: 'Vega',
      label: 'AI · Explainer',
    };
    const rook = {
      kind: 'ai' as const,
      residentId: 'r2',
      role: 'skeptic' as const,
      colour: 'lilac' as const,
      name: 'Rook',
      label: 'AI · Skeptic',
    };
    const at = (minutes: number) => new Date(Date.UTC(2026, 9, 24, 8, minutes)).toISOString();
    type Available = Extract<RoomMessage, { status: 'available' }>;
    const sceneLine = (
      sequence: number,
      author: typeof vega | typeof rook,
      minutes: number,
      words: string,
    ): Available => ({
      ...skeptic,
      messageId: id(300 + sequence),
      sequence,
      author,
      recordedAt: at(minutes),
      body: { kind: 'text', text: words },
      suggestion: 'conversation',
      trigger: 'scene',
    });
    const scene = (): RoomMessage[] => [
      { ...(text(1, mira, 'hi all') as Available), recordedAt: at(0) },
      sceneLine(2, vega, 6, 'Found this in the library: a black hole pulls no harder than a star.'),
      sceneLine(3, rook, 7, 'From far away, yes. Up close is where people get it wrong.'),
      {
        ...sceneLine(4, rook, 8, '@Mira you read How Stars Age. Does Part 2 say the Sun could become one?'),
        mentions: [{ kind: 'person', person: mira, start: 0, length: 5 }],
        mentionsYou: true,
      },
    ];

    it('names each speaker with the ring in its own colour, and says how long the room was quiet above the first line', async () => {
      await show(scene());
      expect(screen.getByText('Quiet for 6 minutes')).toBeOnTheScreen();
      expect(screen.getAllByText('Vega')).toHaveLength(1);
      expect(screen.getAllByText('Rook')).toHaveLength(2);
      expect(screen.getAllByRole('img', { name: 'resident, AI' })).toHaveLength(3);
      const edges = ['bubble-2', 'bubble-3', 'bubble-4'].map(
        (bubble) => styleOf(screen.getByTestId(bubble)).borderColor,
      );
      expect(edges).toEqual([ROOM_SWATCHES.cobalt, ROOM_SWATCHES.lilac, ROOM_SWATCHES.lilac]);
    });

    it('puts the line that asks the reader in on the yellow band and says that it asks a person in', async () => {
      await show(scene());
      expect(screen.getAllByText('Mentions you')).toHaveLength(1);
      const reasons = screen.getAllByTestId('resident-why').map((node) => node.props.children as string);
      expect(reasons).toEqual([
        'Talking it over while you are here',
        'Talking it over while you are here',
        'Asks a person in',
      ]);
      expect(styleOf(screen.getByTestId('mention-band')).backgroundColor).toBe(talkThemes.sky.mentionBand);
      // The bubble itself stays a resident's.
      expect(styleOf(screen.getByTestId('bubble-4')).borderColor).toBe(ROOM_SWATCHES.lilac);
    });

    it('ends with "Residents wait for a person now", until a person speaks', async () => {
      await show(scene());
      expect(screen.getByTestId('residents-wait')).toHaveTextContent('Residents wait for a person now');
      await show([...scene(), { ...(text(5, mira, 'yes it says so') as Available), recordedAt: at(10) }]);
      expect(screen.queryByTestId('residents-wait')).not.toBeOnTheScreen();
    });

    it('says the room opened above a welcome', async () => {
      await show([
        { ...sceneLine(1, vega, 0, 'Welcome, all five of you. What would you see?'), trigger: 'room_opened' },
      ]);
      expect(screen.getByTestId('resident-why')).toHaveTextContent('The room opened');
    });
  });

  it('folds a resident’s unprompted message into one line for a Quieter reader, with the words one tap away', async () => {
    const folded: RoomMessage = { ...skeptic, trigger: 'unanswered_question', folded: true };
    await show([text(1, asha, 'Why do we have seasons?'), folded]);
    expect(screen.getByText('Halley added something.')).toBeOnTheScreen();
    expect(screen.queryByText('Does that assume requests arrive in bursts?')).not.toBeOnTheScreen();
    expect(screen.queryByRole('text', { name: 'AI, Skeptic' })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('resident-show'));
    expect(screen.getByText('Does that assume requests arrive in bursts?')).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
  });

  it('draws nothing at all for what a resident said on its own to a reader whose AI is Off', async () => {
    await show([
      text(1, asha, 'Why do we have seasons?'),
      { messageId: id(110), sequence: 2, status: 'muted' },
      text(3, ravi, 'good question'),
    ]);
    expect(screen.getByText('Why do we have seasons?')).toBeOnTheScreen();
    expect(screen.getByText('good question')).toBeOnTheScreen();
    expect(screen.queryByTestId('message-2')).not.toBeOnTheScreen();
    expect(screen.queryByText(/added something/)).not.toBeOnTheScreen();
    expect(screen.queryByText(/AI/)).not.toBeOnTheScreen();
  });

  it('names other people above their words and shows removed and deleted messages as markers that keep their place', async () => {
    await show([
      text(1, ravi, 'hello'),
      { messageId: id(102), sequence: 2, status: 'removed' },
      { messageId: id(103), sequence: 3, status: 'unavailable' },
    ]);
    expect(screen.getByText('Ravi')).toBeOnTheScreen();
    expect(screen.getByText('Message removed by the team')).toBeOnTheScreen();
    expect(screen.getByText('Message removed')).toBeOnTheScreen();
  });

  it('draws "+1 star for the room" under an answer that earned one, with its place among the seven (R3 F4)', async () => {
    await show([marked(text(1, ravi, 'A clear answer'), { star: { place: 6 } }), text(2, ravi, 'Just chat')]);
    expect(screen.getAllByTestId('star-card')).toHaveLength(1);
    expect(screen.getByText('+1 star for the room')).toBeOnTheScreen();
    expect(screen.getByText('Someone found this answer useful. Star 6 of 7.')).toBeOnTheScreen();
    // It names nobody: who marked an answer is never said.
    expect(screen.queryByText(/marked by|found by/i)).not.toBeOnTheScreen();
  });

  it('collapses a message from someone the reader blocked into a marker that keeps its place and shows no words', async () => {
    await show([text(1, ravi, 'hello'), { messageId: id(104), sequence: 2, status: 'blocked' }]);
    expect(screen.getByText('A message from someone you blocked')).toBeOnTheScreen();
    expect(screen.queryByTestId('message-2')).not.toBeOnTheScreen();
  });

  it('starts a thread from the button on a shared card, and from its menu', async () => {
    const { onStartThread } = await show([card]);
    await fireEvent.press(screen.getByTestId('start-thread'));
    expect(onStartThread).toHaveBeenLastCalledWith(card.messageId);
    onStartThread.mockClear();
    await openMenu('What one answer costs');
    await fireEvent.press(screen.getByTestId('menu-start-thread'));
    expect(onStartThread).toHaveBeenLastCalledWith(card.messageId);
  });

  it('offers no thread from a shared card in a room that is closed, where none can be started', async () => {
    await show([card], { canPost: false });
    expect(screen.queryByTestId('start-thread')).toBeNull();
    await openMenu('What one answer costs');
    expect(screen.queryByTestId('menu-start-thread')).toBeNull();
  });

  it('asks for the other side of a resident’s answer, and for a challenge, with the buttons under it', async () => {
    const { onAsk } = await show([skeptic]);
    await fireEvent.press(screen.getByTestId(`challenge-${skeptic.messageId}`));
    expect(onAsk).toHaveBeenLastCalledWith('challenge', skeptic.messageId);
    await fireEvent.press(screen.getByTestId(`other-side-${skeptic.messageId}`));
    expect(onAsk).toHaveBeenLastCalledWith('other_side', skeptic.messageId);
    onAsk.mockClear();
    await show([skeptic], { canPost: false, onAsk });
    await fireEvent.press(screen.getAllByTestId(`challenge-${skeptic.messageId}`).at(-1)!);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('decides the actions from the message and whose message it is', () => {
    expect(actionsFor(card, asha.personId)).toEqual({
      canStartThread: true,
      canStartTopic: false,
      canAsk: true,
      canUseful: true,
      canReport: true,
    });
    expect(actionsFor(text(1, ravi, 'x'), asha.personId)).toEqual({
      canStartThread: false,
      canStartTopic: true,
      canAsk: true,
      canUseful: true,
      canReport: true,
    });
    // Your own words can be asked about and started from, but not marked Useful or reported.
    expect(actionsFor(text(1, asha, 'x'), asha.personId)).toEqual({
      canStartThread: false,
      canStartTopic: true,
      canAsk: true,
      canUseful: false,
      canReport: false,
    });
    expect(actionsFor({ messageId: id(1), sequence: 1, status: 'unavailable' }, asha.personId)).toEqual({
      canStartThread: false,
      canStartTopic: false,
      canAsk: false,
      canUseful: false,
      canReport: false,
    });
    // A resident's answer can be reported, marked Useful, challenged and made a topic.
    expect(actionsFor(skeptic, asha.personId)).toMatchObject({
      canReport: true,
      canUseful: true,
      canAsk: true,
    });
    // A card a topic left is opened, not asked about, marked or started from.
    const topicCard = {
      ...text(7, ravi, 'x'),
      body: { kind: 'topic' as const, topic: { discussionId: id(300), title: 'A topic' } },
    } as RoomMessage;
    expect(actionsFor(topicCard, asha.personId)).toMatchObject({
      canStartTopic: false,
      canAsk: false,
      canUseful: false,
    });
  });
});

describe('Make it a Reel under a Scroll card (v6 5.7)', () => {
  type Card = Extract<RoomMessage, { status: 'available' }>;
  const scroll = { kind: 'scroll' as const, title: 'What Happens Inside a Black Hole', summary: '', language: 'en' };
  const scrollCard = (reel: Card['reel'] | undefined): RoomMessage => ({
    messageId: id(210),
    sequence: 5,
    status: 'available',
    author: ravi,
    recordedAt: at,
    body: {
      kind: 'content',
      content: { status: 'available', target: { assetId: id(310), assetRevision: 1 }, metadata: scroll },
    },
    ...(reel === undefined ? {} : { reel }),
  });
  const madeReel = { assetId: id(320), assetRevision: 1 };

  it('offers the button only when the card can be asked about, and asks for exactly that card', async () => {
    const onRequestReel = jest.fn();
    await show([scrollCard({ state: 'can_ask' })], { onRequestReel });
    await fireEvent.press(screen.getByRole('button', { name: 'Make it a Reel' }));
    expect(onRequestReel).toHaveBeenCalledWith(id(210));
  });

  it('draws no button for a card with no Reel answer, a card of a Reel, or a room nobody can post in', async () => {
    const onRequestReel = jest.fn();
    await show([scrollCard(undefined), card], { onRequestReel });
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
    await show([scrollCard({ state: 'can_ask' })], { canPost: false });
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
  });

  it('shows each state of a live request in its own words in place of the button', async () => {
    const onRequestReel = jest.fn();
    await show([scrollCard({ state: 'queued', ahead: 1 })], { onRequestReel });
    expect(screen.getByText('In the queue, 1 ahead of yours')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
    await show([scrollCard({ state: 'making' })], { onRequestReel });
    expect(screen.getByText('Being made, about 15 to 25 minutes')).toBeOnTheScreen();
    await show([scrollCard({ state: 'unavailable_here' })], { onRequestReel });
    expect(screen.getByText('Reels can’t be made here yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
  });

  it('says a Reel could not be made today because it did not pass its check, and offers no button', async () => {
    await show([scrollCard({ state: 'failed' })], { onRequestReel: jest.fn() });
    expect(screen.getByText('Could not make this one')).toBeOnTheScreen();
    expect(screen.getByText('It didn’t pass its check')).toBeOnTheScreen();
    expect(screen.queryByText('Nothing was used up')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
  });

  it('opens a Reel that is ready in the Reel player', async () => {
    const onOpenReel = jest.fn();
    await show([scrollCard({ state: 'ready', reel: madeReel })], { onOpenReel });
    await fireEvent.press(screen.getByRole('button', { name: 'Open the Reel' }));
    expect(onOpenReel).toHaveBeenCalledWith(madeReel.assetId);
  });

  it('puts the words of a refused ask under the card that was asked about, and only that card', async () => {
    const ask: ReelAsk = { messageId: id(210), outcome: { kind: 'refused', reason: 'person_limit', limit: 2 } };
    const other: RoomMessage = { ...(scrollCard({ state: 'can_ask' }) as Card), messageId: id(211), sequence: 6 };
    await show([scrollCard({ state: 'can_ask' }), other], { onRequestReel: jest.fn(), reelAsk: ask });
    expect(screen.getAllByText('You’ve asked for 2 Reels today')).toHaveLength(1);
    // The ask can be made again later, so the button stays.
    expect(screen.getAllByRole('button', { name: 'Make it a Reel' })).toHaveLength(2);
  });

  it('shows the ask as busy while it is in flight, so a second press cannot send it twice', async () => {
    const onRequestReel = jest.fn();
    const ask: ReelAsk = { messageId: id(210), outcome: 'asking' };
    await show([scrollCard({ state: 'can_ask' })], { onRequestReel, reelAsk: ask });
    await fireEvent.press(screen.getByRole('button', { name: /Make it a Reel/ }));
    expect(onRequestReel).not.toHaveBeenCalled();
  });

  describe('the card the queue posts', () => {
    const reelCard = (patch: Partial<Extract<RoomMessage, { status: 'reel_card' }>> = {}): RoomMessage => ({
      messageId: id(220),
      sequence: 7,
      status: 'reel_card',
      recordedAt: at,
      card: {
        state: 'ready',
        reel: {
          status: 'available',
          target: madeReel,
          metadata: { kind: 'reel', title: 'A Reel of the black hole', summary: '', language: 'en' },
        },
      },
      ...patch,
    });

    it('shows the Reel, who asked for it, and opens it in the Reel player', async () => {
      const onOpenReel = jest.fn();
      await show([reelCard({ askedBy: ravi })], { onOpenReel });
      expect(screen.getByText('A Reel of the black hole')).toBeOnTheScreen();
      expect(screen.getByText('Ravi asked for the Reel')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
      expect(onOpenReel).toHaveBeenCalledWith(madeReel.assetId);
    });

    it('says nothing of who asked when the server named nobody', async () => {
      await show([reelCard()], { onOpenReel: jest.fn() });
      expect(screen.getByText('A Reel of the black hole')).toBeOnTheScreen();
      expect(screen.queryByText(/asked for the Reel/)).not.toBeOnTheScreen();
    });

    const failedCard = (engineRan: boolean) =>
      reelCard({
        card: {
          state: 'failed',
          scroll: { status: 'available', target: { assetId: id(310), assetRevision: 1 }, metadata: scroll },
          engineRan,
        },
      });

    it('says a Reel could not be made before anything ran, names the Scroll, and that nothing was used up', async () => {
      await show([failedCard(false)], { onOpenReel: jest.fn() });
      expect(screen.getByText('Could not make this one')).toBeOnTheScreen();
      expect(screen.getByText('What Happens Inside a Black Hole')).toBeOnTheScreen();
      expect(screen.getByText('Nothing was used up')).toBeOnTheScreen();
      expect(screen.queryByText('It didn’t pass its check')).not.toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Open' })).not.toBeOnTheScreen();
      expect(screen.queryByText('Message removed')).not.toBeOnTheScreen();
    });

    it('says a Reel did not pass its check when the engine had run, and does not claim nothing was used', async () => {
      await show([failedCard(true)], { onOpenReel: jest.fn() });
      expect(screen.getByText('Could not make this one')).toBeOnTheScreen();
      expect(screen.getByText('What Happens Inside a Black Hole')).toBeOnTheScreen();
      expect(screen.getByText('It didn’t pass its check')).toBeOnTheScreen();
      expect(screen.queryByText('Nothing was used up')).not.toBeOnTheScreen();
    });
  });
});

describe('what the reader is sending', () => {
  const quoted = text(1, ravi, 'is it dark, then?');
  const entry = (patch: Partial<OutgoingRoomMessage>): OutgoingRoomMessage => ({
    commandId: id(700),
    body: { kind: 'text', text: 'stranger than dark' },
    status: 'sending',
    ...patch,
  });

  it('stands at the end with its quote while it goes, and can be tried again when it did not', async () => {
    const { again, controller } = await show([quoted], { state: { outgoing: [entry({ replyTo: quoted.messageId })] } });
    expect(screen.getByText('stranger than dark')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Reply to Ravi: is it dark, then\?/u)).toBeOnTheScreen();
    await again([quoted], { outgoing: [entry({ status: 'unconfirmed' })] });
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(controller.retry).toHaveBeenCalledWith(id(700));
  });

  it('says a card is being shared', async () => {
    await show([], {
      state: {
        outgoing: [entry({ body: { kind: 'content', target: { assetId: id(300), assetRevision: 1 } } as never })],
      },
    });
    expect(screen.getByText('Sharing…')).toBeOnTheScreen();
  });

  it('offers to send a refused reply without its quote once what it answered is gone', async () => {
    const gone: RoomMessage = { messageId: quoted.messageId, sequence: 1, status: 'removed' };
    const { controller } = await show([gone], {
      state: { outgoing: [entry({ status: 'not_sent', replyTo: quoted.messageId })] },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Send without it' }));
    expect(controller.sendWithoutQuote).toHaveBeenCalledWith(id(700));
  });
});

describe('a room with nothing in it yet', () => {
  it('says it is quiet, until something is said', async () => {
    const { again } = await show([]);
    expect(screen.getByText('It’s quiet here right now')).toBeOnTheScreen();
    await again([text(1, ravi, 'hello')]);
    expect(screen.queryByText('It’s quiet here right now')).not.toBeOnTheScreen();
  });

  it('is quiet too when all there is cannot be shown', async () => {
    await show([{ messageId: id(110), sequence: 2, status: 'muted' }]);
    expect(screen.getByText('It’s quiet here right now')).toBeOnTheScreen();
  });
});
