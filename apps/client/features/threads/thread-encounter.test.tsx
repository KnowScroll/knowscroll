import { fireEvent, render, screen } from '@testing-library/react-native';
import { createAccountScope, memoryStore } from '@knowscroll/client-core';
import type { ThreadEpisode } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { ThreadEncounter } from './thread-encounter';

// The real component with the router as a stand-in: only what Read does is under test.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useIsFocused: () => true }));

const scope = createAccountScope({
  account: {
    accountId: '0199a000-0000-7000-8000-000000000001',
    universeId: '0199a000-0000-7000-8000-000000000002',
    privacyEpoch: 1,
    email: 'encounter@threads.test',
  },
  baseUrl: 'https://encounter.threads.test',
  authorization: () => undefined,
  store: memoryStore(),
  fetch: () => Promise.resolve(new Response('{}', { status: 404 })),
});

const episode: ThreadEpisode = {
  assetId: '0199a000-0000-7000-8000-000000000301',
  assetRevision: 1,
  kind: 'scroll',
  part: 2,
  title: 'CI part 2',
  state: 'ready',
  visited: false,
};

describe('a Scroll in a room thread’s player', () => {
  it('opens the reader when Read is pressed', async () => {
    await render(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ThreadEncounter
          scope={scope}
          readHref={(assetId) => `/scroll/${assetId}`}
          episode={episode}
          series
          total={3}
          folded={false}
          onToggleFold={() => undefined}
          onShareMoment={() => undefined}
          paused={false}
          positionRef={{ current: null }}
        />
      </DisplayProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Read this Scroll' }));
    expect(mockPush).toHaveBeenCalledWith(`/scroll/${episode.assetId}`);
  });
});
