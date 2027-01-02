/** Web-only (jest-expo/web): what counts as the person taking over from a page that moves by itself. */
import { renderHook } from '@testing-library/react-native';
import { usePersonInput } from './person-input.web';

async function setup() {
  document.body.innerHTML = '<button id="outside"></button><div id="page"><button id="inside"></button></div>';
  const page = document.getElementById('page')!;
  const onInput = jest.fn();
  const hook = await renderHook(() => usePersonInput({ current: { getScrollableNode: () => page } }, onInput));
  const press = (id: string, key: string) =>
    document.getElementById(id)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  return { page, onInput, press, unmount: () => hook.unmount() };
}

test('a wheel, a touch and a press on the page do', async () => {
  const { page, onInput } = await setup();
  for (const name of ['wheel', 'touchstart', 'pointerdown']) page.dispatchEvent(new Event(name));
  expect(onInput).toHaveBeenCalledTimes(3);
});

test('Tab does, wherever the focus is, because it moves the focus; other keys do not', async () => {
  const { onInput, press, unmount } = await setup();
  press('inside', 'ArrowDown');
  expect(onInput).not.toHaveBeenCalled();
  press('inside', 'Tab');
  press('outside', 'Tab');
  expect(onInput).toHaveBeenCalledTimes(2);
  await unmount();
  press('outside', 'Tab');
  expect(onInput).toHaveBeenCalledTimes(2);
});
