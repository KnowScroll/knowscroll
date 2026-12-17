import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ScenarioCard, ThreadMessage } from '@knowscroll/contracts';
import type { ContentThreadController, ContentThreadState } from '@knowscroll/client-core';
import { personColourOf, talkThemes } from '@knowscroll/design-tokens';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { MadeToOrderContext, type MadeToOrderState } from '../../providers/made-to-order';
import { placeViews } from '../conversations/talk-test-places';
import type { FollowEnd } from '../conversations/use-follow-end';
import type { OpenFound } from '../talk-search/use-open-found';
import { ThreadMessages, type ThreadMessagesProps } from './thread-messages';

/**
 * What if and Another perspective in a thread, and the branch cards they make, are drawn only while the API says the Scrolls
 * made to order are on (D-436). Off, the thread is the thread without them: the messages, in the order they were said.
 */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const asha = { kind: 'person' as const, personId: id(90), handle: 'ci.asha', displayName: 'Asha' };
const ravi = { kind: 'person' as const, personId: id(91), handle: 'ci.ravi', displayName: 'Ravi' };
const text: ThreadMessage = {
  messageId: id(1),
  sequence: 1,
  status: 'available',
  author: ravi,
  recordedAt: '2026-10-24T10:00:00.000Z',
  body: { kind: 'text', text: 'Why does it cost so much?' },
};
const moment: ThreadMessage = {
  messageId: id(2),
  sequence: 2,
  status: 'available',
  author: ravi,
  recordedAt: '2026-10-24T10:05:00.000Z',
  body: {
    kind: 'snippet',
    snippet: {
      kind: 'reel_range',
      startMs: 1000,
      endMs: 9000,
      content: {
        status: 'available',
        target: { assetId: id(5), assetRevision: 1 },
        metadata: { kind: 'reel', title: 'Serving costs', summary: '', language: 'en' },
      },
    },
  },
} as unknown as ThreadMessage;
const branch: ScenarioCard = {
  nodeId: id(100),
  kind: 'what_if',
  origin: 'root',
  title: 'What happens at ten times the traffic?',
  changes: [],
  kept: [],
  hypothetical: true,
  speculative: false,
  assumptions: [],
  status: 'preparing',
  revision: 1,
  createdAt: '2026-10-24T10:02:00.000Z',
};

const state = {
  messages: [text, moment],
  invites: [],
  outgoing: [],
  episodes: [],
  sequence: 'single',
  hasOlder: false,
  loadingOlder: false,
  wishes: [],
} as unknown as ContentThreadState;

const atEnd: FollowEnd = {
  ref: { current: null },
  onScroll: jest.fn(),
  onContentSizeChange: jest.fn(),
  onLayout: jest.fn(),
  follow: jest.fn(),
  atEnd: () => true,
  openAt: jest.fn(),
  away: false,
  centre: jest.fn((_row, _under, placed: () => void) => placed()),
  toLatest: jest.fn(),
};
const notSearched: OpenFound = { found: undefined, fresh: false, waits: false, failed: false, again: jest.fn() };

beforeEach(placeViews);

async function show(
  value: MadeToOrderState,
  theme: 'sky' | 'daylight' = 'sky',
  extra: object = {},
  props: Partial<ThreadMessagesProps> = {},
) {
  const onAsk = jest.fn();
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <MadeToOrderContext.Provider value={value}>
        <TalkThemeProvider name={theme}>
          <ThreadMessages
            state={{ ...state, ...extra }}
            controller={{} as ContentThreadController}
            ownPersonId={asha.personId}
            episodes={[]}
            end={atEnd}
            opening={notSearched}
            onOpenSnippet={jest.fn()}
            branches={[branch]}
            openedBranches={[]}
            onOpenBranch={jest.fn()}
            onRemoveBranch={jest.fn()}
            onContinueBranch={jest.fn()}
            onAsk={onAsk}
            onReply={jest.fn()}
            onReport={jest.fn()}
            {...props}
          />
        </TalkThemeProvider>
      </MadeToOrderContext.Provider>
    </DisplayProvider>,
  );
  return onAsk;
}

