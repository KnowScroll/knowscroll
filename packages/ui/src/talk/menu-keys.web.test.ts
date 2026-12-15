import { moveInMenu } from './menu-keys';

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
