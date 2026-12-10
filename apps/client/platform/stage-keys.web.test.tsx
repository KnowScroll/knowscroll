import { act } from 'react';
import { createRoot } from 'test-renderer';
import { useStageKeys } from '../features/universe/voyage/use-stage-keys.web';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The Universe's keys, heard on the window, in a real DOM: where the keyboard is decides whether one flies. */
describe('the Universe keys, wherever the keyboard is on its screen (#932)', () => {
  let taken: string[];
  let root: ReturnType<typeof createRoot>;
  const take = (name: string) => {
    taken.push(name);
    return '+-wasdijklpty'.includes(name.toLowerCase());
  };
  function Host({ enabled }: { enabled: boolean }) {
    useStageKeys(take, enabled);
    return null;
  }
  /** Sends a key from `target` (it bubbles up to the window); says whether the page's own action was prevented. */
  const press = (target: Element, key: string, init: KeyboardEventInit = {}): boolean => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const add = <T extends HTMLElement>(tag: string, attributes: Record<string, string> = {}): T => {
    const node = document.createElement(tag) as T;
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    document.body.append(node);
    node.focus();
    return node;
  };
  beforeEach(() => {
    taken = [];
    root = createRoot();
    act(() => root.render(<Host enabled />));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
  });

  it('moves a stop with `-` while a rail button has the focus, and does not also act on the page', () => {
    const rail = add('button');
    expect(press(rail, '-')).toBe(true);
    expect(taken).toEqual(['-']);
  });

  it('takes the key from a place button, a chip and the page itself', () => {
    for (const target of [add('button'), add('a', { href: '#x' }), document.body]) press(target, 'w');
    expect(taken).toEqual(['w', 'w', 'w']);
  });

  it('leaves typing alone: a field, a text area and an editable box keep their keys', () => {
    for (const target of [
      add('input', { type: 'search' }),
      add('textarea'),
      add('div', { contenteditable: 'true', tabindex: '0' }),
    ]) {
      expect(press(target, 'w')).toBe(false);
      expect(press(target, '+')).toBe(false);
    }
    expect(taken).toEqual([]);
  });

  it('leaves Enter and Space to the button, so it still opens', () => {
    const button = add('button');
    expect(press(button, 'Enter')).toBe(false);
    expect(press(button, ' ')).toBe(false);
    expect(taken).toEqual([]);
  });

  it('leaves the person’s shortcuts alone', () => {
    const button = add('button');
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(press(button, '-', init)).toBe(false);
    }
    expect(taken).toEqual([]);
  });

  it('is silent while a dialog or sheet is open, wherever the focus is', () => {
    add('div', { role: 'dialog' });
    const outside = add('button');
    press(outside, '+');
    expect(taken).toEqual([]);
  });

  it('is silent while it is not enabled, and ends with the screen', () => {
    const button = add('button');
    act(() => root.render(<Host enabled={false} />));
    press(button, '+');
    expect(taken).toEqual([]);
    act(() => root.render(<Host enabled />));
    press(button, '+');
    expect(taken).toEqual(['+']);
    act(() => root.unmount());
    press(button, '+');
    expect(taken).toEqual(['+']);
    root = createRoot();
  });

  it('does not stop a key the Universe has no use for', () => {
    const button = add('button');
    expect(press(button, 'x')).toBe(false);
    expect(taken).toEqual(['x']);
  });
});
