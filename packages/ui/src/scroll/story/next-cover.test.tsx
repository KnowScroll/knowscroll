import { act, render, screen, waitFor } from '@testing-library/react-native';
import { DisplayProvider } from '../../display/display';
import { frameOf } from './frame';
import type { createLate as createLateType } from './late';
import { NextCover } from './next-cover';
import { sampleScroll as scroll } from '../../test-support/story-reader';

// Jest has no `import()`, so the drawings of a phone are handed over directly.
jest.mock('./stage/load-stage', () => {
  const { createLate } = jest.requireActual<{ createLate: typeof createLateType }>('./late');
  const svgStage = jest.requireActual<object>('./stage/svg-stage');
  const late = (value: object) =>
    createLate(() => Promise.resolve(value), { isOn: () => true, whenBack: () => undefined });
  return { lateStage: late(svgStage), lateMoreThings: late({}) };
});

const edgeOn = (height: number) => (
  <DisplayProvider value={{ reducedMotion: true, textScale: 1 }}>
    <NextCover
      next={{ label: 'Next', title: scroll.title, picture: scroll.staging, onPress: jest.fn() }}
      reached
      frame={frameOf(360, height)}
      height={150}
    />
  </DisplayProvider>
);

/** The edge as it is drawn, once its picture is there. */
async function drawn() {
  const picture = screen.getByTestId('story-picture', { includeHiddenElements: true });
  await waitFor(() => expect(picture.children).toHaveLength(1));
  return JSON.stringify(screen.toJSON());
}

it('puts the ground of its picture at the new place when the height of the page changes', async () => {
  await render(edgeOn(560));
  const low = await drawn();
  await act(() => screen.unmount());
  await render(edgeOn(692));
  expect(await drawn()).not.toBe(low);
  await screen.rerender(edgeOn(560));
  expect(await drawn()).toBe(low);
});
