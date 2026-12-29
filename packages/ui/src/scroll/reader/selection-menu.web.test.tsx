import { act } from 'react';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import { SelectionMenu } from './selection-menu';
import { selectedParagraph } from './selection-menu.web';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Writes one paragraph into the page and selects its words, the way a drag across them does. */
function selectWordsIn(stopId: string, words: string): void {
  document.body.innerHTML = `<div data-ks-stop="${stopId}" data-ks-kind="read"><p id="words">${words}</p></div>`;
  const text = document.getElementById('words')!.firstChild!;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, words.length);
  range.getBoundingClientRect = () => ({ left: 100, top: 200, width: 80, height: 20 }) as DOMRect;
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

const buttons = (root: Root): TestInstance[] => root.container.queryAll((node) => node.type === 'button');

describe('what the selection menu acts on (web)', () => {
  it('is the paragraph the words are in, and the words', () => {
    selectWordsIn('the-lean', 'Earth is tilted');
    expect(selectedParagraph()).toMatchObject({ stopId: 'the-lean', text: 'Earth is tilted' });
  });

  it('is nothing for the words of a Quick answer under the paragraph: they are not the Scroll’s', () => {
    document.body.innerHTML =
      '<div data-ks-stop="the-lean" data-ks-kind="read"><div data-ks-no-ask="true"><p id="words">Nothing turns the axis</p></div></div>';
    const text = document.getElementById('words')!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 7);
    range.getBoundingClientRect = () => ({ left: 100, top: 200, width: 80, height: 20 }) as DOMRect;
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    expect(selectedParagraph()).toBeUndefined();
  });

  it('is nothing with no selection', () => {
    selectWordsIn('the-lean', 'Earth is tilted');
    window.getSelection()!.removeAllRanges();
    expect(selectedParagraph()).toBeUndefined();
  });
});

describe('the selection menu (web)', () => {
  it('offers Ask over words in a paragraph, and acts on that paragraph with the selected words', () => {
    const onAsk = jest.fn();
    const root = createRoot();
    act(() => {
      root.render(<SelectionMenu onAsk={onAsk} />);
    });
    expect(buttons(root)).toHaveLength(0);
    selectWordsIn('the-lean', 'Earth is tilted');
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(buttons(root).map((button) => button.toJSON()?.children)).toEqual([['Ask']]);
    act(() => {
      (buttons(root)[0]!.props as { onClick: () => void }).onClick();
    });
    expect(onAsk).toHaveBeenCalledWith('the-lean', 'Earth is tilted');
    // Acting puts the menu and the selection away.
    expect(buttons(root)).toHaveLength(0);
    expect(window.getSelection()?.isCollapsed).toBe(true);
  });

  it('draws its buttons in the app’s UI font, not the browser’s default face', () => {
    const root = createRoot();
    act(() => {
      root.render(<SelectionMenu onAsk={jest.fn()} />);
    });
    selectWordsIn('the-lean', 'Earth is tilted');
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    for (const button of buttons(root)) {
      const style = (button.props as { style: { fontFamily?: string } }).style;
      expect(style.fontFamily).toMatch(/^InstrumentSans,/);
    }
  });

  it('is not there where the screen has no Ask', () => {
    const root = createRoot();
    act(() => {
      root.render(<SelectionMenu />);
    });
    selectWordsIn('the-lean', 'Earth is tilted');
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(buttons(root)).toHaveLength(0);
  });

  it('goes when the selection does', () => {
    const root = createRoot();
    act(() => {
      root.render(<SelectionMenu onAsk={jest.fn()} />);
    });
    selectWordsIn('the-lean', 'Earth is tilted');
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(buttons(root)).toHaveLength(1);
    act(() => {
      window.getSelection()!.removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(buttons(root)).toHaveLength(0);
  });
});
