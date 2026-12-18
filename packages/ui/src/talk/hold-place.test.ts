import { holdPlace, MORE, pickerSpot, reactionAt, type WindowRect } from './hold-place';

const phone = { width: 390, height: 844 };
const safe = { top: 0, bottom: 0 };
const theirs = (y: number, height = 45): WindowRect => ({ x: 16, y, width: 237, height });
const mine = (y: number): WindowRect => ({ x: 232, y, width: 142, height: 45 });
const place = (message: WindowRect, more: Partial<Parameters<typeof holdPlace>[0]> = {}) =>
  holdPlace({ message, window: phone, safe, menuHeight: 156, reactions: true, align: 'start', ...more });

describe('where the hold menu goes', () => {
  it('leaves the message where it is when everything fits round it', () => {
    const held = place(theirs(400));
    expect(held.message).toEqual({ top: 400, maxHeight: 45 });
    expect(held.picker).toMatchObject({ left: 16, top: 400 - 12 - 68, width: 306, size: 54 });
    expect(held.menuTop).toBe(400 + 45 + 12);
  });

  it('comes down from the top, so the lifted reaction and its name fit over it', () => {
    const { picker } = place(theirs(20));
    expect(picker.top).toBeGreaterThanOrEqual(48);
  });

  it('comes up from the bottom, so the last action fits under it', () => {
    const { menuTop } = place(theirs(780));
    expect(menuTop + 156).toBeLessThanOrEqual(844 - 12);
  });

  it('cuts a message that is taller than the window, and keeps the reactions and the actions', () => {
    const held = place(theirs(-300, 1400));
    expect(held.picker.top).toBeGreaterThanOrEqual(48);
    expect(held.menuTop + 156).toBeLessThanOrEqual(844 - 12);
    expect(held.message.maxHeight).toBeLessThan(600);
    expect(held.menuTop).toBe(held.message.top + held.message.maxHeight + 12);
  });

  it('keeps the actions in the window when there is no room for all of it, and says how tall they can be', () => {
    const sideways = { width: 568, height: 320 };
    const held = place(theirs(120), { window: sideways });
    expect(held.menuTop + held.menuHeight).toBeLessThanOrEqual(320 - 12);
    expect(held.menuHeight).toBeLessThan(156);
    const tall = place(theirs(300), { window: { width: 320, height: 568 }, menuHeight: 400 });
    expect(tall.menuTop + tall.menuHeight).toBeLessThanOrEqual(568 - 12);
    expect(tall.menuHeight).toBeGreaterThanOrEqual(200);
    expect(place(theirs(400)).menuHeight).toBe(156);
  });

  it('keeps the actions in the window sideways, on either side', () => {
    const narrow = { width: 320, height: 568 };
    const beside = { x: 60, y: 300, width: 120, height: 45 };
    expect(place(beside, { window: narrow }).menuLeft).toBe(320 - 12 - 270);
    expect(place({ ...beside, x: 100 }, { window: narrow, align: 'end' }).menuLeft).toBe(12);
    expect(place(theirs(400)).menuLeft).toBe(16);
    expect(place(mine(400), { align: 'end' }).menuLeft).toBe(374 - 270);
    expect(place(theirs(400), { window: { width: 280, height: 568 } }).menuWidth).toBe(280 - 24);
  });

  it('stands on the right for your own message', () => {
    expect(place(mine(400), { align: 'end' }).picker.left).toBe(374 - 306);
  });

  it('fits a 320 px phone with five targets of 44 px or more', () => {
    const { picker } = place(theirs(400), { window: { width: 320, height: 568 } });
    expect(picker.left).toBeGreaterThanOrEqual(12);
    expect(picker.left + picker.width).toBeLessThanOrEqual(308);
    expect(picker.size).toBeGreaterThanOrEqual(44);
  });

  it('has room for a sixth place, the + for any other emoji, on a 320 px phone too', () => {
    expect(place(theirs(400), { more: true }).picker).toMatchObject({ left: 14, size: 54, width: 6 * 54 + 5 * 4 + 20 });
    const { picker } = place(theirs(400), { more: true, window: { width: 320, height: 568 } });
    expect(picker.size).toBeGreaterThanOrEqual(44);
    expect(picker.left).toBeGreaterThanOrEqual(8);
    expect(picker.left + picker.width).toBeLessThanOrEqual(312);
  });

  it('puts all emoji where the actions were, and lifts the message as far as they need', () => {
    const low = place(theirs(780), { reactions: false, menuHeight: 436, menuWide: 340 });
    expect(low.menuTop + 436).toBe(844 - 12);
    expect(low.message.top + low.message.maxHeight + 12).toBe(low.menuTop);
    expect(low.menuWidth).toBe(340);
    expect(place(mine(100), { reactions: false, menuHeight: 436, menuWide: 340, align: 'end' }).menuLeft).toBe(34);
  });

  it('takes no room for reactions where none can be given', () => {
    expect(place(theirs(20), { reactions: false }).message.top).toBe(20);
  });
});

describe('the reaction under a finger', () => {
  const { picker } = place(theirs(400));
  const middle = (index: number) => picker.left + 10 + index * 58 + 27;

  it.each(['spark', 'mind_blown', 'ha', 'heart', 'question'] as const)('is %s over its own place', (kind) => {
    const index = ['spark', 'mind_blown', 'ha', 'heart', 'question'].indexOf(kind);
    expect(reactionAt({ x: middle(index), y: picker.top + 34 }, picker)).toBe(kind);
  });

  it('still counts a little above it, where it lifts to, and below it down to the message, never on the message', () => {
    expect(reactionAt({ x: middle(1), y: picker.top - 30 }, picker)).toBe('mind_blown');
    expect(reactionAt({ x: middle(1), y: picker.top + 68 + 11 }, picker)).toBe('mind_blown');
    expect(reactionAt({ x: middle(1), y: 400 + 5 }, picker)).toBeUndefined();
  });

  it('is none away from the five', () => {
    expect(reactionAt({ x: middle(1), y: picker.top + 200 }, picker)).toBeUndefined();
    expect(reactionAt({ x: picker.left + picker.width + 30, y: picker.top + 34 }, picker)).toBeUndefined();
    expect(reactionAt({ x: middle(1), y: picker.top - 120 }, picker)).toBeUndefined();
  });

  it('is the + on the sixth place, where there is one', () => {
    const six = place(theirs(400), { more: true }).picker;
    const last = { x: six.left + six.width - 10 - six.size / 2, y: six.top + 34 };
    expect(reactionAt(last, six)).toBe(MORE);
    expect(reactionAt({ x: middle(5), y: picker.top + 34 }, picker)).toBeUndefined();
  });

  it('starts its flight from where it was lifted to', () => {
    const spot = pickerSpot('mind_blown', picker);
    expect(spot.x + spot.size / 2).toBe(middle(1));
    expect(spot.y + spot.size / 2).toBe(picker.top + 34 - 20);
  });
});
