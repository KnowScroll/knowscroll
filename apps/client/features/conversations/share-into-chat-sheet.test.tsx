import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { id } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { ShareIntoChatSheet } from './share-into-chat-sheet';
import type { ThreadRoot } from './thread-roots';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
beforeEach(() => mockPush.mockClear());

const saved = (n: number, title: string, kind: 'reel' | 'scroll' = 'scroll', more: object = {}) => ({
  savedEntryId: id(500 + n),
  assetId: id(n),
  assetRevision: 1,
  savedAt: '2026-12-10T10:00:00.000Z',
  kind,
  availability: 'available',
  metadata: { kind, title, summary: '', language: 'en' },
  ...more,
});
const page = (items: readonly object[]) => ({
  pagination: 'saved-page.v1',
  consistency: 'live',
  scope: { accountId: id(1), privacyEpoch: 1 },
  filter: 'all',
  limit: 20,
  revision: 1,
  items,
  continuation: { status: 'end' },
});

async function open(listSaved: jest.Mock) {
  const onShare = jest.fn<void, [ThreadRoot, string | undefined]>();
  const onClose = jest.fn();
  const scope = {
    active: true,
    account: { accountId: id(1), privacyEpoch: 1 },
    queryKey: (...parts: unknown[]) => parts,
    api: { experience: { listSaved } },
  } as unknown as AccountScope;
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <ShareIntoChatSheet visible scope={scope} name="Ravi Menon" onShare={onShare} onClose={onClose} />
    </DisplayProvider>,
  );
  return { onShare, onClose };
}

describe('Share a Reel or Scroll', () => {
  it('sends nothing until one is picked and Share is pressed, then sends it once with its note', async () => {
    const { onShare, onClose } = await open(
      jest.fn().mockResolvedValue(page([saved(1, 'Twice a month'), saved(2, 'How a tide clock works', 'reel')])),
    );
    expect(screen.queryByRole('button', { name: /^Share with/ })).toBeNull();
    await fireEvent.press(await screen.findByRole('button', { name: 'Twice a month, Scroll' }));
    expect(onShare).not.toHaveBeenCalled();
    expect(screen.queryByText('How a tide clock works')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Add a note (optional)'), '  this one explains it ');
    const share = screen.getByRole('button', { name: 'Share with Ravi Menon' });
    await fireEvent.press(share);
    await fireEvent.press(share);
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onShare.mock.calls[0]?.[0]).toMatchObject({
      target: { assetId: id(1), assetRevision: 1 },
      metadata: { title: 'Twice a month' },
    });
    expect(onShare.mock.calls[0]?.[1]).toBe('this one explains it');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('can go back to the list, and leaves out a note that is blank', async () => {
    const { onShare } = await open(
      jest.fn().mockResolvedValue(page([saved(1, 'Twice a month'), saved(2, 'How a tide clock works', 'reel')])),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Twice a month, Scroll' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Choose another' }));
    await fireEvent.press(screen.getByRole('button', { name: 'How a tide clock works, Reel' }));
    await fireEvent.changeText(screen.getByLabelText('Add a note (optional)'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Share with Ravi Menon' }));
    expect(onShare.mock.calls[0]).toEqual([
      expect.objectContaining({ target: { assetId: id(2), assetRevision: 1 } }),
      undefined,
    ]);
  });

  it('leaves out what was withdrawn, and shares the current one of what was corrected', async () => {
    const { onShare } = await open(
      jest
        .fn()
        .mockResolvedValue(
          page([
            saved(1, 'Twice a month', 'scroll', { availability: 'corrected', currentAssetRevision: 3 }),
            saved(2, 'gone', 'scroll', { availability: 'withdrawn', metadata: undefined }),
          ]),
        ),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Twice a month, Scroll' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Share with Ravi Menon' }));
    expect(onShare.mock.calls[0]?.[0]).toMatchObject({ target: { assetId: id(1), assetRevision: 3 } });
  });

  it('says when nothing is kept, and where to find something', async () => {
    const { onClose } = await open(jest.fn().mockResolvedValue(page([])));
    expect(await screen.findByText('Nothing kept yet. Keep a Reel or Scroll, then share it here.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find something in Explore' }));
    expect(onClose).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/explore');
  });

  it('says when the list did not load, and tries again', async () => {
    const listSaved = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(page([saved(1, 'Twice a month')]));
    await open(listSaved);
    expect(await screen.findByText('Can’t load what you kept right now.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Twice a month, Scroll' })).toBeOnTheScreen();
  });

  it('shows what was kept before that when there is more', async () => {
    const cursor = `ksp1_${'A'.repeat(43)}`;
    await open(
      jest
        .fn()
        .mockResolvedValueOnce({ ...page([saved(1, 'Twice a month')]), continuation: { status: 'more', cursor } })
        .mockResolvedValueOnce({ ...page([saved(2, 'How a tide clock works')]), requestCursor: cursor }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Show what you kept before' }));
    expect(await screen.findByRole('button', { name: 'How a tide clock works, Scroll' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Twice a month, Scroll' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Show what you kept before' })).toBeNull();
  });
});
