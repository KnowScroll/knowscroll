import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Keyboard, Pressable } from 'react-native';
import { awayKey, callKey, type OwnPlace } from '@knowscroll/client-core';
import type { ThreadCall } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { CallAtEnd } from './call-at-end';
import { callOf, revealOf } from './call-test-calls';
import { useCallInChat } from './use-call-in-chat';

/** The call before Part 3: another question, of another Scroll. */
const next = { part: 3, assetId: '0199a000-0000-7000-8000-000000000041', prompt: 'What comes next?' };
const two = callOf('open');
const three = callOf('open', next);
const reveal = revealOf();
const done: OwnPlace = { part: 2, state: 'finished' };

const lock = jest.fn();
beforeEach(() => {
  jest.useFakeTimers();
  lock.mockClear();
});
afterEach(() => jest.useRealTimers());

interface Given {
  readonly calls: readonly ThreadCall[];
  readonly own?: OwnPlace | undefined;
  readonly front?: boolean;
  readonly inView?: boolean;
  readonly room?: number;
  readonly seen?: readonly string[];
  readonly away?: readonly string[];
}
/** A thread with only its end. What the device remembers is kept here as the real one does, and drawn in one line. */
function End({ calls, own, front = true, inView = true, room = 600, ...kept }: Given) {
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set(kept.seen));
  const [away, setAway] = useState<ReadonlySet<string>>(new Set(kept.away));
  const at = useCallInChat({
    calls: {
      controller: { lock } as never,
      state: { phase: 'ready', calls, locking: undefined, notice: undefined },
      seen,
      markSeen: (call) => setSeen((now) => (now.has(callKey(call)) ? now : new Set(now).add(callKey(call)))),
      away,
      setAway: (call, put) =>
        setAway((now) => new Set([...now].filter((key) => key !== awayKey(call)).concat(put ? [awayKey(call)] : []))),
    },
    own,
    front,
    inView,
  });
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="chip 2" onPress={() => at.bring(2)} />
      <Pressable testID={`seen:${String(seen.size)} away:${String(away.size)} gone:${String(at.putAway)}`} />
      <CallAtEnd at={at} everyone room={room} notice={undefined} locking={false} />
    </>
  );
}
const end = (given: Given) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <End {...given} />
  </DisplayProvider>
);
const pass = (time = 400) => act(() => jest.advanceTimersByTime(time));
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const putAway = () => press('Put the call away');
const hidden = { includeHiddenElements: true };
const pressAgain = () => fireEvent.press(screen.getByRole('button', { name: 'Put the call away', ...hidden }));
const question = () => screen.queryByTestId('call-prompt')?.props['children'] as string | undefined;

