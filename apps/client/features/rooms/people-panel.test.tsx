import type * as React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { AI_INHABITANT_BLURBS, ROOM_SWATCHES } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { PeoplePanel } from './people-panel';
import { face, id, inhabitants, membersReady, membersState, person } from './room-fixtures';

jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const RESIDENT_FOOTER =
  'The ring by a name means a resident, an AI that KnowScroll wrote for this room. Residents speak only while someone is here, and never message you privately.';
const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('the people panel (V5_P03, V6_D01)', () => {
  it('lists you first under "Here now", then who is not here with how long ago, then who lives here', async () => {
    await wrap(<PeoplePanel members={membersState()} identity={undefined} />);
    expect(screen.getByRole('header', { name: 'Here now · 2' })).toBeOnTheScreen();
    const here = screen.getByLabelText('Here now');
    expect(
      within(here)
        .getAllByTestId(/^people-here-/)
        .map((entry) => String(entry.props.testID)),
    ).toEqual([`people-here-${id(10)}`, `people-here-${id(11)}`]);
    expect(within(here).getByText('Ravi (you)')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Not here now · 2' })).toBeOnTheScreen();
    expect(screen.getByText('here last night')).toBeOnTheScreen();
    expect(screen.getByText('here 2 days ago')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Living here · written for this room' })).toBeOnTheScreen();
    expect(screen.getByText('Explains, with finds from the library')).toBeOnTheScreen();
  });

  it('says what each of the four roles is for, in the words the contract gives the role', async () => {
    const view = membersReady({
      residents: [
        {
          ...inhabitants[0]!,
          residentId: 'r1',
          role: 'explainer',
          name: 'Vega',
          blurb: AI_INHABITANT_BLURBS.explainer,
        },
        { ...inhabitants[1]!, residentId: 'r2', role: 'skeptic', name: 'Rook', blurb: AI_INHABITANT_BLURBS.skeptic },
        {
          residentId: 'r3',
          role: 'storyteller',
          name: 'Ines',
          colour: 'mint',
          label: 'AI · Storyteller',
          blurb: AI_INHABITANT_BLURBS.storyteller,
        },
        {
          residentId: 'r4',
          role: 'connector',
          name: 'Cass',
          colour: 'coral',
          label: 'AI · Connector',
          blurb: AI_INHABITANT_BLURBS.connector,
        },
      ],
    });
    await wrap(<PeoplePanel members={membersState({ view })} identity={undefined} />);
    expect(screen.getByText('Explains, with finds from the library')).toBeOnTheScreen();
    expect(screen.getByText('Pushes back when a claim goes too far')).toBeOnTheScreen();
    expect(screen.getByText('Tells the story behind it')).toBeOnTheScreen();
    expect(screen.getByText('Connects it to other things')).toBeOnTheScreen();
    expect(screen.getAllByRole('img', { name: 'resident, AI' })).toHaveLength(4);
  });

  it('draws a resident’s mark in the colour of its cast row, with or without the room’s kit', async () => {
    await wrap(<PeoplePanel members={membersState()} identity={undefined} />);
    const mark = within(screen.getByTestId('people-resident-r2')).getByTestId('resident-fallback-mark', {
      includeHiddenElements: true,
    });
    expect((StyleSheet.flatten(mark.props.style as object) as { backgroundColor?: string }).backgroundColor).toBe(
      ROOM_SWATCHES.lilac,
    );
  });

  it('marks each resident with the ring and the words "resident, AI", and no person with either', async () => {
    await wrap(<PeoplePanel members={membersState()} identity={undefined} />);
    expect(screen.getAllByRole('img', { name: 'resident, AI' })).toHaveLength(2);
    const nova = screen.getByTestId('people-resident-r1');
    expect(within(nova).getByText('Nova')).toBeOnTheScreen();
    expect(within(screen.getByTestId(`people-here-${id(11)}`)).queryByRole('img', { name: 'resident, AI' })).toBeNull();
  });

  it('says the member count in the footer only when the room lists its members', async () => {
    await wrap(<PeoplePanel members={membersState()} identity={undefined} />);
    expect(screen.getByTestId('people-footer')).toHaveTextContent(`5 members. ${RESIDENT_FOOTER}`);
  });

  it('lists nobody else, and says no count, in a room too big to list its members', async () => {
    const { notHere: _unlisted, ...big } = membersReady({ memberCount: 400 });
    await wrap(<PeoplePanel members={membersState({ view: big })} identity={undefined} />);
    expect(screen.queryByRole('header', { name: /Not here now/ })).toBeNull();
    expect(screen.getByTestId('people-footer')).toHaveTextContent(RESIDENT_FOOTER);
    expect(screen.queryByText(/400/)).toBeNull();
  });

  it('gives a member who never opened the room no line, and a room with no residents no "Living here"', async () => {
    const view = membersReady({
      notHere: [{ person: { kind: 'person', personId: id(14), handle: 'ci.sana', displayName: 'Sana' } }],
      residents: [],
    });
    await wrap(<PeoplePanel members={membersState({ view })} identity={undefined} />);
    expect(screen.getByText('Sana')).toBeOnTheScreen();
    expect(screen.queryByText(/^here /)).toBeNull();
    expect(screen.queryByRole('header', { name: /Living here/ })).toBeNull();
    expect(inhabitants).toHaveLength(2);
  });

  it('has no word of residents in a room that has none, not even in the footer', async () => {
    const view = membersReady({ residents: [], memberCount: 3 });
    await wrap(<PeoplePanel members={membersState({ view })} identity={undefined} />);
    expect(screen.queryByRole('header', { name: /Living here/ })).toBeNull();
    expect(screen.getByTestId('people-footer')).toHaveTextContent(/^3 members\.$/);
  });

  it('waits and fails plainly', async () => {
    await wrap(<PeoplePanel members={{ phase: 'loading', view: undefined, offline: false }} identity={undefined} />);
    expect(screen.getByLabelText('Loading the people in this room')).toBeOnTheScreen();
    await wrap(<PeoplePanel members={{ phase: 'failed', view: undefined, offline: true }} identity={undefined} />);
    expect(screen.getByText('The people in this room aren’t available right now.')).toBeOnTheScreen();
  });
});

describe('the people of an engine room (V6_P07)', () => {
  // Saturday 12 December 2026, ten in the morning: Tuesday is the 8th.
  const tuesday = new Date(2026, 11, 8, 21, 2).toISOString();
  const lastYear = new Date(2025, 10, 3, 9, 0).toISOString();
  const strangers = (patch: Partial<ReturnType<typeof membersReady>> = {}) =>
    membersState({
      view: membersReady({
        here: [
          { ...face(10, 'Mira', true), joinedAt: tuesday },
          { ...face(11, 'Lena'), joinedAt: tuesday },
          { ...face(12, 'Omar'), joinedAt: tuesday },
        ],
        notHere: [
          { person: person(13, 'Kenji'), lastHere: { kind: 'today_hours', hours: 2 }, joinedAt: tuesday },
          { person: person(14, 'Sana'), joinedAt: lastYear },
        ],
        ...patch,
      }),
    });

  /** The pair of each person with the reader: Omar is a friend already, the rest are strangers. */
  function scopeOf(pairs: Record<string, Record<string, unknown>> = {}) {
    const sent: Record<string, unknown>[] = [];
    const scope = {
      active: true,
      api: {
        sharing: {
          pair: (input: { peerPersonId: string }) => {
            const pair = pairs[input.peerPersonId] ?? { state: 'none', pairRevision: 3 };
            return Promise.resolve({
              status: 'available',
              pair: { peer: { kind: 'person', personId: input.peerPersonId, handle: 'x', displayName: 'X' }, ...pair },
            });
          },
          request: (input: Record<string, unknown>) => {
            sent.push(input);
            return Promise.resolve({ outcome: 'accepted' });
          },
        },
      },
    } as unknown as AccountScope;
    return { scope, sent };
  }
  const friendsWithOmar = { [id(12)]: { state: 'friends', pairRevision: 2, availability: { state: 'unknown' } } };

  it('says when each person who is here joined, in a weekday, and when someone who is not here joined if they never opened it', async () => {
    jest.useFakeTimers({
      now: new Date(2026, 11, 12, 10, 0),
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    });
    await wrap(<PeoplePanel members={strangers()} identity={undefined} />);
    const here = screen.getByLabelText('Here now');
    expect(within(here).getAllByText('joined Tuesday')).toHaveLength(2);
    // Mira is the reader: nothing says when they themselves joined.
    expect(within(screen.getByTestId(`people-here-${id(10)}`)).queryByText(/joined/)).toBeNull();
    // Someone who is not here says when they were last here; someone who never opened the room says when they joined.
    expect(screen.getByText('here 2 h ago')).toBeOnTheScreen();
    expect(screen.getByText('joined 3 Nov 2025')).toBeOnTheScreen();
    jest.useRealTimers();
  });

  it('offers Add friend to a person who is neither a friend nor blocked, and to nobody else', async () => {
    const { scope } = scopeOf(friendsWithOmar);
    await wrap(<PeoplePanel members={strangers()} identity={undefined} addFriendScope={scope} />);
    expect(await screen.findByRole('button', { name: 'Add friend, Lena' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add friend, Kenji' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add friend, Sana' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add friend, Omar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add friend, Mira' })).toBeNull();
  });

  it('sends the friend request that Social has, bound to the person and the revision read, and then says it is sent', async () => {
    const { scope, sent } = scopeOf();
    await wrap(<PeoplePanel members={strangers()} identity={undefined} addFriendScope={scope} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Add friend, Lena' }));
    await waitFor(() => expect(screen.getByTestId(`people-requested-${id(11)}`)).toHaveTextContent('Request sent'));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      expectedPeerPersonId: id(11),
      expectedPairRevision: 3,
      target: { kind: 'handle', handle: 'ci.lena' },
    });
    expect(screen.queryByRole('button', { name: 'Add friend, Lena' })).toBeNull();
    // The others still can be asked.
    expect(screen.getByRole('button', { name: 'Add friend, Omar' })).toBeOnTheScreen();
  });

  it('shows a request already on its way as sent, and draws no button without the scope (any other kind of room)', async () => {
    const { scope } = scopeOf({ [id(11)]: { state: 'outgoing', pairRevision: 4, requestId: id(90) } });
    await wrap(<PeoplePanel members={strangers()} identity={undefined} addFriendScope={scope} />);
    expect(await screen.findByTestId(`people-requested-${id(11)}`)).toHaveTextContent('Request sent');
    await screen.unmount();
    await wrap(<PeoplePanel members={strangers()} identity={undefined} />);
    expect(screen.queryByRole('button', { name: /Add friend/ })).toBeNull();
  });

  it('puts Add friend back with a line when the request did not go, and sends nothing twice', async () => {
    const sent: unknown[] = [];
    const scope = {
      active: true,
      api: {
        sharing: {
          pair: () =>
            Promise.resolve({
              status: 'available',
              pair: { state: 'none', pairRevision: 3, peer: person(11, 'Lena') },
            }),
          request: (input: unknown) => {
            sent.push(input);
            return Promise.reject(new TypeError('fetch failed'));
          },
        },
      },
    } as unknown as AccountScope;
    await wrap(
      <PeoplePanel
        members={strangers({ here: [{ ...face(11, 'Lena'), joinedAt: tuesday }] })}
        identity={undefined}
        addFriendScope={scope}
      />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Add friend, Lena' }));
    expect(await screen.findByText('Couldn’t send the request. Try again.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add friend, Lena' })).toBeOnTheScreen();
    expect(sent).toHaveLength(1);
  });
});
