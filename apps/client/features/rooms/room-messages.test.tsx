import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReelAsk, RoomDiscussionController, RoomDiscussionState } from '@knowscroll/client-core';
import { ROOM_NOT_COVERED_LINE, ROOM_SWATCHES, type RoomKit, type RoomMessage } from '@knowscroll/contracts';
import { content } from '@knowscroll/design-tokens';
import { DisplayProvider } from '@knowscroll/ui';
import { actionsFor, RoomMessages, type RoomMessagesProps } from './room-messages';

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

/** The flattened style of a rendered view, for the two things the tests read from it. */
const styleOf = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props['style'] as object) as {
    borderStyle?: string;
    borderLeftColor?: string;
    backgroundColor?: string;
  };

const state = (messages: RoomMessage[], patch: Partial<RoomDiscussionState> = {}): RoomDiscussionState => ({
  phase: 'ready',
  view: undefined,
  messages,
  outgoing: [],
  hasOlder: false,
  loadingOlder: false,
  offline: false,
  asking: false,
  ...patch,
});
const controller = {
  loadOlder: jest.fn(),
  retry: jest.fn(),
  dismiss: jest.fn(),
} as unknown as RoomDiscussionController;

async function show(
  messages: RoomMessage[],
  role: 'member' | 'moderator' = 'member',
  more: Partial<RoomMessagesProps> = {},
) {
  const onActions = jest.fn();
  const onStartThread = jest.fn();
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <RoomMessages
        state={state(messages)}
        controller={controller}
        role={role}
        ownPersonId={asha.personId}
        episodes={[]}
        series={false}
        scrollRef={{ current: null }}
        onScroll={() => undefined}
        onOpenSnippet={() => undefined}
        onStartThread={onStartThread}
        onActions={onActions}
        {...more}
      />
    </DisplayProvider>,
  );
  return { onActions, onStartThread };
}

