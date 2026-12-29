import { act, render } from '@testing-library/react-native';
import { Staging, STAGE_LANGUAGE_VERSION } from '@knowscroll/scroll-model/stage';
import { createLate } from './late';
import { useMissingDrawings, useMoreThings } from './use-late';

/** The file with the objects and machines: the test says whether it arrives. A new one for each test, because it is kept once it came. */
const mockFile = { asked: 0, arrives: false, late: createLate(() => Promise.resolve({}), neverLost()) };
function neverLost() {
  return { isOn: () => true, whenBack: () => undefined };
}
jest.mock('./stage/load-stage', () => ({
  lateStage: { now: () => null, missing: () => false, load: () => undefined, follow: () => () => undefined },
  get lateMoreThings() {
    return mockFile.late;
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  const fetch = () => {
    mockFile.asked += 1;
    return mockFile.arrives ? Promise.resolve({}) : Promise.reject(new Error('lost'));
  };
  Object.assign(mockFile, { asked: 0, arrives: false, late: createLate(fetch, neverLost()) });
});
afterEach(() => jest.useRealTimers());

/** A coach alone on the road, or a table in a room: one stage each. */
const stagingOf = (...kinds: ('coach' | 'table')[]) =>
  Staging.parse({
    language: STAGE_LANGUAGE_VERSION,
    thread: 'it',
    drawings: [],
    stages: kinds.map((is) => ({
      kind: 'scene',
      place: is === 'coach' ? 'road' : 'room',
      light: 'day',
      things: { it: { is } },
      beats: [{ shot: 'alone', p: `about-${is}`, main: 'it' }],
    })),
  });

async function open(staging: Staging) {
  const seen = { here: false, missing: false };
  function Probe() {
    seen.here = useMoreThings(staging) !== null;
    seen.missing = useMissingDrawings(staging);
    return null;
  }
  await render(<Probe />);
  await act(() => jest.advanceTimersByTimeAsync(0));
  return seen;
}
const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

it('never asks for the file when no picture shows an object or a machine', async () => {
  const seen = await open(stagingOf('coach'));
  await wait(60_000);
  expect([mockFile.asked, seen]).toEqual([0, { here: false, missing: false }]);
});

it('asks as soon as the staging is known, though only a later picture shows one, and has it when it comes', async () => {
  const seen = await open(stagingOf('coach', 'table'));
  expect([mockFile.asked, seen.here]).toEqual([1, false]);
  mockFile.arrives = true;
  await wait(1_000);
  expect(seen).toEqual({ here: true, missing: false });
});

it('says that drawings are missing when the file does not come', async () => {
  const seen = await open(stagingOf('table'));
  await wait(60_000);
  expect([mockFile.asked, seen]).toEqual([3, { here: false, missing: true }]);
});

it('does not say so of a cover that is whole, when another one on the page lost the file', async () => {
  const lost = await open(stagingOf('table'));
  await wait(60_000);
  const whole = await open(stagingOf('coach'));
  expect([lost.missing, whole.missing]).toEqual([true, false]);
});
