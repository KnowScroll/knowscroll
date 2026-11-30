import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { BirthGalleryPage } from './birth-gallery-page';

// The real page and the real burst: the page's job is to turn the address and the screen's size into a still at the middle
// of the screen. The browser proves the pixels.
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }));

const hidden = { includeHiddenElements: true } as const;

beforeEach(() => {
  mockParams = {};
});

async function open(params: Record<string, string> = {}, reducedMotion = false) {
  mockParams = params;
  return render(
    <DisplayProvider value={{ reducedMotion }}>
      <BirthGalleryPage />
    </DisplayProvider>,
  );
}
const lay = (screen: Awaited<ReturnType<typeof open>>, width = 390, height = 844) =>
  fireEvent(screen.getByTestId('ks-birth-page'), 'layout', { nativeEvent: { layout: { width, height } } });

describe('the birth gallery page', () => {
  it('draws nothing, and says nothing is ready, until the screen has a size', async () => {
    const screen = await open({ t: '1.3' });
    expect(screen.queryByTestId('universe-core-burst', hidden)).toBeNull();
    expect(screen.queryByTestId('ks-birth-ready')).toBeNull();
  });

  it('draws one still centred on the screen, and says at which t', async () => {
    const screen = await open({ t: '0.6', r: '88' });
    await lay(screen, 320, 700);
    const burst = screen.getByTestId('universe-core-burst', hidden);
    const style = StyleSheet.flatten(burst.props.style) as Record<'left' | 'top' | 'width' | 'height', number>;
    expect(style.left + style.width / 2).toBeCloseTo(160);
    expect(style.top + style.height / 2).toBeCloseTo(350);
    expect(screen.getByTestId('ks-birth-ready').props.accessibilityLabel).toBe('drawn t 0.600');
  });

  it('plays no birth under reduced motion: a note and no drawing', async () => {
    const screen = await open({ play: '1' }, true);
    await lay(screen);
    expect(screen.getByTestId('ks-birth-reduced')).toBeTruthy();
    expect(screen.queryByTestId('universe-core-burst', hidden)).toBeNull();
  });

  it('still draws a still under reduced motion', async () => {
    const screen = await open({ t: '1.3' }, true);
    await lay(screen);
    expect(screen.queryByTestId('ks-birth-reduced')).toBeNull();
    expect(screen.getByTestId('universe-core-burst', hidden)).toBeTruthy();
  });
});
