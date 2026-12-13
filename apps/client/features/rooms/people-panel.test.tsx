import type * as React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen, within } from '@testing-library/react-native';
import { AI_INHABITANT_BLURBS, ROOM_SWATCHES } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { PeoplePanel } from './people-panel';
import { id, inhabitants, membersReady, membersState } from './room-fixtures';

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