describe('room messages', () => {
  it('labels an AI inhabitant before its words and names the kind, as an ordinary message with no suggestion box (R3 C1)', async () => {
    await show([text(1, asha, 'More traffic means a bigger bill?'), skeptic]);
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
    expect(screen.getByText('Does that assume requests arrive in bursts?')).toBeOnTheScreen();
    expect(screen.getByText('An assumption to check')).toBeOnTheScreen();
    // R3 drops the dotted suggestion box and its footnote; the label, and the buttons that ask for more, stay.
    expect(screen.queryByText('A suggestion. Nothing is made unless someone chooses it.')).not.toBeOnTheScreen();
    expect(styleOf(screen.getByTestId('ai-message')).borderStyle).not.toBe('dotted');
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
    expect(actionsFor(gap, 'member', asha.personId).canAsk).toBe(false);
    // A person who writes the same words is still a person's message: they can be asked about.
    expect(actionsFor({ ...gap, author: asha }, 'member', undefined).canAsk).toBe(true);
  });

  it('draws a resident’s edge in the colour its cast row carries, not the room’s palette, and the label stays whatever the colour', async () => {
    const kit: RoomKit = {
      version: 'station-kit.v1',
      palette: { ground: 'paper', accent: 'rust', ink: 'soot' },
      emblem: { frame: 'arch', glyph: 'hourglass' },
      motif: 'chalk-lines',
      motion: 'pan',
      cast: { explainer: 'book', skeptic: 'gear' },
    };
    const nova: RoomMessage = {
      ...skeptic,
      messageId: id(201),
      sequence: 4,
      author: { kind: 'ai', residentId: 'r1', role: 'explainer', colour: 'sun', name: 'Nova', label: 'AI · Explainer' },
    };
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <RoomMessages
          state={state([skeptic, nova], { view: { room: { identity: { kit } } } as never })}
          controller={controller}
          role="member"
          ownPersonId={asha.personId}
          episodes={[]}
          series={false}
          scrollRef={{ current: null }}
          onScroll={() => undefined}
          onOpenSnippet={() => undefined}
          onStartThread={() => undefined}
          onActions={() => undefined}
        />
      </DisplayProvider>,
    );
    const [halley, explainer] = screen.getAllByTestId('ai-message').map(styleOf);
    expect(halley?.borderLeftColor).toBe(ROOM_SWATCHES.lilac);
    expect(explainer?.borderLeftColor).toBe(ROOM_SWATCHES.sun);
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'AI, Explainer' })).toBeOnTheScreen();
  });

  it('names a resident beside its label and says why it spoke when it was not asked', async () => {
    const unprompted: RoomMessage = { ...skeptic, trigger: 'overstated_claim' };
    await show([text(1, asha, 'so we have proven it'), unprompted]);
    expect(screen.getByText('Halley')).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'AI, Skeptic' })).toBeOnTheScreen();
    expect(screen.getByTestId('resident-why')).toHaveTextContent('Asking about something said very strongly');
    // A resident that answered an ask gives no reason: it was asked.
    await show([skeptic]);
    expect(screen.getAllByTestId('resident-header').length).toBeGreaterThan(0);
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

    it('names each speaker in its own colour with the ring, and says how long the room was quiet above the first line', async () => {
      await show(scene());
      expect(screen.getByText('Quiet for 6 minutes')).toBeOnTheScreen();
      expect(screen.getAllByText('Vega')).toHaveLength(1);
      expect(screen.getAllByText('Rook')).toHaveLength(2);
      expect(screen.getAllByRole('img', { name: 'resident, AI' })).toHaveLength(3);
      const edges = screen.getAllByTestId('ai-message').map((node) => styleOf(node).borderLeftColor);
      expect(edges).toEqual([ROOM_SWATCHES.cobalt, ROOM_SWATCHES.lilac, ROOM_SWATCHES.lilac]);
      const inkOf = (node: { props: Record<string, unknown> }) =>
        (StyleSheet.flatten(node.props['style'] as object) as { color?: string }).color;
      // A swatch that reads on the page is the name's colour; one too pale for words (lilac on paper) leaves the name in ink.
      expect(inkOf(screen.getByText('Vega'))).toBe(ROOM_SWATCHES.cobalt);
      expect(inkOf(screen.getAllByText('Rook')[0]!)).toBe(content.ink);
    });

    it('tints the line that asks the reader in "Mentions you" and says that it asks a person in', async () => {
      await show(scene());
      expect(screen.getAllByText('Mentions you')).toHaveLength(1);
      const reasons = screen.getAllByTestId('resident-why').map((node) => node.props.children as string);
      expect(reasons).toEqual([
        'Talking it over while you are here',
        'Talking it over while you are here',
        'Asks a person in',
      ]);
      const closingBubble = styleOf(screen.getAllByTestId('ai-message')[2]!);
      expect(closingBubble.backgroundColor).toBe(content.highlight);
      expect(closingBubble.borderLeftColor).toBe(ROOM_SWATCHES.lilac);
      expect(styleOf(screen.getAllByTestId('ai-message')[1]!)).not.toHaveProperty('backgroundColor', content.highlight);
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
    expect(screen.getByText('Message removed by the moderator')).toBeOnTheScreen();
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
    // Only the message that is still shown has options (to report it); the marker has none.
    expect(screen.getAllByRole('button', { name: 'Message options' })).toHaveLength(1);
  });

  it('keeps a blocked author’s words collapsed for a moderator, with a way to show them and still moderate', async () => {
    const blockedByYou: RoomMessage = {
      messageId: id(102),
      sequence: 2,
      status: 'available',
      author: ravi,
      recordedAt: at,
      body: { kind: 'text', text: 'WORDS TO MODERATE' },
      blockedByYou: true,
    };
    const moderator = await show([text(1, asha, 'hello'), blockedByYou], 'moderator');
    // Collapsed: no words and no name, but the options to remove it are there without reading it.
    expect(screen.getByText('A message from someone you blocked')).toBeOnTheScreen();
    expect(screen.queryByText('WORDS TO MODERATE')).not.toBeOnTheScreen();
    expect(screen.queryByText('Ravi')).not.toBeOnTheScreen();
    // A moderator has options on every message; the collapsed one's are the second.
    await fireEvent(screen.getByTestId('message-2'), 'hoverIn');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Message options' })[1]!);
    expect(moderator.onActions).toHaveBeenCalledWith(blockedByYou);
    // Shown for moderation on request, and put away again.
    await fireEvent.press(screen.getByTestId(`show-blocked-${blockedByYou.messageId}`));
    expect(screen.getByText('WORDS TO MODERATE')).toBeOnTheScreen();
    expect(screen.getByText('You blocked this person. Shown for moderation.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Hide again' }));
    expect(screen.queryByText('WORDS TO MODERATE')).not.toBeOnTheScreen();
  });

  it('offers message options on every message that can be started from, asked about or reported, and on no marker', async () => {
    const member = await show([
      text(1, ravi, 'plain'),
      card,
      text(5, asha, 'mine'),
      { messageId: id(110), sequence: 6, status: 'unavailable' },
    ]);
    // Another person's message and a card, and your own words too (you can ask about or start a topic from them).
    expect(screen.getAllByRole('button', { name: 'Message options' })).toHaveLength(3);
    await fireEvent(screen.getByTestId('message-4'), 'hoverIn');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Message options' })[1]!);
    expect(member.onActions).toHaveBeenCalledWith(card);
    await fireEvent.press(screen.getByTestId('start-thread'));
    expect(member.onStartThread).toHaveBeenCalledWith(card.messageId);
  });

  it('lets a member report an AI inhabitant’s message, which has no person to block', async () => {
    const member = await show([skeptic]);
    expect(screen.getAllByRole('button', { name: 'Message options' })).toHaveLength(1);
    await fireEvent(screen.getByTestId('message-3'), 'longPress');
    expect(member.onActions).toHaveBeenCalledWith(skeptic);
  });

  it('keeps ⋯ off the message until the pointer is over it or the control has focus, yet in the page for assistive tech', async () => {
    await show([card]);
    const options = () => screen.getByRole('button', { name: 'Message options' });
    const wrapper = () => screen.getByTestId('message-options-4');
    expect(options()).toBeOnTheScreen();
    expect(wrapper()).toHaveStyle({ opacity: 0 });
    const line = screen.getByTestId('message-4');
    await fireEvent(line, 'hoverIn');
    expect(wrapper()).not.toHaveStyle({ opacity: 0 });
    await fireEvent(line, 'hoverOut');
    expect(wrapper()).toHaveStyle({ opacity: 0 });
    // Tabbing to the control itself reveals it: focus is the button's, not the line's.
    await fireEvent(options(), 'focus');
    expect(wrapper()).not.toHaveStyle({ opacity: 0 });
    await fireEvent(options(), 'blur');
    expect(wrapper()).toHaveStyle({ opacity: 0 });
  });

  it('opens the same options with a long press on the message', async () => {
    const plain = text(1, ravi, 'plain');
    const member = await show([plain, card, text(5, asha, 'mine')]);
    await fireEvent(screen.getByTestId('message-4'), 'longPress');
    expect(member.onActions).toHaveBeenCalledWith(card);
    // Another person's plain message can be reported, so it has the options too.
    await fireEvent(screen.getByTestId('message-1'), 'longPress');
    expect(member.onActions).toHaveBeenCalledWith(plain);
    // Your own words can be asked about and started from too.
    await fireEvent(screen.getByTestId('message-5'), 'longPress');
    expect(member.onActions).toHaveBeenCalledTimes(3);
  });

  it('gives a moderator the options on every message but never on a deleted account’s', async () => {
    await show(
      [
        text(1, ravi, 'plain'),
        { messageId: id(102), sequence: 2, status: 'removed' },
        { messageId: id(103), sequence: 3, status: 'unavailable' },
      ],
      'moderator',
    );
    expect(screen.getAllByRole('button', { name: 'Message options' })).toHaveLength(2);
  });

  it('decides the actions from the message, the role and whose message it is', () => {
    expect(actionsFor(card, 'member', asha.personId)).toEqual({
      canStartThread: true,
      canStartTopic: false,
      canAsk: true,
      canUseful: true,
      canModerate: false,
      canReport: true,
    });
    expect(actionsFor(text(1, ravi, 'x'), 'moderator', asha.personId)).toEqual({
      canStartThread: false,
      canStartTopic: true,
      canAsk: true,
      canUseful: true,
      canModerate: true,
      canReport: true,
    });
    // Your own words can be asked about and started from, but not marked Useful or reported.
    expect(actionsFor(text(1, asha, 'x'), 'member', asha.personId)).toEqual({
      canStartThread: false,
      canStartTopic: true,
      canAsk: true,
      canUseful: false,
      canModerate: false,
      canReport: false,
    });
    expect(actionsFor({ messageId: id(1), sequence: 1, status: 'unavailable' }, 'moderator', asha.personId)).toEqual({
      canStartThread: false,
      canStartTopic: false,
      canAsk: false,
      canUseful: false,
      canModerate: false,
      canReport: false,
    });
    // A resident's answer can be reported, marked Useful, challenged and made a topic.
    expect(actionsFor(skeptic, 'member', asha.personId)).toMatchObject({
      canReport: true,
      canUseful: true,
      canAsk: true,
    });
    // A card a topic left is opened, not asked about, marked or started from.
    const topicCard = {
      ...text(7, ravi, 'x'),
      body: { kind: 'topic' as const, topic: { discussionId: id(300), title: 'A topic' } },
    } as RoomMessage;
    expect(actionsFor(topicCard, 'member', asha.personId)).toMatchObject({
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
    await show([scrollCard({ state: 'can_ask' })], 'member', { onRequestReel });
    await fireEvent.press(screen.getByRole('button', { name: 'Make it a Reel' }));
    expect(onRequestReel).toHaveBeenCalledWith(id(210));
  });

  it('draws no button for a card with no Reel answer, a card of a Reel, or a room nobody can post in', async () => {
    const onRequestReel = jest.fn();
    await show([scrollCard(undefined), card], 'member', { onRequestReel });
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
    await show([scrollCard({ state: 'can_ask' })], 'member', {});
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
  });

  it('shows each state of a live request in its own words in place of the button', async () => {
    const onRequestReel = jest.fn();
    await show([scrollCard({ state: 'queued', ahead: 1 })], 'member', { onRequestReel });
    expect(screen.getByText('In the queue, 1 ahead of yours')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
    await show([scrollCard({ state: 'making' })], 'member', { onRequestReel });
    expect(screen.getByText('Being made, about 15 to 25 minutes')).toBeOnTheScreen();
    await show([scrollCard({ state: 'unavailable_here' })], 'member', { onRequestReel });
    expect(screen.getByText('Reels can’t be made here yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
  });

  it('says a Reel could not be made today because it did not pass its check, and offers no button', async () => {
    await show([scrollCard({ state: 'failed' })], 'member', { onRequestReel: jest.fn() });
    expect(screen.getByText('Could not make this one')).toBeOnTheScreen();
    expect(screen.getByText('It didn’t pass its check')).toBeOnTheScreen();
    expect(screen.queryByText('Nothing was used up')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Make it a Reel' })).not.toBeOnTheScreen();
  });

  it('opens a Reel that is ready in the Reel player', async () => {
    const onOpenReel = jest.fn();
    await show([scrollCard({ state: 'ready', reel: madeReel })], 'member', { onOpenReel });
    await fireEvent.press(screen.getByRole('button', { name: 'Open the Reel' }));
    expect(onOpenReel).toHaveBeenCalledWith(madeReel.assetId);
  });

  it('puts the words of a refused ask under the card that was asked about, and only that card', async () => {
    const ask: ReelAsk = { messageId: id(210), outcome: { kind: 'refused', reason: 'person_limit', limit: 2 } };
    const other: RoomMessage = { ...(scrollCard({ state: 'can_ask' }) as Card), messageId: id(211), sequence: 6 };
    await show([scrollCard({ state: 'can_ask' }), other], 'member', { onRequestReel: jest.fn(), reelAsk: ask });
    expect(screen.getAllByText('You’ve asked for 2 Reels today')).toHaveLength(1);
    // The ask can be made again later, so the button stays.
    expect(screen.getAllByRole('button', { name: 'Make it a Reel' })).toHaveLength(2);
  });

  it('shows the ask as busy while it is in flight, so a second press cannot send it twice', async () => {
    const onRequestReel = jest.fn();
    const ask: ReelAsk = { messageId: id(210), outcome: 'asking' };
    await show([scrollCard({ state: 'can_ask' })], 'member', { onRequestReel, reelAsk: ask });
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
      await show([reelCard({ askedBy: ravi })], 'member', { onOpenReel });
      expect(screen.getByText('A Reel of the black hole')).toBeOnTheScreen();
      expect(screen.getByText('Ravi asked for the Reel')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
      expect(onOpenReel).toHaveBeenCalledWith(madeReel.assetId);
    });

    it('says nothing of who asked when the server named nobody', async () => {
      await show([reelCard()], 'member', { onOpenReel: jest.fn() });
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
      await show([failedCard(false)], 'member', { onOpenReel: jest.fn() });
      expect(screen.getByText('Could not make this one')).toBeOnTheScreen();
      expect(screen.getByText('What Happens Inside a Black Hole')).toBeOnTheScreen();
      expect(screen.getByText('Nothing was used up')).toBeOnTheScreen();
      expect(screen.queryByText('It didn’t pass its check')).not.toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Open' })).not.toBeOnTheScreen();
      expect(screen.queryByText('Message removed')).not.toBeOnTheScreen();
    });

    it('says a Reel did not pass its check when the engine had run, and does not claim nothing was used', async () => {
      await show([failedCard(true)], 'member', { onOpenReel: jest.fn() });
      expect(screen.getByText('Could not make this one')).toBeOnTheScreen();
      expect(screen.getByText('What Happens Inside a Black Hole')).toBeOnTheScreen();
      expect(screen.getByText('It didn’t pass its check')).toBeOnTheScreen();
      expect(screen.queryByText('Nothing was used up')).not.toBeOnTheScreen();
    });
  });
});
