import { render, screen } from '@testing-library/react-native';
import type * as Ui from '@knowscroll/ui';
import { DisplayProvider, Text } from '@knowscroll/ui';
import type { FeatureName } from '@knowscroll/contracts';
import { AccountAccessForTest } from '../../providers/account-access';
import { without } from '../access/access.fixture';
import { openedSample } from './opened-scroll.fixture';
import { ScrollReaderSurface } from './scroll-reader-surface';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
/** What the reader was handed last. Each command is a key too, and a key has no button that could be looked for. */
let mockReader: Ui.StoryReaderProps;
jest.mock('@knowscroll/ui', () => ({
  ...jest.requireActual<typeof Ui>('@knowscroll/ui'),
  StoryReader: (props: Ui.StoryReaderProps) => {
    mockReader = props;
    return props.top;
  },
}));

/** The reader in Explore, for a person who has everything but this. */
async function open(gone: readonly FeatureName[]) {
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <AccountAccessForTest value={without(Object.fromEntries(gone.map((feature) => [feature, 'hidden'])))}>
        <ScrollReaderSurface
          scroll={openedSample}
          moves={{
            universe: jest.fn(),
            back: jest.fn(),
            format: jest.fn(),
            formatSwitch: <Text variant="meta">The switch</Text>,
            nextTopic: jest.fn(),
          }}
        />
      </AccountAccessForTest>
    </DisplayProvider>,
  );
  const { universe, format, shareMoment, nextTopic, report } = mockReader.commands;
  return {
    leads: { universe: !!universe, format: !!format, moment: !!shareMoment },
    stays: !!nextTopic && !!report,
    hasSwitch: screen.queryByText('The switch') !== null,
  };
}

it.each<[string, readonly FeatureName[], object]>([
  ['nothing', [], { leads: { universe: true, format: true, moment: true }, hasSwitch: true }],
  ['the Universe', ['universe'], { leads: { universe: false, format: true, moment: true }, hasSwitch: true }],
  ['Reels', ['reels'], { leads: { universe: true, format: false, moment: true }, hasSwitch: false }],
  ['threads', ['threads'], { leads: { universe: true, format: true, moment: false }, hasSwitch: true }],
  [
    'all but Scrolls',
    ['universe', 'reels', 'talk', 'threads', 'rooms'],
    { leads: { universe: false, format: false, moment: false }, hasSwitch: false },
  ],
])('leads to what a person has, when that is everything but %s', async (_, gone, expected) => {
  expect(await open(gone)).toEqual({ ...expected, stays: true });
});
