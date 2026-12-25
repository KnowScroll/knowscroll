import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import type { ThreadCall } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { CallCard, type CallCardProps } from './call-card';
import { callOf, callPeople, revealOf } from './call-test-calls';

const [asha, ravi] = callPeople;
const open = callOf('open');
const locked = callOf('locked', { option: 1 });

const did = { onPick: jest.fn(), onLock: jest.fn(), onAway: jest.fn(), onShow: jest.fn(), onOpen: jest.fn() };
beforeEach(() => Object.values(did).forEach((one) => one.mockClear()));
const card = (call: ThreadCall, props: Partial<CallCardProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <CallCard call={call} everyone picked={undefined} {...did} {...props} />
  </DisplayProvider>
);
/** What is drawn but hidden from a screen reader, because the row says it in its own name. */
const drawn = (words: string) => screen.queryByText(words, { includeHiddenElements: true });
const lockIt = () => screen.getByRole('button', { name: 'Lock it in' });

describe('a call that can be made', () => {
  it('asks its question, and locks only what was picked', async () => {
    const view = await render(card(open));
    expect(screen.getByText('CALL IT · BEFORE PART 2')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'When are tides biggest?' })).toBeOnTheScreen();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByText('Pick one first.')).toBeOnTheScreen();
    expect(lockIt()).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Option B. Half moon' }));
    expect(did.onPick).toHaveBeenCalledWith(1);

    await view.rerender(card(open, { picked: 1 }));
    expect(screen.getByRole('radio', { name: 'Option B. Half moon' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Option A. Full and new moon' })).not.toBeChecked();
    expect(screen.getByText('You can change it until you lock it.')).toBeOnTheScreen();
    await fireEvent.press(lockIt());
    expect(did.onLock).toHaveBeenCalledTimes(1);
  });

  it('says when the answers show, also once an answer is picked: nothing moves under the finger', async () => {
    const words = 'Answers show once everyone has finished Part 2, or after two days. Answers stay hidden until then.';
    const view = await render(card(open));
    expect(screen.getByText(words)).toBeOnTheScreen();
    await view.rerender(card(open, { picked: 1 }));
    expect(screen.getByText(words)).toBeOnTheScreen();
    await view.rerender(card(open, { everyone: false }));
    expect(screen.getByText(/once everyone who shares where they are has finished Part 2/)).toBeOnTheScreen();
  });

  it('carries no count of who has called, no person and no answer', async () => {
    await render(card(open));
    const all = JSON.stringify(screen.toJSON());
    expect(all).not.toMatch(/Spring tides|plot twist|you called it|have called|Ravi|Kenji|Asha/i);
  });

  it('can be driven by keys: a number picks, Enter locks', async () => {
    const view = await render(card(open));
    const region = screen.getByTestId('call-card');
    await fireEvent(region, 'keyDown', { nativeEvent: { key: 'Enter' } });
    expect(did.onLock).not.toHaveBeenCalled();
    await fireEvent(region, 'keyDown', { nativeEvent: { key: '3' } });
    expect(did.onPick).toHaveBeenCalledWith(2);
    await fireEvent(region, 'keyDown', { nativeEvent: { key: '4' } });
    expect(did.onPick).toHaveBeenCalledTimes(1);
    await view.rerender(card(open, { picked: 2 }));
    await fireEvent(region, 'keyDown', { nativeEvent: { key: 'Enter' } });
    expect(did.onLock).toHaveBeenCalledTimes(1);
  });

  it('locks with Enter on the answer that is picked already, and only there', async () => {
    const view = await render(card(open));
    const radio = () => screen.getByRole('radio', { name: 'Option C. Always the same' });
    // On an answer that isn't picked, Enter only picks it: the press does that.
    await fireEvent(radio(), 'keyDown', { nativeEvent: { key: 'Enter' } });
    expect(did.onLock).not.toHaveBeenCalled();
    await view.rerender(card(open, { picked: 2 }));
    await fireEvent(radio(), 'keyDown', { nativeEvent: { key: 'Enter' } });
    expect(did.onLock).toHaveBeenCalled();
  });

  it('never says that nothing was saved on a call that was: only the answer about it was lost', async () => {
    const view = await render(card(open, { notice: 'failed' }));
    expect(screen.getByTestId('call-notice')).toHaveTextContent(/Nothing was saved/);
    for (const call of [locked, revealOf(), callOf('closed')]) {
      await view.rerender(card(call, { notice: 'failed' }));
      expect(screen.queryByTestId('call-notice')).toBeNull();
    }
  });

  it('does not lock twice while a lock is on its way', async () => {
    await render(card(open, { picked: 1, locking: true }));
    const button = screen.getByRole('button', { name: 'Locking' });
    expect(button).toBeBusy();
    await fireEvent.press(button);
    await fireEvent(screen.getByTestId('call-card'), 'keyDown', { nativeEvent: { key: 'Enter' } });
    expect(did.onLock).not.toHaveBeenCalled();
  });

  it.each([
    ['changed', /This call changed\..*nothing was locked/],
    ['paused', /Recording is paused\./],
    ['failed', /Couldn’t lock it in\..*Nothing was saved/],
  ] as const)('says why a lock was not kept: %s', async (notice, words) => {
    await render(card(open, { picked: 1, notice }));
    expect(screen.getByTestId('call-notice')).toHaveTextContent(words);
  });
});

