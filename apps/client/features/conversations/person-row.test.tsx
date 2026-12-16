import { fireEvent, render, screen } from '@testing-library/react-native';
import { conversation, peer } from '@knowscroll/client-core/talk-fixture';
import type { DirectConversationSummary } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { PersonRow } from './person-row';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const recordedAt = new Date(2026, 9, 24, 12, 30).toISOString();
const summary = (patch: Partial<DirectConversationSummary> = {}): DirectConversationSummary => ({
  conversation,
  peer,
  latestMessageSequence: 1,
  own: { readThroughSequence: 0, muted: false },
  lastMessage: {
    status: 'available',
    messageId: '0199a000-0000-7000-8000-0000000000aa',
    sequence: 1,
    author: peer,
    recordedAt,
    body: { kind: 'text', text: 'Did you see the second part?' },
  },
  ...patch,
});
const show = (item: DirectConversationSummary) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <PersonRow item={item} current={false} />
    </DisplayProvider>,
  );
const row = `talk-row-${conversation.conversationId}`;
const mark = (kind: string) => screen.queryByTestId(`${row}-${kind}`, { includeHiddenElements: true });

describe('a friend in Talk’s list', () => {
  it('has the last words, when they came, and a dot while they are unread; a press opens the chat', async () => {
    await show(summary());
    const link = screen.getByRole('link', {
      name: new RegExp(`^${peer.displayName}, unread, Did you see the second part\\?, `),
    });
    expect(mark('dot')).not.toBeNull();
    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining(`/conversations/${conversation.conversationId}`));
  });

  it('is quieter with the bell off when muted, and says so', async () => {
    await show(summary({ own: { readThroughSequence: 1, muted: true } }));
    expect(mark('muted')).not.toBeNull();
    expect(mark('dot')).toBeNull();
    expect(screen.getByRole('link', { name: new RegExp(`^${peer.displayName}, muted, `) })).toBeOnTheScreen();
  });

  it('says that the friend left, with the last words or without any', async () => {
    await show(summary({ ended: true }));
    expect(screen.getByText(`Did you see the second part? · ${peer.displayName} left`)).toBeOnTheScreen();
    await screen.unmount();
    await show(summary({ ended: true, lastMessage: undefined }));
    expect(screen.getByText(`${peer.displayName} left`)).toBeOnTheScreen();
  });
});

describe('a friend that a search found', () => {
  it('has the words marked in the name and the @name under it, and no time or marks', async () => {
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <PersonRow item={summary()} found={peer.displayName.slice(0, 2).toLowerCase()} />
      </DisplayProvider>,
    );
    expect(screen.getByTestId('found-words')).toHaveTextContent(peer.displayName.slice(0, 2));
    expect(screen.getByText(`@${peer.handle}`)).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: `${peer.displayName}, @${peer.handle}` })).toBeOnTheScreen();
    expect(mark('dot')).toBeNull();
    expect(mark('time')).toBeNull();
  });
});
