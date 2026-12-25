import { View } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';

/** Where every view is taken to be on the screen. Jest lays nothing out, and the hold menu opens from its message's place. */
const place = { x: 16, y: 400, width: 237, height: 45 };

type Measure = (told: (x: number, y: number, width: number, height: number) => void) => void;

/** Call in `beforeEach` of a test that opens the menu of a message. */
export function placeViews(): void {
  const view = View as unknown as { prototype: { measureInWindow: jest.MockedFunction<Measure> } };
  view.prototype.measureInWindow.mockImplementation((told) => told(place.x, place.y, place.width, place.height));
}

/** A finger at a place in the window. */
export const finger = (x: number, y: number) => ({
  nativeEvent: { touches: [{ pageX: x, pageY: y }] },
  stopPropagation: jest.fn(),
});
/** The finger lifts. */
export const lifted = () => ({ preventDefault: jest.fn(), stopPropagation: jest.fn() });

/** Opens the menu of the message with these words, as the E key does. */
export const openMenu = (words: string) =>
  fireEvent(screen.getByText(words), 'keyDown', { key: 'e', preventDefault: jest.fn() });
