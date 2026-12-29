import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { openedSample } from './opened-scroll.fixture';
import { useQuickAnswers } from './use-quick-answers';

const mockScope = { active: true };
// One snapshot object, as the real session keeps one: a store that returned a new one every read would loop.
const mockSnapshot = { cards: {} };
const mockSessionFor = jest.fn((_input: unknown) => ({
  subscribe: () => () => undefined,
  getSnapshot: () => mockSnapshot,
  ask: jest.fn(),
  dismiss: jest.fn(),
}));
jest.mock('@knowscroll/client-core', () => ({
  ...jest.requireActual<object>('@knowscroll/client-core'),
  quickAnswerSessionFor: (input: unknown) => mockSessionFor(input),
}));
let mockSignedIn = true;
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({
    state: mockSignedIn ? { status: 'signed_in', scope: mockScope } : { status: 'signed_out' },
  }),
}));
jest.mock('../../platform/command-id', () => ({ newCommandId: () => 'command' }));

function Probe() {
  const quick = useQuickAnswers(openedSample);
  return <Text testID="has-quick-answers">{quick === undefined ? 'no' : 'yes'}</Text>;
}

beforeEach(() => {
  mockSignedIn = true;
  mockSessionFor.mockClear();
});

describe('Quick answers on a Scroll (use-quick-answers.ts)', () => {
  it('offers them for the revision that is open', async () => {
    await render(<Probe />);
    expect(screen.getByTestId('has-quick-answers')).toHaveTextContent('yes');
    expect(mockSessionFor).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: openedSample.assetId, revision: 2 }),
    );
  });

  it('offers none to a person who is not signed in', async () => {
    mockSignedIn = false;
    await render(<Probe />);
    expect(screen.getByTestId('has-quick-answers')).toHaveTextContent('no');
    expect(mockSessionFor).not.toHaveBeenCalled();
  });
});