describe('a call the person locked', () => {
  it('keeps only their own answer, says how many have called, and what it waits for', async () => {
    await render(card(locked));
    expect(screen.getByText('CALLED · BEFORE PART 2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Option B. Half moon. Your call.')).toBeOnTheScreen();
    expect(drawn('Full and new moon')).toBeNull();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Lock it in' })).toBeNull();
    expect(screen.getByText('2 of 3 have called.')).toBeOnTheScreen();
    expect(screen.getByText('Answers show once everyone has finished Part 2, or after two days.')).toBeOnTheScreen();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Spring tides|plot twist|Ravi|Kenji/i);
  });

  it('shows no answers unasked to somebody who may not be done with the part', async () => {
    await render(card(revealOf(), { covered: true }));
    expect(screen.getByText('CALLED · BEFORE PART 2')).toBeOnTheScreen();
    expect(screen.getByText('The answers are in. They tell what happens in Part 2.')).toBeOnTheScreen();
    const all = JSON.stringify(screen.toJSON());
    expect(all).not.toMatch(/Spring tides|you called it|Right answer|Ravi|Kenji/i);
    await fireEvent.press(screen.getByRole('button', { name: 'Show the answers' }));
    expect(did.onShow).toHaveBeenCalledTimes(1);
  });
});

describe('the reveal', () => {
  it('says the person called it, with the right answer, why, and who called what', async () => {
    await render(card(revealOf()));
    expect(screen.getByText('REVEALED · YOU CALLED IT')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Option A. Full and new moon. Right answer. Called by you and Kenji.'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Option B. Half moon. Called by Ravi.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Option C. Always the same.')).toBeOnTheScreen();
    expect(screen.getByTestId('call-explain')).toHaveTextContent(/Spring tides come at full and new moon/);
    expect(screen.queryByTestId('call-twist')).toBeNull();
    expect(drawn('PLOT TWIST')).toBeNull();
  });

  it('calls another answer a plot twist, kindly, and never a loss', async () => {
    const twist = revealOf({
      option: 1,
      right: false,
      twist: 'Not what you expected. At half moon the tides are smallest.',
      picks: [
        { person: asha!, you: true, option: 1, right: false },
        { person: ravi!, you: false, option: 0, right: true },
      ],
      rightCount: 1,
    });
    await render(card(twist));
    expect(screen.getByText('REVEALED · A PLOT TWIST FOR YOU')).toBeOnTheScreen();
    expect(drawn('PLOT TWIST')).toBeOnTheScreen();
    expect(screen.getByLabelText('Option B. Half moon. Your call: a plot twist. Called by you.')).toBeOnTheScreen();
    expect(screen.getByTestId('call-twist')).toHaveTextContent(/^Not what you expected\./);
    expect(screen.getByTestId('call-card')).not.toHaveTextContent(/-1|\+1|lost|wrong|incorrect|miss/i);
  });

  it('names the source of a common guess only when the server sent it, and counts nobody else’s', async () => {
    const view = await render(card(revealOf()));
    expect(screen.queryByTestId('call-common-guess')).toBeNull();
    await view.rerender(card(revealOf({ guessSource: 'A Private Universe' })));
    expect(screen.getByTestId('call-common-guess')).toHaveTextContent('The common guess. Source: A Private Universe.');
    expect(screen.getByTestId('call-card')).not.toHaveTextContent(/%|across threads|most called/i);
  });
});

