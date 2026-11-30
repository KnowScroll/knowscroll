import { readBirthParams } from './birth-gallery-params';

describe('the birth gallery address', () => {
  it('draws the shell just open on a core of 44 as a still', () => {
    expect(readBirthParams({})).toEqual({ t: 1.3, radius: 44, play: false });
  });

  it('reads t, r and play', () => {
    expect(readBirthParams({ t: '2.5', r: '88', play: '1' })).toEqual({ t: 2.5, radius: 88, play: true });
  });

  it('keeps t within the birth and r within reason, and falls back when they are not numbers', () => {
    expect(readBirthParams({ t: '99' }).t).toBe(5.2);
    expect(readBirthParams({ t: '-1' }).t).toBe(0);
    expect(readBirthParams({ t: 'soon' }).t).toBe(1.3);
    expect(readBirthParams({ t: '' }).t).toBe(1.3);
    expect(readBirthParams({ r: '2' }).radius).toBe(8);
    expect(readBirthParams({ r: '9000' }).radius).toBe(200);
    expect(readBirthParams({ r: 'big' }).radius).toBe(44);
  });
});
