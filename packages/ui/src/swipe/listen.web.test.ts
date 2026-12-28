/** Web-only (jest-expo/web): which events of the browser reach the driver. How a real finger feels is in the browser tests. */
import type { SwipeDriver } from './driver.types';
import { listenTo, type Listening } from './listen.web';

const listening: Listening = { mouseDrags: false, wheelTurns: true, startsIn: () => true };

function setup(html: string, overrides: Partial<Listening> = {}) {
  document.body.innerHTML = `<div id="root">${html}</div>`;
  const root = document.getElementById('root')!;
  let following = false;
  const driver = {
    place: jest.fn(),
    update: jest.fn(),
    begin: jest.fn(),
    move: jest.fn(() => {
      following = true;
    }),
    release: jest.fn(),
    drop: jest.fn(),
    isFollowing: () => following,
    isAway: jest.fn(() => false),
    holdsPage: jest.fn(() => true),
    go: jest.fn(),
    arrive: jest.fn(),
    hint: jest.fn(),
    stopHint: jest.fn(),
    leaveBe: jest.fn(),
    stop: jest.fn(),
  } satisfies SwipeDriver;
  const capture = jest.fn();
  root.setPointerCapture = capture;
  const stop = listenTo(root, driver, () => ({ ...listening, ...overrides }));
  const send = (selector: string, type: string, values: object = {}) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const touch = { isPrimary: true, button: 0, pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 200 };
    for (const [name, value] of Object.entries({ ...touch, ...values })) Object.defineProperty(event, name, { value });
    document.querySelector(selector)!.dispatchEvent(event);
    return event;
  };
  return { capture, driver, send, stop };
}

const BUTTON = '<button id="play">Play</button>';

test('the button that loses the finger to the frame does not end the swipe, and the frame losing it does (#1106)', () => {
  const { driver, send, capture } = setup(BUTTON);
  send('#play', 'pointerdown');
  send('#play', 'pointermove', { clientY: 100 });
  expect(capture).toHaveBeenCalledWith(1);
  send('#play', 'lostpointercapture');
  expect(driver.drop).not.toHaveBeenCalled();
  send('#root', 'lostpointercapture');
  expect(driver.drop).toHaveBeenCalledTimes(1);
});

test('a second finger drops the first', () => {
  const { driver, send } = setup(BUTTON);
  send('#play', 'pointerdown');
  send('#root', 'pointerdown', { isPrimary: false, pointerId: 2 });
  expect(driver.drop).toHaveBeenCalledTimes(1);
  send('#play', 'pointermove', { clientY: 100 });
  send('#play', 'pointerup', { clientY: 0 });
  expect(driver.move).not.toHaveBeenCalled();
  expect(driver.release).not.toHaveBeenCalled();
});

test('a swipe that ends on a button does not press it, and the next tap does', () => {
  const { driver, send } = setup(BUTTON);
  const pressed = jest.fn();
  document.querySelector('#play')!.addEventListener('click', pressed);
  send('#play', 'pointerdown');
  send('#play', 'pointermove', { clientY: 100 });
  send('#play', 'pointerup', { clientY: 100 });
  expect(driver.release).toHaveBeenCalledTimes(1);
  send('#play', 'click', { detail: 1 });
  expect(pressed).not.toHaveBeenCalled();
  send('#play', 'click', { detail: 1 });
  expect(pressed).toHaveBeenCalledTimes(1);
});

test('a key that presses a button right after a swipe still presses it', () => {
  const { send } = setup(BUTTON);
  const pressed = jest.fn();
  document.querySelector('#play')!.addEventListener('click', pressed);
  send('#play', 'pointerdown');
  send('#play', 'pointermove', { clientY: 100 });
  send('#play', 'pointerup', { clientY: 100 });
  send('#play', 'click', { detail: 0 });
  expect(pressed).toHaveBeenCalledTimes(1);
});

test.each([
  ['a slider', '<div role="slider" id="it"></div>'],
  ['a field', '<input id="it">'],
  ['a text that is being written', '<p contenteditable="true" id="it"></p>'],
])('%s keeps its own drag', (_, html) => {
  const { driver, send } = setup(html);
  send('#it', 'pointerdown');
  expect(driver.begin).not.toHaveBeenCalled();
});

test('while words are selected a finger stretches the selection', () => {
  const { driver, send } = setup('<p id="it">Some words to keep</p>');
  getSelection()!.selectAllChildren(document.querySelector('#it')!);
  send('#it', 'pointerdown');
  expect(driver.begin).not.toHaveBeenCalled();
  getSelection()!.removeAllRanges();
  send('#it', 'pointerdown');
  expect(driver.begin).toHaveBeenCalledTimes(1);
});

test('a mouse drags only where it is asked to, and never with its other buttons', () => {
  const words = setup(BUTTON);
  words.send('#play', 'pointerdown', { pointerType: 'mouse' });
  expect(words.driver.begin).not.toHaveBeenCalled();
  const video = setup(BUTTON, { mouseDrags: true });
  video.send('#play', 'pointerdown', { pointerType: 'mouse', button: 2 });
  expect(video.driver.begin).not.toHaveBeenCalled();
  video.send('#play', 'pointerdown', { pointerType: 'mouse' });
  expect(video.driver.begin).toHaveBeenCalledTimes(1);
});

test('the page is held still for one finger past its end, never for two', () => {
  const { driver, send } = setup(BUTTON);
  expect(send('#play', 'touchmove', { touches: [{}] }).defaultPrevented).toBe(true);
  expect(send('#play', 'touchmove', { touches: [{}, {}] }).defaultPrevented).toBe(false);
  driver.holdsPage.mockReturnValue(false);
  expect(send('#play', 'touchmove', { touches: [{}] }).defaultPrevented).toBe(false);
});

test('a roll of the wheel goes up or down, a zoom with Ctrl does not', () => {
  const { driver, send } = setup(BUTTON);
  send('#play', 'wheel', { deltaY: 60, ctrlKey: true });
  expect(driver.go).not.toHaveBeenCalled();
  send('#play', 'wheel', { deltaY: 60, ctrlKey: false });
  expect(driver.go).toHaveBeenCalledWith('up');
});

test('hears nothing any more once it has stopped', () => {
  const { driver, send, stop } = setup(BUTTON);
  stop();
  send('#play', 'pointerdown');
  expect(driver.begin).not.toHaveBeenCalled();
});

test('a finger on a control counts only while the picture is still coming in', () => {
  const { driver, send } = setup(BUTTON, { startsIn: () => false });
  send('#play', 'pointerdown');
  expect(driver.begin).not.toHaveBeenCalled();
  driver.isAway.mockReturnValue(true);
  send('#play', 'pointerdown');
  expect(driver.begin).toHaveBeenCalledTimes(1);
});
