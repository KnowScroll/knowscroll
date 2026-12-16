import { moveInMenu, pressInMenu } from './menu-keys';

const menu = () => {
  document.body.innerHTML =
    '<div id="menu" role="menu"><a role="menuitem" tabindex="0">Reply</a><a role="menuitem" tabindex="0">Copy</a><a role="menuitem" tabindex="0">Report</a></div>';
  return document.getElementById('menu')!;
};
const on = () => document.activeElement?.textContent;

it('goes to the next action and the one before, and round at each end', () => {
  const list = menu();
  expect(moveInMenu(list, 'ArrowDown')).toBe(true);
  expect(on()).toBe('Reply');
  moveInMenu(list, 'ArrowDown');
  expect(on()).toBe('Copy');
  moveInMenu(list, 'ArrowUp');
  moveInMenu(list, 'ArrowUp');
  expect(on()).toBe('Report');
  moveInMenu(list, 'ArrowDown');
  expect(on()).toBe('Reply');
});

it('goes to the last and the first', () => {
  const list = menu();
  moveInMenu(list, 'End');
  expect(on()).toBe('Report');
  moveInMenu(list, 'Home');
  expect(on()).toBe('Reply');
});

it('leaves every other key alone', () => {
  const list = menu();
  expect(moveInMenu(list, 'Enter')).toBe(false);
  expect(moveInMenu(list, 'Tab')).toBe(false);
  expect(on()).not.toBe('Reply');
});

it('presses the action that has the focus with Space, once for a key that is held', () => {
  const list = menu();
  const pressed = jest.fn();
  const copy = list.children[1] as HTMLElement;
  copy.addEventListener('click', pressed);
  expect(pressInMenu(copy, { key: ' ', repeat: false })).toBe(true);
  // The page must not scroll under a held key either.
  expect(pressInMenu(copy, { key: ' ', repeat: true })).toBe(true);
  expect(pressed).toHaveBeenCalledTimes(1);
});

it('presses nothing with another key, or away from an action', () => {
  const list = menu();
  const pressed = jest.fn();
  list.addEventListener('click', pressed);
  expect(pressInMenu(list.children[0] as HTMLElement, { key: 'Enter', repeat: false })).toBe(false);
  expect(pressInMenu(list, { key: ' ', repeat: false })).toBe(false);
  expect(pressed).not.toHaveBeenCalled();
});