describe('the call at the end of a thread (D-512)', () => {
  it('stands there by itself while it can be made, and goes when it is put away', async () => {
    await render(end({ calls: [two] }));
    expect(question()).toBe('When are tides biggest?');
    await putAway();
    // It leaves first.
    expect(screen.getByTestId('call-card', { includeHiddenElements: true })).toBeOnTheScreen();
    await pass();
    expect(screen.queryByTestId('call-card')).toBeNull();
    expect(screen.getByTestId('seen:0 away:1 gone:1')).toBeOnTheScreen();
  });

  it('comes back from its chip, and is no longer put away', async () => {
    await render(end({ calls: [two], away: [awayKey(two)] }));
    expect(screen.queryByTestId('call-card')).toBeNull();
    await press('chip 2');
    expect(question()).toBe('When are tides biggest?');
    expect(screen.getByTestId('seen:0 away:0 gone:0')).toBeOnTheScreen();
  });

  it('locks what was picked', async () => {
    await render(end({ calls: [two] }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Option B. Half moon' }));
    await press('Lock it in');
    expect(lock).toHaveBeenCalledWith(two, 1);
  });

  it('drops a pick when the question changes under it (D-233)', async () => {
    const view = await render(end({ calls: [two] }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Option B. Half moon' }));
    await view.rerender(end({ calls: [callOf('open', { assetRevision: 2, prompt: 'When are tides smallest?' })] }));
    expect(question()).toBe('When are tides smallest?');
    expect(screen.getByRole('radio', { name: 'Option B. Half moon' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Lock it in' })).toBeDisabled();
    // And says so, until they choose again.
    expect(screen.getByTestId('call-notice')).toHaveTextContent(/This call changed\./);
    await fireEvent.press(screen.getByRole('radio', { name: 'Option A. Full and new moon' }));
    expect(screen.queryByTestId('call-notice')).toBeNull();
  });

  it('takes no press while it leaves: a second one would be for the call that comes after it', async () => {
    await render(end({ calls: [two, three] }));
    await putAway();
    await pressAgain();
    await fireEvent.press(screen.getAllByRole('radio', hidden)[0]!);
    await pass();
    expect(question()).toBe('What comes next?');
    expect(screen.getAllByRole('radio')[0]).not.toBeChecked();
    expect(screen.getByTestId('seen:0 away:1 gone:1')).toBeOnTheScreen();
    // Each time it goes, the focus has to go somewhere.
    await putAway();
    expect(screen.getByTestId('seen:0 away:2 gone:2')).toBeOnTheScreen();
  });

  it('opens only the newest of several reveals, and the others when they are asked for (D-389)', async () => {
    const after = { ...revealOf(), ...next };
    await render(end({ calls: [reveal, after], own: { part: 4, state: 'on' } }));
    expect(question()).toBe('What comes next?');
    await pass();
    expect(question()).toBe('What comes next?');
    await putAway();
    await pass();
    expect(screen.queryByTestId('call-card')).toBeNull();
    expect(screen.getByTestId('seen:1 away:0 gone:1')).toBeOnTheScreen();
    await press('chip 2');
    expect(screen.getByTestId('call-explain')).toBeOnTheScreen();
  });

  it('opens answers that were put away covered, once the person has finished the part', async () => {
    const view = await render(end({ calls: [reveal], own: { part: 2, state: 'on' } }));
    await putAway();
    await pass();
    expect(screen.queryByTestId('call-card')).toBeNull();
    await view.rerender(end({ calls: [reveal], own: done }));
    expect(screen.getByTestId('call-explain')).toBeOnTheScreen();
  });

  it('shows a reveal of a part the person finished in place of the next call, once, and then the next call', async () => {
    const view = await render(end({ calls: [callOf('locked'), three], own: done }));
    expect(question()).toBe('What comes next?');
    await view.rerender(end({ calls: [reveal, three], own: done }));
    await pass();
    expect(screen.getByText('REVEALED · YOU CALLED IT')).toBeOnTheScreen();
    expect(screen.getByTestId('seen:1 away:0 gone:0')).toBeOnTheScreen();
    await putAway();
    await pass();
    expect(question()).toBe('What comes next?');
  });

  it('keeps the call the person is choosing in when a reveal comes, with its pick', async () => {
    const view = await render(end({ calls: [callOf('locked'), three], own: done }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Option A. Full and new moon' }));
    await view.rerender(end({ calls: [reveal, three], own: done }));
    await pass();
    expect(question()).toBe('What comes next?');
    expect(screen.getByRole('radio', { name: 'Option A. Full and new moon' })).toBeChecked();
    expect(screen.getByTestId('seen:0 away:0 gone:0')).toBeOnTheScreen();
    await putAway();
    await pass();
    expect(screen.getByText('REVEALED · YOU CALLED IT')).toBeOnTheScreen();
  });

  it('changes nothing behind another screen: the reveal is there when the person is back', async () => {
    const view = await render(end({ calls: [callOf('locked')], own: done }));
    await view.rerender(end({ calls: [reveal], own: done, front: false }));
    expect(screen.getByText('CALLED · BEFORE PART 2')).toBeOnTheScreen();
    expect(screen.getByTestId('seen:0 away:0 gone:0')).toBeOnTheScreen();
    await view.rerender(end({ calls: [reveal], own: done }));
    expect(screen.getByText('REVEALED · YOU CALLED IT')).toBeOnTheScreen();
  });

  it('counts a reveal as shown only once the end of the chat could be seen', async () => {
    const view = await render(end({ calls: [reveal], own: done, inView: false }));
    expect(screen.getByTestId('seen:0 away:0 gone:0')).toBeOnTheScreen();
    await view.rerender(end({ calls: [reveal], own: done }));
    expect(screen.getByTestId('seen:1 away:0 gone:0')).toBeOnTheScreen();
  });

  it('covers the answers for somebody who shows no place, until they ask (D-389)', async () => {
    const view = await render(end({ calls: [callOf('locked')] }));
    await view.rerender(end({ calls: [reveal] }));
    expect(screen.getByText('CALLED · BEFORE PART 2')).toBeOnTheScreen();
    expect(screen.queryByTestId('call-explain')).toBeNull();
    await press('Show the answers');
    expect(screen.getByText('REVEALED · YOU CALLED IT')).toBeOnTheScreen();
    expect(screen.getByTestId('seen:1 away:0 gone:0')).toBeOnTheScreen();
  });

  it('opens an older reveal from its chip', async () => {
    await render(end({ calls: [reveal], own: done, seen: [callKey(reveal)] }));
    expect(screen.queryByTestId('call-card')).toBeNull();
    await press('chip 2');
    expect(screen.getByTestId('call-explain')).toBeOnTheScreen();
  });

  it('says why a call closed while it stood there, and is not there the next time', async () => {
    const closed = callOf('closed');
    const view = await render(end({ calls: [two] }));
    await view.rerender(end({ calls: [closed] }));
    expect(screen.getByText('You started this part, so it isn’t a guess now.')).toBeOnTheScreen();
    await view.unmount();
    await render(end({ calls: [closed] }));
    expect(screen.queryByTestId('call-card')).toBeNull();
  });
});

describe('where a keyboard leaves no room', () => {
  it('is one line, which puts the keyboard away and opens it; the pick is kept', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const view = await render(end({ calls: [two] }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Option B. Half moon' }));
    await view.rerender(end({ calls: [two], room: 300 }));
    expect(question()).toBeUndefined();
    await press('Call it · before Part 2. Open the call');
    expect(dismiss).toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Option B. Half moon' })).toBeChecked();
    // There is room again, and then none again: it is one line again.
    await view.rerender(end({ calls: [two] }));
    await view.rerender(end({ calls: [two], room: 300 }));
    expect(question()).toBeUndefined();
  });
});
