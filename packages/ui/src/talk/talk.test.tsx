import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { personColourOf, talkThemes, universe } from '@knowscroll/design-tokens';
import { expectPressed, renderOn } from '../test-support/render';
import { REACTION_KINDS, REACTION_LABELS } from './reaction-kinds';
import { ReactionBar, ReactionPill } from './reaction-pill';
import { DateCapsule, QuoteStrip, ReplyChip, ReplyGone, TalkBubble } from './talk-bubble';
import { TalkThemeProvider } from './talk-theme';

describe('TalkBubble', () => {
  it('is paper and ink for another person, cobalt for you, each with its chunky shadow, dark by default', async () => {
    await renderOn(
      <>
        <TalkBubble mine={false} testID="theirs">
          <Text>theirs</Text>
        </TalkBubble>
        <TalkBubble mine testID="mine">
          <Text>mine</Text>
        </TalkBubble>
      </>,
    );
    expect(screen.getByTestId('theirs')).toHaveStyle({
      backgroundColor: universe.paper,
      boxShadow: universe.shadow.bubbleOther,
      borderBottomLeftRadius: 6,
      borderRadius: 20,
    });
    expect(screen.getByTestId('mine')).toHaveStyle({
      backgroundColor: universe.cobalt,
      boxShadow: universe.shadow.bubbleOwn,
      borderBottomRightRadius: 6,
    });
  });

  it('has its tail on the side of whoever wrote it, unless a card under it carries on', async () => {
    await renderOn(
      <TalkBubble mine={false} tail={false} testID="middle">
        <Text>middle</Text>
      </TalkBubble>,
    );
    expect(screen.getByTestId('middle')).not.toHaveStyle({ borderBottomLeftRadius: 6 });
  });

  it.each([
    [390, 286],
    [1440, 430],
  ])('keeps its lines short: on a window of %i px it is at most %i px wide', async (width, maxWidth) => {
    await renderOn(
      <TalkBubble mine={false} testID="bubble">
        <Text>why would water pile up away from the moon?</Text>
      </TalkBubble>,
      { width },
    );
    expect(screen.getByTestId('bubble')).toHaveStyle({ maxWidth });
  });

  describe('a friend’s bubble', () => {
    const ravi = 'person-ravi';
    const theirs = async (theme: 'sky' | 'daylight', by?: string) => {
      const view = await renderOn(
        <TalkThemeProvider name={theme}>
          <TalkBubble mine={false} by={by} testID="theirs">
            <Text>theirs</Text>
          </TalkBubble>
          <TalkBubble mine by={by} testID="mine">
            <Text>mine</Text>
          </TalkBubble>
        </TalkThemeProvider>,
      );
      return view.getByTestId('theirs');
    };

    it('is white in a Daylight chat of two', async () => {
      expect(await theirs('daylight')).toHaveStyle({ backgroundColor: '#FFFFFF' });
    });

    it('has their own colour in a Daylight group', async () => {
      expect(await theirs('daylight', ravi)).toHaveStyle({ backgroundColor: personColourOf(ravi).bubbleOnLight });
    });

    it('stays paper in the dark, in a group too', async () => {
      expect(await theirs('sky', ravi)).toHaveStyle({ backgroundColor: universe.paper });
    });

    it('never gives yours a friend’s colour', async () => {
      await theirs('daylight', ravi);
      expect(screen.getByTestId('mine')).toHaveStyle({ backgroundColor: universe.cobalt });
    });
  });

  it('has a yellow light round it while it is lit, and its own colour all the time', async () => {
    const bubble = (lit: boolean) => (
      <TalkBubble mine={false} lit={lit} testID="bubble">
        <Text>a</Text>
      </TalkBubble>
    );
    const { rerender } = await renderOn(bubble(false));
    expect(screen.queryByTestId('bubble-light', { includeHiddenElements: true })).toBeNull();
    await rerender(bubble(true));
    expect(screen.getByTestId('bubble-light', { includeHiddenElements: true })).toHaveStyle({
      borderColor: universe.focus,
      borderWidth: 3,
    });
    expect(screen.getByTestId('bubble')).toHaveStyle({ backgroundColor: universe.paper });
  });

  it.each(['sky', 'daylight'] as const)('is only an outline when it did not go (%s)', async (theme) => {
    await renderOn(
      <TalkThemeProvider name={theme}>
        <TalkBubble mine failed testID="failed">
          <Text>c</Text>
        </TalkBubble>
      </TalkThemeProvider>,
    );
    expect(screen.getByTestId('failed')).toHaveStyle({
      backgroundColor: 'transparent',
      borderColor: talkThemes[theme].danger,
      borderWidth: 2,
    });
  });
});

