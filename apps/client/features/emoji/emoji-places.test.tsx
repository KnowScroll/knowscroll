import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import type { RoomMessage } from '@knowscroll/contracts';
import { DisplayProvider, partyPictures } from '@knowscroll/ui';
import { emojiGroups } from '@knowscroll/client-core/emoji-list';
import { AppEmoji } from '../../providers/emoji';
import { ChatMessage } from '../conversations/chat-message';
import { placeViews } from '../conversations/talk-test-places';
import { showRoomMessages } from '../rooms/room-messages-fixture';
import { StartTopicSheet } from '../rooms/start-topic-sheet';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const asha = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha' };
const inApp = (node: ReactNode) => <AppEmoji>{node}</AppEmoji>;

const say = (text: string) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <AppEmoji>
        <ChatMessage
          sequence={1}
          at={new Date('2026-12-18T08:00:00.000Z')}
          name="Asha"
          mine={false}
          reactions={[]}
          own={undefined}
          body={{ kind: 'text', text }}
          copyText={text}
          lit={false}
          onJump={jest.fn()}
        />
      </AppEmoji>
    </DisplayProvider>,
  );

beforeEach(placeViews);

it('has a moving and a still picture for every party emoji, and for nothing else', () => {
  expect(Object.keys(partyPictures).sort()).toEqual(emojiGroups[0]?.emoji.map(({ code }) => code).sort());
});

describe('a message in a chat', () => {
  it('draws a party emoji among its words, says its name and copies its code', async () => {
    await say('We did it :party-parrot: today');
    const bubble = screen.getByTestId('bubble-1');
    expect(within(bubble).getByTestId('party-party-parrot')).toBeOnTheScreen();
    expect(within(bubble).queryByText(/:party-parrot:/)).toBeNull();
    expect(screen.getByLabelText(/^Asha, .*: We did it party parrot today$/)).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('message-1'), 'keyDown', { key: 'e', preventDefault: jest.fn() });
    await fireEvent.press(screen.getByTestId('menu-copy'));
    await act(() => Promise.resolve());
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('We did it :party-parrot: today');
  });

  it('has no bubble when it is only emoji, and leaves a code nobody has as it was written', async () => {
    const { unmount } = await say('🎉 :blob-cheer:');
    expect(screen.getByTestId('big-emoji')).toBeOnTheScreen();
    await unmount();
    await say(':nope: at 10:30');
    expect(screen.queryByTestId('big-emoji')).toBeNull();
    expect(screen.getByText(':nope: at 10:30')).toBeOnTheScreen();
  });
});

describe('in a room', () => {
  const shared = (note: string): RoomMessage => ({
    messageId: id(201),
    sequence: 4,
    status: 'available',
    author: asha,
    recordedAt: '2026-12-18T08:00:00.000Z',
    body: {
      kind: 'content',
      content: {
        status: 'available',
        target: { assetId: id(300), assetRevision: 1 },
        metadata: { kind: 'reel', title: 'What one answer costs', summary: '', language: 'en' },
      },
      note,
    },
  });

  it('draws them in the note of a shared card and in a message with names', async () => {
    await showRoomMessages(
      [
        shared('look :blob-cheer:'),
        {
          messageId: id(202),
          sequence: 5,
          status: 'available',
          author: asha,
          recordedAt: '2026-12-18T08:01:00.000Z',
          body: { kind: 'text', text: 'and this :green-parrot: too' },
        },
      ],
      { around: inApp },
    );
    expect(screen.getByTestId('party-blob-cheer')).toBeOnTheScreen();
    expect(screen.getByTestId('party-green-parrot')).toBeOnTheScreen();
    expect(screen.queryByText(/:blob-cheer:|:green-parrot:/)).toBeNull();
  });

  it('draws them in the words a topic begins with', async () => {
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <AppEmoji>
          <StartTopicSheet
            visible
            working={false}
            from="So the Moon does it :party-parrot:"
            suggestedTitle="So the Moon does it"
            onStart={jest.fn()}
            onClose={jest.fn()}
          />
        </AppEmoji>
      </DisplayProvider>,
    );
    expect(screen.getByTestId('party-party-parrot')).toBeOnTheScreen();
  });
});