describe('a thread and the made-to-order switch', () => {
  it('draws the branch card, the What if… under a shared moment and the message menu rows while the switch is on', async () => {
    const onAsk = await show('on');
    expect(screen.getByText('What happens at ten times the traffic?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'What if…' }));
    expect(onAsk).toHaveBeenCalledWith(expect.objectContaining({ sequence: 2 }), 'what_if');
    await fireEvent(screen.getByTestId('bubble-1'), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    expect(screen.getByTestId('menu-what-if')).toBeOnTheScreen();
    expect(screen.getByTestId('menu-perspective')).toBeOnTheScreen();
  });

  for (const value of ['off', 'unknown'] as const)
    it(`draws none of them while the switch is ${value}, and keeps the messages and the rest of the menu`, async () => {
      await show(value);
      expect(screen.queryByText('What happens at ten times the traffic?')).toBeNull();
      expect(screen.queryByRole('button', { name: 'What if…' })).toBeNull();
      expect(screen.getByText('Why does it cost so much?')).toBeOnTheScreen();
      // A phone's screen reader is not told of more than there is.
      expect(screen.getByLabelText(/Why does it cost so much/u)).toHaveProp(
        'accessibilityActions',
        ['reply', 'react', 'copy', 'report'].map((name) => expect.objectContaining({ name }) as object),
      );
      await fireEvent(screen.getByTestId('bubble-1'), 'keyDown', { key: 'e', preventDefault: jest.fn() });
      expect(screen.getByTestId('menu-copy')).toBeOnTheScreen();
      expect(screen.queryByTestId('menu-what-if')).toBeNull();
      expect(screen.queryByTestId('menu-perspective')).toBeNull();
    });
});

describe('a thread in Daylight', () => {
  it('gives a friend’s bubble their own colour, because more than one friend talks here', async () => {
    await show('off', 'daylight');
    expect(screen.getByTestId('bubble-1')).toHaveStyle({
      backgroundColor: personColourOf(ravi.personId).bubbleOnLight,
    });
  });

  it('shows the focus ring of its ground on a button that sits on the ground', async () => {
    await show('off', 'daylight', { hasOlder: true });
    const older = screen.getByRole('button', { name: 'Earlier messages' });
    await fireEvent(older, 'focus');
    expect(older).toHaveStyle({ outlineColor: talkThemes.daylight.focus });
  });
});

describe('a friend who was invited later (D-510)', () => {
  const kenji = { kind: 'person' as const, personId: id(92), handle: 'ci.kenji', displayName: 'Kenji' };
  const invite = { person: kenji, by: ravi, afterSequence: 1, invitedAt: '2026-10-24T10:03:00.000Z' };
  const order = () =>
    screen.getAllByText(/Why does it cost so much\?|They can read everything|Serving costs/).map((found) => {
      const words = within(found).queryByText(/They can read everything/) ?? found;
      return /They can read/.test(String(words.props['children'])) ? 'the line' : 'a message';
    });

  it('is said in a line under the message that was the newest then', async () => {
    await show('off', 'sky', { invites: [invite] });
    const line = screen.getByTestId('invite-line');
    expect(line).toHaveTextContent('Ravi invited Kenji. They can read everything already said here.');
    expect(order().length).toBeGreaterThan(1);
    // It is no message: nothing to react to, to answer or to copy.
    expect(within(line).queryByRole('button')).toBeNull();
    expect(screen.getAllByTestId(/^bubble-/)).toHaveLength(1);
  });

  it('breaks a run of messages, so each side of it has the name and the time again', async () => {
    const again = { ...text, messageId: id(3), sequence: 2, recordedAt: '2026-10-24T10:01:00.000Z' };
    await show('off', 'sky', { messages: [text, again], invites: [] });
    expect(screen.getAllByText('Ravi')).toHaveLength(1);
    await screen.unmount();
    await show('off', 'sky', { messages: [text, again], invites: [invite] });
    expect(screen.getAllByText('Ravi', { exact: true })).not.toHaveLength(1);
  });

  it('waits for the earlier messages it belongs among', async () => {
    const late = { ...text, sequence: 40 };
    await show('off', 'sky', { messages: [late], hasOlder: true, invites: [{ ...invite, afterSequence: 12 }] });
    expect(screen.queryByTestId('invite-line')).toBeNull();
  });

  it('has the day it was sent, also when nothing was said that day', async () => {
    await show('off', 'sky', { messages: [text], invites: [{ ...invite, invitedAt: '2026-10-27T12:00:00.000Z' }] });
    expect(screen.getAllByRole('header').map((day) => day.props['children'] as unknown)).toEqual([
      // A day of another year has its year too.
      expect.stringMatching(/^Sat 24 Oct( 2026)?$/u),
      expect.stringMatching(/^Tue 27 Oct( 2026)?$/u),
    ]);
  });
});

describe('a message that a search opened the thread at (D-511)', () => {
  const said = (sequence: number, words: string) => ({
    ...text,
    messageId: id(sequence),
    sequence,
    body: { kind: 'text', text: words },
  });
  const found = { chatId: 'thread', messageId: id(1), sequence: 1, around: 'kth1_around', words: 'cost' };
  const opened: OpenFound = { ...notSearched, found };

  it('goes to the middle, is lit, and has the words marked', async () => {
    await show('off', 'sky', {}, { opening: opened });
    expect(atEnd.centre).toHaveBeenCalledWith(expect.anything(), 0, expect.any(Function));
    expect(screen.getByTestId('found-words')).toHaveTextContent('cost');
    expect(screen.getByText('Why does it cost so much?')).toBeOnTheScreen();
    expect(screen.queryByTestId('back-to-latest')).toBeNull();
  });

  it('has the way back to the newest message once the light has gone, while that one is out of view', async () => {
    jest.useFakeTimers();
    const toLatest = jest.fn();
    try {
      await show('off', 'sky', {}, { opening: opened, end: { ...atEnd, away: true, toLatest } });
      expect(screen.queryByTestId('back-to-latest')).toBeNull();
      await act(() => jest.advanceTimersByTime(3100));
      await fireEvent.press(screen.getByRole('button', { name: 'Back to latest' }));
      expect(toLatest).toHaveBeenCalledWith(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('says when it did not come, and asks again', async () => {
    const again = jest.fn();
    await show('off', 'sky', {}, { opening: { ...notSearched, failed: true, again } });
    await fireEvent.press(screen.getByRole('button', { name: 'Couldn’t open that message. Try again' }));
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('shows where messages are missing, reads them, and puts no line where it can’t know', async () => {
    const loadBetween = jest.fn(() => Promise.resolve());
    const holed = {
      messages: [said(1, 'an old one'), said(40, 'a new one'), said(41, 'the newest')],
      gap: { after: 1, before: 40 },
      newSinceSequence: 20,
    };
    const controller = { loadBetween } as unknown as ContentThreadController;
    await show('off', 'sky', holed, { controller });
    expect(screen.queryByText('New since you were here')).toBeNull();
    // Each side of the missing part has the name again.
    expect(screen.getAllByText('Ravi')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Show the messages in between' }));
    expect(loadBetween).toHaveBeenCalledTimes(1);
    await screen.unmount();
    // Also where a new day begins, and beside a message that was removed.
    const nextDay = { ...said(40, 'a new one'), recordedAt: '2026-12-20T08:00:00.000Z' };
    const removed = { messageId: id(41), sequence: 40, status: 'unavailable' } as ThreadMessage;
    for (const after of [nextDay, removed]) {
      await show('off', 'sky', { ...holed, messages: [said(1, 'an old one'), after] }, { controller });
      expect(screen.getAllByRole('button', { name: 'Show the messages in between' })).toHaveLength(1);
      await screen.unmount();
    }
    await show('off', 'sky', { ...holed, loadingBetween: true }, { controller });
    expect(screen.getByRole('button', { name: 'Loading' })).toBeBusy();
  });
});
