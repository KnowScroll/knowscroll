import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import type * as Stage from './universe-stage';
import { scrollableViews } from './voyage/scrollable-views.fixture';

// The trial's 3D scene is not this test's subject: the box it stands in is.
jest.mock('./voyage/voyage-stage', () => ({ VoyageStage: () => null }));
// The old map's parts import the router, which cannot load outside a browser once the platform says web.
jest.mock('expo-router', () => ({ useIsFocused: () => true }));

// The clip is chosen when the module loads, so the platform is set first and the stage loaded after it.
jest.replaceProperty(Platform, 'OS', 'web');
const { UniverseStage } = jest.requireActual<typeof Stage>('./universe-stage');
const scrolledTo = scrollableViews();

/** Only what the trial's branch of the stage reads before it hands over to the 3D scene. */
const props = {
  session: { getState: () => ({ frame: { x: 0, y: 0, scale: 1 } }) },
  state: { focusId: null, landed: false },
  index: { byId: new Map(), systems: [] },
  animation: {},
  voyage: true,
} as unknown as Parameters<typeof UniverseStage>[0];

describe('the box of the trial look’s stage on the web (#995)', () => {
  it('is clipped, and puts back a scroll the browser makes', async () => {
    await render(<UniverseStage {...props} />);
    expect(StyleSheet.flatten(screen.getByTestId('universe-map').props.style)).toMatchObject({ overflow: 'clip' });
    expect(scrolledTo('universe-map')).toBe(0);
  });
});
