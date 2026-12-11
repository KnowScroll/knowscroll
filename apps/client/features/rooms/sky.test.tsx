import type * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope, RoomSkyController, RoomSkyState } from '@knowscroll/client-core';
import type { RoomDebate, RoomSky } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { DebateCard } from './debate-card';
import { NowStrip } from './now-strip';
import { StartTopicSheet } from './start-topic-sheet';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
}));
const mockSky: { current: { controller: Partial<RoomSkyController>; state: Partial<RoomSkyState> } } = {
  current: { controller: {}, state: {} },
};
jest.mock('./use-room', () => ({ useRoomSky: () => mockSky.current }));

const id = (n: number) => `0199e000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('the Now strip and the room’s sky', () => {
  const sky = (patch: Partial<RoomSky> = {}): RoomSky => ({ lit: 3, of: 7, state: 'forming', finished: 0, ...patch });
  const scope = {} as AccountScope;
  const skyView = (patch: Record<string, unknown> = {}) => ({
    status: 'ready',
    sky: sky(),
    starsPerDay: 3,
    stars: [
      { act: 'daily_solved', day: '2026-10-27', constellation: 1 },
      { act: 'debate_closed', day: '2026-10-26', constellation: 1 },
      { act: 'answer_useful', day: '2026-10-25', constellation: 1 },
    ],
    ...patch,
  });

  it('shows the sky as "3 of 7", never a number of people, and no Today chip', async () => {
    await wrap(<NowStrip scope={scope} roomId={id(1)} sky={sky()} />);
    expect(screen.getByLabelText('Room sky, 3 of 7 stars')).toBeOnTheScreen();
    expect(screen.queryByText(/online|here/i)).not.toBeOnTheScreen();
    expect(screen.queryByTestId('now-today')).not.toBeOnTheScreen();
  });

  it('shows an empty sky as "0 of 7"', async () => {
    await wrap(<NowStrip scope={scope} roomId={id(1)} sky={sky({ lit: 0 })} />);
    expect(screen.getByLabelText('Room sky, 0 of 7 stars')).toBeOnTheScreen();
  });

  it('opens the sky: lit stars are buttons that say which moment they were, the rest are only marks', async () => {
    mockSky.current = { controller: {}, state: { phase: 'ready', view: skyView() as never, working: false } };
    await wrap(<NowStrip scope={scope} roomId={id(1)} sky={sky()} />);
    await fireEvent.press(screen.getByTestId('now-sky'));
    expect(screen.getByTestId('sky-line')).toHaveTextContent('3 of 7 stars');
    expect(screen.getByRole('button', { name: 'Star 1 of 7' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Star 3 of 7' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Star 4 of 7' })).not.toBeOnTheScreen();
    expect(screen.getByTestId('sky-moment')).toHaveTextContent('Tap a star to see the moment that earned it.');
    await fireEvent.press(screen.getByRole('button', { name: 'Star 1 of 7' }));
    // Stars are shown oldest first: the first earned was an answer someone found useful, on 25 Oct.
    expect(screen.getByTestId('sky-moment')).toHaveTextContent('An answer marked useful · 25 Oct');
    expect(screen.getByText(/4 more stars light the station on its members’ maps/)).toBeOnTheScreen();
    // The cap is the server's number, not the screen's.
    expect(screen.getByText(/up to 3 a day/)).toBeOnTheScreen();
  });

  describe('how each star was earned, and flair (R3 E5)', () => {
    const asha = { kind: 'person' as const, personId: id(70), handle: 'ci.asha', displayName: 'Asha' };
    const moments = [
      { act: 'launch_finished', day: '2026-10-26', constellation: 1, played: 5 },
      { act: 'answer_useful', day: '2026-10-25', constellation: 1, by: asha, opens: { discussionId: id(80) } },
      {
        act: 'debate_closed',
        day: '2026-10-24',
        constellation: 1,
        title: 'Is Pluto a planet?',
        opens: { discussionId: id(81) },
      },
      { act: 'daily_solved', day: '2026-10-23', constellation: 1 },
      { act: 'answer_useful', day: '2026-10-22', constellation: 1 },
    ];
    const openSky = async (state: Partial<RoomSkyState>, controller: Partial<RoomSkyController> = {}) => {
      mockSky.current = {
        controller,
        state: {
          phase: 'ready',
          working: false,
          view: skyView({ sky: sky({ lit: 5 }), stars: moments }) as never,
          ...state,
        },
      };
      await wrap(<NowStrip scope={scope} roomId={id(1)} roomName="Space room" sky={sky({ lit: 5 })} />);
      await fireEvent.press(screen.getByTestId('now-sky'));
    };
    const card = (patch: Record<string, unknown> = {}) =>
      ({
        status: 'ready',
        earned: ['first_answer', 'launch_regular'],
        // The server sends a partway count only for a mark made of the person's own acts (D-342), never Good question.
        coming: [{ flair: 'flaw_finder', have: 2, of: 3 }],
        shown: 'first_answer',
        ...patch,
      }) as never;

    it('lists each lit star’s moment below the art, newest first, in the words the server read for this reader', async () => {
      await openSky({});
      const lines = [
        'Launch, 26 Oct · 5 played',
        'Asha’s answer marked useful · 25 Oct',
        'Debate closed: Is Pluto a planet? · 24 Oct',
        'Spot the flaw found · 23 Oct',
        'An answer marked useful · 22 Oct',
      ];
      lines.forEach((words, index) =>
        expect(screen.getByTestId(`star-moment-${String(index)}`)).toHaveTextContent(words),
      );
      expect(screen.getByText('How each star was earned')).toBeOnTheScreen();
    });

    it('opens the discussion of a moment that has one, and leaves the others as words', async () => {
      await openSky({});
      expect(screen.queryByRole('link', { name: /Launch, 26 Oct/ })).not.toBeOnTheScreen();
      expect(screen.queryByRole('link', { name: /An answer marked useful · 22 Oct/ })).not.toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('link', { name: 'Asha’s answer marked useful · 25 Oct, open it' }));
      expect(mockPush).toHaveBeenLastCalledWith(`/rooms/${id(1)}/t/${id(80)}`);
    });

    it('opens a debate’s discussion from its moment, and closes the sheet first', async () => {
      await openSky({});
      await fireEvent.press(screen.getByRole('link', { name: 'Debate closed: Is Pluto a planet? · 24 Oct, open it' }));
      expect(mockPush).toHaveBeenLastCalledWith(`/rooms/${id(1)}/t/${id(81)}`);
      expect(screen.queryByTestId('star-moments')).not.toBeOnTheScreen();
    });

    it('says the same words when a star is tapped in the art', async () => {
      await openSky({});
      await fireEvent.press(screen.getByRole('button', { name: 'Star 3 of 7' }));
      expect(screen.getByTestId('sky-moment')).toHaveTextContent('Debate closed: Is Pluto a planet? · 24 Oct');
    });

    it('draws the person’s own flair: the one showing, the ones earned and the one partway with how far', async () => {
      await openSky({ flair: card() });
      expect(screen.getByText('You in Space room')).toBeOnTheScreen();
      expect(screen.getByTestId('flair-shown')).toHaveTextContent('First answer · Showing');
      expect(screen.getByTestId('flair-earned-launch_regular')).toHaveTextContent('Launch regular');
      expect(screen.getByTestId('flair-coming-flaw_finder')).toHaveTextContent('Flaw finder · 2/3');
      expect(screen.queryByTestId('flair-coming-good_question')).not.toBeOnTheScreen();
      expect(screen.getByText('Only you see this card. Others see the one mark beside your name.')).toBeOnTheScreen();
      // No karma, no total, no ranking of people.
      expect(screen.queryByText(/karma|leaderboard|rank|level|points|total/i)).not.toBeOnTheScreen();
    });

    it('says how flair is earned when there is none yet, and offers no choice', async () => {
      await openSky({ flair: card({ earned: [], coming: [], shown: undefined }) });
      expect(screen.getByTestId('flair-empty')).toBeOnTheScreen();
      expect(screen.queryByTestId('flair-choose')).not.toBeOnTheScreen();
    });

    it('chooses what shows beside the name: a mark, the first on the card, or nothing, as a radio group', async () => {
      const chooseFlair = jest.fn(() => Promise.resolve(true));
      await openSky({ flair: card() }, { chooseFlair });
      expect(screen.queryByTestId('flair-chooser')).not.toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('flair-choose'));
      expect(screen.getByRole('radio', { name: 'The first on the card' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'First answer' })).not.toBeChecked();
      await fireEvent.press(screen.getByRole('radio', { name: 'Launch regular' }));
      expect(chooseFlair).toHaveBeenLastCalledWith('launch_regular');
      await fireEvent.press(screen.getByRole('radio', { name: 'Nothing' }));
      expect(chooseFlair).toHaveBeenLastCalledWith('none');
      await fireEvent.press(screen.getByRole('radio', { name: 'The first on the card' }));
      expect(chooseFlair).toHaveBeenLastCalledWith('auto');
    });

    it('says it plainly when the flair is hidden, and checks the choice that was made', async () => {
      await openSky({ flair: card({ choice: 'none', shown: undefined }) });
      expect(screen.getByTestId('flair-hidden')).toBeOnTheScreen();
      expect(screen.queryByTestId('flair-shown')).not.toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('flair-choose'));
      expect(screen.getByRole('radio', { name: 'Nothing' })).toBeChecked();
    });

    it('still shows the sky when the flair card could not be read', async () => {
      await openSky({ flair: undefined });
      expect(screen.queryByTestId('flair-card')).not.toBeOnTheScreen();
      expect(screen.getByTestId('sky-line')).toHaveTextContent('5 of 7 stars');
    });
  });

  it('offers three names while a vote is open, chooses one, and shows counts only to a member who has voted', async () => {
    const name = jest.fn(() => Promise.resolve(true));
    const naming = {
      constellation: 1,
      candidates: ['The Lantern', 'The Kite', 'The Ferry'],
      closesAt: '2026-10-28T08:00:00.000Z',
    };
    mockSky.current = {
      controller: { name },
      state: {
        phase: 'ready',
        working: false,
        view: skyView({ sky: sky({ lit: 7, state: 'naming', finished: 1 }), naming }) as never,
      },
    };
    await wrap(<NowStrip scope={scope} roomId={id(1)} sky={sky({ lit: 7, state: 'naming', finished: 1 })} />);
    await fireEvent.press(screen.getByTestId('now-sky'));
    expect(screen.getByText('Name this constellation')).toBeOnTheScreen();
    expect(screen.queryByText(/\d votes?$/)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('sky-name-1'));
    // The vote names the constellation the sheet showed (naming.constellation) and the name's place in its list.
    expect(name).toHaveBeenCalledWith(1, 1);
  });

  it('shows the counts once the member has voted, and the name once the room chose it', async () => {
    const naming = {
      constellation: 1,
      candidates: ['The Lantern', 'The Kite', 'The Ferry'],
      closesAt: '2026-10-28T08:00:00.000Z',
      yourVote: 1,
      votes: [1, 2, 0],
    };
    mockSky.current = {
      controller: {},
      state: {
        phase: 'ready',
        working: false,
        view: skyView({ sky: sky({ lit: 7, state: 'naming', finished: 1 }), naming }) as never,
      },
    };
    const first = await wrap(
      <NowStrip scope={scope} roomId={id(1)} sky={sky({ lit: 7, state: 'naming', finished: 1 })} />,
    );
    await fireEvent.press(screen.getByTestId('now-sky'));
    expect(screen.getByLabelText('The Kite, 2 votes')).toBeOnTheScreen();
    await first.unmount();
    const named = sky({ lit: 7, state: 'named', finished: 1, constellationName: 'The Kite' });
    mockSky.current = {
      controller: {},
      state: { phase: 'ready', working: false, view: skyView({ sky: named }) as never },
    };
    await wrap(<NowStrip scope={scope} roomId={id(1)} sky={named} />);
    await fireEvent.press(screen.getByTestId('now-sky'));
    expect(screen.getByText(/Seven stars, named The Kite/)).toBeOnTheScreen();
    expect(screen.queryByText('Name this constellation')).not.toBeOnTheScreen();
  });
});

describe('a debate', () => {
  const debate = (patch: Partial<RoomDebate> = {}): RoomDebate => ({
    sides: [{ text: 'Dark matter' }, { text: 'Modified gravity' }],
    closesAt: '2026-10-31T14:00:00.000Z',
    state: 'open',
    ...patch,
  });

  it('shows no count before the reader has voted, and a vote is one tap on a side', async () => {
    const onVote = jest.fn();
    await wrap(<DebateCard debate={debate()} canVote onVote={onVote} />);
    expect(screen.getByText('Choose a side to see how the room is voting.')).toBeOnTheScreen();
    expect(screen.queryByText(/\d votes?/)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('debate-side-b'));
    expect(onVote).toHaveBeenCalledWith('b');
  });

  it('shows the counts after a vote, lets the vote change, and says how many chose a side and never who', async () => {
    const onVote = jest.fn();
    await wrap(
      <DebateCard
        debate={debate({
          yourVote: 'a',
          sides: [
            { text: 'Dark matter', votes: 5 },
            { text: 'Modified gravity', votes: 2 },
          ],
        })}
        canVote
        onVote={onVote}
      />,
    );
    expect(screen.getByLabelText('Dark matter, 5 votes')).toBeOnTheScreen();
    expect(screen.getByLabelText('Modified gravity, 2 votes')).toBeOnTheScreen();
    expect(screen.getByText('Your vote is yours to change until it closes.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('debate-side-b'));
    expect(onVote).toHaveBeenCalledWith('b');
  });

  it('closes: names the winner, or says it closed level, and takes no more votes', async () => {
    const onVote = jest.fn();
    const closed = debate({
      state: 'closed',
      winner: 'a',
      sides: [
        { text: 'Dark matter', votes: 5 },
        { text: 'Modified gravity', votes: 2 },
      ],
    });
    const view = await wrap(<DebateCard debate={closed} canVote onVote={onVote} />);
    expect(screen.getByText('Dark matter won the vote.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('debate-side-b'));
    expect(onVote).not.toHaveBeenCalled();
    await view.unmount();
    const { winner: _none, ...level } = closed;
    await wrap(<DebateCard debate={level} canVote onVote={onVote} />);
    expect(screen.getByText('It closed level: no side won.')).toBeOnTheScreen();
  });

  it('says so, beside the result, when the last vote was not kept', async () => {
    const view = await wrap(<DebateCard debate={debate()} canVote refused onVote={jest.fn()} />);
    expect(screen.getByTestId('debate-refused')).toHaveTextContent(/Your vote wasn’t kept./);
    await view.unmount();
    await wrap(<DebateCard debate={debate()} canVote onVote={jest.fn()} />);
    expect(screen.queryByTestId('debate-refused')).not.toBeOnTheScreen();
  });

  it('cannot be voted on in a room that is paused', async () => {
    await wrap(<DebateCard debate={debate()} canVote={false} onVote={jest.fn()} />);
    expect(screen.getByTestId('debate-side-a')).toBeDisabled();
  });
});

describe('starting a debate', () => {
  const sheet = (patch: Partial<React.ComponentProps<typeof StartTopicSheet>> = {}) => {
    const onStart = jest.fn();
    return {
      onStart,
      shown: wrap(
        <StartTopicSheet
          visible
          suggestedTitle="Dark matter or modified gravity?"
          working={false}
          onClose={jest.fn()}
          onStart={onStart}
          {...patch}
        />,
      ),
    };
  };

  it('asks for two different sides and a time to close once the Debate tag is chosen, and sends them as one debate', async () => {
    const { onStart, shown } = sheet();
    await shown;
    expect(screen.queryByTestId('start-debate')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('start-topic-tag-debate'));
    expect(screen.getByTestId('start-debate')).toBeOnTheScreen();
    expect(screen.getByTestId('start-topic-submit')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('start-debate-a'), 'Dark matter');
    await fireEvent.changeText(screen.getByTestId('start-debate-b'), 'dark matter');
    // The same side twice, whatever its case, is not a debate.
    expect(screen.getByTestId('start-topic-submit')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('start-debate-b'), 'Modified gravity');
    await fireEvent.press(screen.getByTestId('start-debate-hours-72'));
    await fireEvent.press(screen.getByTestId('start-topic-submit'));
    expect(onStart).toHaveBeenCalledWith('Dark matter or modified gravity?', 'debate', {
      sides: ['Dark matter', 'Modified gravity'],
      closesInHours: 72,
    });
  });

  it('does not offer the Debate tag for a topic that begins with a message, which has no sides to give', async () => {
    const { shown } = sheet({ from: 'So dark matter exists' });
    await shown;
    expect(screen.queryByTestId('start-topic-tag-debate')).not.toBeOnTheScreen();
    expect(screen.getByTestId('start-topic-tag-question')).toBeOnTheScreen();
  });
});
