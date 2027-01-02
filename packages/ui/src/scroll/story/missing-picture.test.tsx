import { act, render, screen } from '@testing-library/react-native';
import { Staging, STAGE_LANGUAGE_VERSION } from '@knowscroll/scroll-model/stage';
import type { createLate as createLateType } from './late';
import { MissingPicture } from './missing-picture';
import { createMotion } from './motion';
import { lateStage } from './stage/load-stage';

jest.mock('./stage/load-stage', () => {
  const { createLate } = jest.requireActual<{ createLate: typeof createLateType }>('./late');
  const lost = () =>
    createLate(() => Promise.reject(new Error('lost')), { isOn: () => true, whenBack: () => undefined });
  return { lateStage: lost(), lateMoreThings: lost() };
});

const COACH_ON_A_ROAD = Staging.parse({
  language: STAGE_LANGUAGE_VERSION,
  thread: 'it',
  drawings: [],
  stages: [
    {
      kind: 'scene',
      place: 'road',
      light: 'day',
      things: { it: { is: 'coach' } },
      beats: [{ shot: 'alone', p: 'one', main: 'it' }],
    },
  ],
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('says that the picture did not come only once it was tried again, and offers to load the page again', async () => {
  await render(<MissingPicture staging={COACH_ON_A_ROAD} motion={createMotion(300)} />);
  await act(async () => {
    lateStage.load();
    await jest.advanceTimersByTimeAsync(2_000);
  });
  expect(screen.queryByRole('alert')).toBeNull();
  await act(() => jest.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText(/The picture didn't load/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
});
