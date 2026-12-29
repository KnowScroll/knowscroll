import { readerKeyOf } from './reader-keys';

describe('the reader keys', () => {
  it('read a paragraph with the arrows, a screen with Space and the Page keys, and go to either end with Home and End', () => {
    expect(readerKeyOf('ArrowDown')).toEqual({ action: 'next-stop' });
    expect(readerKeyOf('ArrowUp')).toEqual({ action: 'previous-stop' });
    expect(readerKeyOf(' ')).toEqual({ action: 'page-down' });
    expect(readerKeyOf(' ', true)).toEqual({ action: 'page-up' });
    expect(readerKeyOf('PageDown')).toEqual({ action: 'page-down' });
    expect(readerKeyOf('PageUp')).toEqual({ action: 'page-up' });
    expect(readerKeyOf('Home')).toEqual({ action: 'to-start' });
    expect(readerKeyOf('End')).toEqual({ action: 'to-end' });
  });

  it('move between Parts, topics and the Universe, and open Ask', () => {
    expect(readerKeyOf('ArrowRight')).toEqual({ action: 'next-part' });
    expect(readerKeyOf('ArrowLeft')).toEqual({ action: 'previous-part' });
    expect(readerKeyOf('N')).toEqual({ action: 'next-topic' });
    expect(readerKeyOf('u')).toEqual({ action: 'universe' });
    expect(readerKeyOf('?')).toEqual({ action: 'ask' });
  });

  it('give each row of the ••• sheet and each control at the foot its key, whatever Shift or Caps Lock does', () => {
    expect(readerKeyOf('s')).toEqual({ action: 'save' });
    expect(readerKeyOf('S', true)).toEqual({ action: 'save' });
    expect(readerKeyOf('h')).toEqual({ action: 'share-moment' });
    expect(readerKeyOf('l')).toEqual({ action: 'like' });
    expect(readerKeyOf('L')).toEqual({ action: 'like' });
    expect(readerKeyOf('t')).toEqual({ action: 'text-version' });
    expect(readerKeyOf('R')).toEqual({ action: 'report' });
  });

  it('leave every other key to the browser', () => {
    for (const key of ['x', 'p', 'Tab', 'Enter', '1', '5', '0', 'Shift']) expect(readerKeyOf(key)).toBeUndefined();
  });
});
