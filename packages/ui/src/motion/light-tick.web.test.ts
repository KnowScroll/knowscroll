import { lightTick } from './light-tick.web';

it('does nothing on the web', () => {
  const vibrate = jest.fn();
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
  lightTick();
  expect(vibrate).not.toHaveBeenCalled();
});
