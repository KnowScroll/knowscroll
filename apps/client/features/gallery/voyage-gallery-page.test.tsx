import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { scrollableViews } from '../universe/voyage/scrollable-views.fixture';
import type * as Page from './voyage-gallery-page';

// The trial's 3D scene and the whole Universe screen are not this test's subject: the box the scene stands in is.
jest.mock('../universe/voyage/voyage-stage', () => ({ VoyageStage: () => null }));
jest.mock('../universe/universe-surface', () => ({ UniverseSurface: () => null }));
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}) }));

// The clip is chosen when the module loads, so the platform is set first and the page loaded after it.
jest.replaceProperty(Platform, 'OS', 'web');
const { VoyageGalleryPage } = jest.requireActual<typeof Page>('./voyage-gallery-page');
const scrolledTo = scrollableViews();

describe('the box of the voyage gallery’s stage on the web (#995)', () => {
  it('is clipped, and puts back a scroll the browser makes', async () => {
    await render(<VoyageGalleryPage />);
    const stage = screen.getByTestId('voyage-gallery-stage');
    expect(StyleSheet.flatten(stage.props.style)).toMatchObject({ overflow: 'clip' });
    expect(scrolledTo('voyage-gallery-stage')).toBe(0);
  });
});