describe('a call that can’t be made any more', () => {
  it.each([
    ['started', 'You started this part, so it isn’t a guess now.'],
    ['revealed', 'The answers were shown before you called.'],
  ] as const)('says why: %s', async (reason, words) => {
    await render(card(callOf('closed', { reason })));
    expect(screen.getByText('CALL IT · BEFORE PART 2')).toBeOnTheScreen();
    expect(screen.getByText(words)).toBeOnTheScreen();
    expect(screen.getByLabelText('Option A. Full and new moon.')).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Lock it in' })).toBeNull();
  });
});

describe('a Scroll that was updated since the call began (D-233)', () => {
  it.each([
    ['open', callOf('open', { updated: 'held' })],
    ['locked', callOf('locked', { option: 1, updated: 'held' })],
    ['revealed', revealOf({ updated: 'held' })],
  ])('says the call keeps its question: %s', async (_stage, call) => {
    await render(card(call));
    expect(screen.getByTestId('call-updated')).toHaveTextContent(
      /^Part 2 has been updated since your thread started calling\. The call keeps the question/,
    );
  });

  it('says when a new question is asked afresh, and nothing for a current one', async () => {
    const view = await render(card(callOf('open', { updated: 'restarted' })));
    expect(screen.getByTestId('call-updated')).toHaveTextContent(/This call asks the new question afresh\.$/);
    await view.rerender(card(open));
    expect(screen.queryByTestId('call-updated')).toBeNull();
  });
});

describe('the card itself', () => {
  it('can be put away in every state', async () => {
    const view = await render(card(open));
    for (const call of [open, locked, revealOf(), callOf('closed', { reason: 'started' })]) {
      await view.rerender(card(call));
      await fireEvent.press(screen.getByRole('button', { name: 'Put the call away' }));
    }
    expect(did.onAway).toHaveBeenCalledTimes(4);
  });

  it('is one line where there is no room for it, and the line opens it', async () => {
    const view = await render(card(open, { folded: true, picked: 1 }));
    expect(screen.queryByText('When are tides biggest?')).toBeNull();
    const line = screen.getByRole('button', { name: 'Call it · before Part 2. Open the call' });
    expect(line).toBeCollapsed();
    // Its number keys belong to the answers, which can't be seen now.
    await fireEvent(screen.getByTestId('call-card'), 'keyDown', { nativeEvent: { key: '1' } });
    expect(did.onPick).not.toHaveBeenCalled();
    await fireEvent.press(line);
    expect(did.onOpen).toHaveBeenCalledTimes(1);
    await view.rerender(card(open, { picked: 1 }));
    expect(screen.getByRole('radio', { name: 'Option B. Half moon' })).toBeChecked();
  });
});

describe('when the button that was pressed goes', () => {
  it('gives its focus to the card: for the line that opens it, and for Show the answers', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
    const view = await render(card(open, { folded: true }));
    await fireEvent.press(screen.getByTestId('call-open'));
    expect(focus).toHaveBeenCalledTimes(1);
    // A keyboard comes and goes: it can be opened again.
    await view.rerender(card(open));
    await view.rerender(card(open, { folded: true }));
    await fireEvent.press(screen.getByTestId('call-open'));
    expect(focus).toHaveBeenCalledTimes(2);

    await view.rerender(card(revealOf(), { covered: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Show the answers' }));
    expect(focus).toHaveBeenCalledTimes(3);
    focus.mockRestore();
  });
});