describe('DateCapsule', () => {
  it('is a heading, so a screen reader can move between days', async () => {
    await renderOn(<DateCapsule label="Sun 26 Oct" />);
    expect(screen.getByRole('header', { name: 'Sun 26 Oct' })).toBeOnTheScreen();
  });
});

describe('QuoteStrip', () => {
  it('is a button that names the author and the original, and jumps when pressed', async () => {
    const onJump = jest.fn();
    await renderOn(<QuoteStrip onOwnBubble={false} author="Ravi" preview="who is on part 2?" onJump={onJump} />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Reply to Ravi: who is on part 2?. Go to the original message' }),
    );
    expect(onJump).toHaveBeenCalledTimes(1);
  });

  it('says the original was removed, and is not a button, when there is no author', async () => {
    await renderOn(<QuoteStrip onOwnBubble author={undefined} preview="" onJump={undefined} />);
    expect(screen.getByText('Original message removed')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByLabelText('Reply to a message that was removed')).toBeOnTheScreen();
  });

  it('says a card without a note in plain words', async () => {
    await renderOn(<QuoteStrip onOwnBubble={false} author="Ravi" preview="" onJump={() => undefined} />);
    expect(screen.getByText('A shared Reel or Scroll')).toBeOnTheScreen();
  });
});

describe('ReplyChip', () => {
  it('names who is answered and cancels from its ✕', async () => {
    const onCancel = jest.fn();
    await renderOn(<ReplyChip author="Ravi" preview="moon ka bulge" onCancel={onCancel} />);
    expect(screen.getByText('Replying to Ravi')).toBeOnTheScreen();
    expect(screen.getByText('moon ka bulge')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel reply' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ReplyGone', () => {
  const onSend = jest.fn();
  const onCancel = jest.fn();

  it('says the message was removed, and sends the words without it', async () => {
    await renderOn(<ReplyGone onSend={onSend} onCancel={onCancel} />);
    expect(screen.getByText('The message you answered was removed.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Send without it' }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Cancel reply' })).toBeNull();
  });

  it('can only be put away while there is nothing to send', async () => {
    await renderOn(<ReplyGone onCancel={onCancel} />);
    expect(screen.queryByRole('button', { name: 'Send without it' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel reply' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('reactions', () => {
  it('has five, each with a word that names it', () => {
    expect(REACTION_KINDS).toEqual(['spark', 'mind_blown', 'ha', 'heart', 'question']);
    expect(Object.values(REACTION_LABELS)).toEqual(['Spark', 'Mind blown', 'Ha', 'Heart', 'Question']);
  });

  it('draws a pill that says how many people and whether the reader is one, and lists who when pressed', async () => {
    const onPress = jest.fn();
    await renderOn(<ReactionPill kind="spark" count={3} mine onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Spark, 3 people, including you' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('says one person, not one people', async () => {
    await renderOn(<ReactionPill kind="ha" count={1} mine={false} onPress={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Ha, 1 person' })).toBeOnTheScreen();
  });

  it('shows the five in a bar as toggles, the held ones pressed, and reports the one picked', async () => {
    const onPick = jest.fn();
    await renderOn(<ReactionBar held={new Set(['heart'])} onPick={onPick} />);
    expect(screen.getAllByRole('togglebutton')).toHaveLength(5);
    expectPressed(screen.getByRole('togglebutton', { name: 'Heart' }), true);
    expectPressed(screen.getByRole('togglebutton', { name: 'Spark' }), false);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Mind blown' }));
    expect(onPick).toHaveBeenCalledWith('mind_blown');
  });
});
