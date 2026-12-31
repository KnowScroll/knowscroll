import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { createAccountScope, memoryStore } from '@knowscroll/client-core';
import {
  AccessHistorySchema,
  AccessPreviewSchema,
  AccessSaveResultSchema,
  FoundAccessPersonSchema,
  GroupPeopleSchema,
  type AccessOverview,
  type AccessPreview,
  type AccessSaveResult,
  type GroupPeople,
  type ReadGroupPeople,
  type SaveAccess,
} from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import AccessPanel from './access-panel';
import { FRIENDS, ME, TESTERS, asha, entryOf, me, overviewOf, ravi, withFeature } from './access-fixtures';

/** The panel over a labelled fixture `fetch`: no network and no API. What the server decides is tested where it is decided. */

const problem = (code: string, status: number) => ({
  type: `tag:knowscroll,2026:problem:${code}`,
  title: code,
  status,
  code,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': status === 200 ? 'application/json' : 'application/problem+json' },
  });

const pageOf = (people: readonly (typeof asha)[]): GroupPeople => ({
  revision: 7,
  total: people.length,
  people: people.map((person) => ({ person, addedAt: '2026-12-01T10:00:00.000Z', otherGroupIds: [] })),
  next: null,
});

/** What the fixture answers; a test replaces the parts it is about. */
class Answers {
  overview: AccessOverview | 'not_admin' = overviewOf();
  people: Readonly<Record<string, GroupPeople>> = { admin: pageOf([me]), [TESTERS]: pageOf([asha, ravi]) };
  peopleOf = ({ groupId }: Pick<ReadGroupPeople, 'groupId' | 'words' | 'after'>): GroupPeople =>
    this.people[groupId] ?? pageOf([]);
  history = [
    entryOf(7, [
      { thing: 'feature_group', feature: 'talk', groupId: TESTERS, groupName: 'Testers', before: false, after: true },
    ]),
  ];
  preview = (_: SaveAccess): AccessPreview | 'fails' => ({
    status: 'ready',
    impact: [{ feature: 'rooms', gain: 2, lose: 0 }],
    laterChanges: [],
  });
  save = (_: SaveAccess): AccessSaveResult | 'fails' => ({
    status: 'saved',
    revision: 8,
    impact: [],
    laterChanges: [],
  });
  /** Until this is done, no preview is answered. */
  counted: Promise<void> = Promise.resolve();
  readonly saves: SaveAccess[] = [];

  async to(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname.replace('/v1/operator/access', '');
    if (this.overview === 'not_admin') return json(404, problem('NOT_FOUND', 404));
    if (path === '') return json(200, this.overview);
    const body: unknown = await request.clone().json();
    switch (path) {
      case '/people':
        return json(200, GroupPeopleSchema.parse(this.peopleOf(body as ReadGroupPeople)));
      case '/people/find':
        return json(
          200,
          FoundAccessPersonSchema.parse(
            (body as { who: string }).who === '@asha'
              ? { status: 'found', person: asha, groupIds: [TESTERS] }
              : { status: 'nobody' },
          ),
        );
      case '/history':
        return json(200, AccessHistorySchema.parse({ entries: this.history, next: null }));
      case '/preview': {
        await this.counted;
        const answer = this.preview(body as SaveAccess);
        return answer === 'fails'
          ? json(503, problem('UNAVAILABLE', 503))
          : json(200, AccessPreviewSchema.parse(answer));
      }
      case '/save': {
        this.saves.push(body as SaveAccess);
        const answer = this.save(body as SaveAccess);
        return answer === 'fails'
          ? json(503, problem('UNAVAILABLE', 503))
          : json(200, AccessSaveResultSchema.parse(answer));
      }
      default:
        throw new Error(`the panel asked for ${path}`);
    }
  }
}

let ended: (() => void) | undefined;
afterEach(() => ended?.());

async function open(answers: Answers, page?: 'People' | 'History') {
  const scope = createAccountScope({
    account: { accountId: ME, universeId: ME, privacyEpoch: 1, email: 'm@fixture.test' },
    baseUrl: 'https://app.fixture.test',
    fetch: (request: Request) => answers.to(request),
    authorization: () => undefined,
    store: memoryStore(),
  });
  // Its timers would keep the test process alive.
  ended = () => scope.queryClient.clear();
  await render(
    <DisplayProvider value={{ width: 1280, textScale: 1, reducedMotion: true }}>
      <QueryClientProvider client={scope.queryClient}>
        <AccessPanel scope={scope} />
      </QueryClientProvider>
    </DisplayProvider>,
  );
  if (page !== undefined) await press(await screen.findByRole('button', { name: page }));
  return scope;
}

const press = (element: Parameters<typeof fireEvent.press>[0]) => fireEvent.press(element);
const button = (name: string) => screen.getByRole('button', { name });
const bar = () => within(screen.getByTestId('access-bar'));
const roomsForTesters = () => screen.getByRole('switch', { name: 'Rooms for Testers' });
const saveIsReady = () => waitFor(() => expect(bar().getByRole('button', { name: 'Save' })).toBeEnabled());

describe('switches', () => {
  it('saves what was pressed at the revision that was seen, with the numbers of the server', async () => {
    const answers = new Answers();
    await open(answers);
    expect(await screen.findByRole('switch', { name: 'Reels for Admin' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Universe for Testers' })).toBeDisabled();
    expect(screen.queryByTestId('access-bar')).toBeNull();
    await press(roomsForTesters());
    expect(roomsForTesters()).toBeChecked();
    expect(await bar().findByText('2 people will see Rooms.')).toBeOnTheScreen();
    expect(screen.getByText('3 people. Needs Talk')).toBeOnTheScreen();
    await saveIsReady();

    answers.overview = withFeature({ ...overviewOf(), revision: 8 }, 'rooms', { groupIds: [TESTERS], people: 3 });
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByTestId('access-bar')).toBeNull());
    expect(answers.saves).toEqual([
      {
        seenRevision: 7,
        edit: {
          kind: 'changes',
          changes: [{ thing: 'feature_group', feature: 'rooms', groupId: TESTERS, to: true }],
        },
      },
    ]);
    expect(roomsForTesters()).toBeChecked();
    expect(screen.getByText('Saved.')).toBeOnTheScreen();
  });

  it('chooses what the others see from a sheet in the phone app', async () => {
    const answers = new Answers();
    await open(answers);
    await press(await screen.findByRole('button', { name: 'What others see instead of Rooms: Nothing' }));
    await press(await screen.findByRole('radio', { name: 'Coming' }));
    expect(button('What others see instead of Rooms: Coming')).toBeOnTheScreen();
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(answers.saves[0]?.edit).toEqual({
        kind: 'changes',
        changes: [{ thing: 'feature_others', feature: 'rooms', to: 'coming' }],
      }),
    );
  });

  it('cannot be saved before the server has counted, and Cancel leaves nothing', async () => {
    const answers = new Answers();
    answers.preview = () => 'fails';
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    expect(bar().getByRole('button', { name: 'Save' })).toBeDisabled();
    // The client asks three times before it gives up.
    expect(await bar().findByRole('button', { name: 'Try again' }, { timeout: 15_000 })).toBeOnTheScreen();
    expect(bar().queryByRole('button', { name: 'Save' })).toBeNull();
    await press(bar().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('access-bar')).toBeNull();
    expect(roomsForTesters()).not.toBeChecked();
  }, 20_000);

  it('cannot be saved on the numbers of the change before', async () => {
    const answers = new Answers();
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    let count = () => undefined as void;
    answers.counted = new Promise((resolve) => (count = resolve));
    await press(screen.getByRole('switch', { name: 'Reels for everybody' }));
    // The sentence stays where it is until the new one is there, and Save waits for it.
    expect(bar().getByText('2 people will see Rooms.')).toBeOnTheScreen();
    expect(bar().getByRole('button', { name: 'Save' })).toBeDisabled();
    count();
    await saveIsReady();
  });

  it('says what the server refuses and does not offer to save it', async () => {
    const answers = new Answers();
    answers.preview = () => ({
      status: 'refused',
      refusal: { reason: 'needs_missing', feature: 'rooms', needs: 'talk', groupId: TESTERS },
    });
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    expect(await bar().findByText('Rooms needs Talk. Switch it on for Testers too.')).toBeOnTheScreen();
    expect(bar().getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});

describe('when somebody else saved first', () => {
  const theirs = entryOf(8, [
    { thing: 'feature_group', feature: 'reels', groupId: FRIENDS, groupName: 'Friends', before: false, after: true },
  ]);

  it('says what they saved, keeps the wish over it, and saves only after another press', async () => {
    const answers = new Answers();
    answers.save = ({ seenRevision }) =>
      seenRevision === 8
        ? { status: 'saved', revision: 9, impact: [], laterChanges: [] }
        : { status: 'stale', revision: 8, changes: [theirs] };
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    answers.overview = withFeature({ ...overviewOf(), revision: 8 }, 'reels', { groupIds: [FRIENDS] });
    await press(bar().getByRole('button', { name: 'Save' }));
    expect(
      await bar().findByText('Saved in between. Ravi: Reels for Friends. 2 people will see Rooms.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Reels for Friends' })).toBeChecked();
    expect(roomsForTesters()).toBeChecked();
    expect(answers.saves).toHaveLength(1);
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(answers.saves).toHaveLength(2));
    expect(answers.saves[1]?.seenRevision).toBe(8);
  });

  it('finds out after a lost answer that the save went through, and has nothing left to save', async () => {
    const answers = new Answers();
    const own = entryOf(
      8,
      [
        {
          thing: 'feature_group',
          feature: 'rooms',
          groupId: TESTERS,
          groupName: 'Testers',
          before: false,
          after: true,
        },
      ],
      { by: { kind: 'admin', person: me } },
    );
    answers.save = () => {
      // It was saved; only the answer is lost.
      answers.overview = withFeature({ ...overviewOf(), revision: 8 }, 'rooms', { groupIds: [TESTERS] });
      answers.preview = () => ({ status: 'stale', revision: 8, changes: [own] });
      return 'fails';
    };
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    expect(
      await bar().findByText('Saved in between. You: Rooms for Testers. Nothing of yours is left to save.'),
    ).toBeOnTheScreen();
    expect(roomsForTesters()).toBeChecked();
    await press(bar().getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('access-bar')).toBeNull();
    expect(answers.saves).toHaveLength(1);
  });

  it('keeps the edit when what the page read changes under it', async () => {
    const answers = new Answers();
    const scope = await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    answers.overview = withFeature({ ...overviewOf(), revision: 8 }, 'reels', { groupIds: [FRIENDS] });
    await act(async () => {
      await scope.queryClient.refetchQueries({ queryKey: scope.queryKey('operator', 'access', 'saved') });
      // The queries tell the screen in the next turn.
      await new Promise((resolve) => setTimeout(resolve));
    });
    // The edit still names the revision it was made on, so the server can say what happened in between.
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(answers.saves).toHaveLength(1));
    expect(answers.saves[0]?.seenRevision).toBe(7);
  });
});

describe('people', () => {
  it('adds an account by its handle to a group and takes one out, and asks the server only on Save', async () => {
    const answers = new Answers();
    await open(answers, 'People');
    await press(await screen.findByRole('button', { name: /^Friends/u }));
    expect(await screen.findByText('Nobody yet. Add the first person above.')).toBeOnTheScreen();
    const who = screen.getByLabelText('Add somebody by name or e-mail');
    await fireEvent.changeText(who, 'nobody@fixture.test');
    await press(button('Add to Friends'));
    expect(await screen.findByText(/^Nobody with this name has an account yet/u)).toBeOnTheScreen();
    await fireEvent.changeText(who, '@asha');
    await press(button('Add to Friends'));
    expect(await screen.findByText('Asha is added. Save to make it real.')).toBeOnTheScreen();
    expect(screen.getByText('@asha, also in Testers')).toBeOnTheScreen();
    await press(button('Remove Asha'));
    expect(screen.queryByText('@asha, also in Testers')).toBeNull();
    expect(screen.queryByTestId('access-bar')).toBeNull();
    expect(answers.saves).toEqual([]);
  });

  it('reads a long group page by page, and searches in all of it', async () => {
    const answers = new Answers();
    const next = { addedAt: '2026-12-01T10:00:00.000Z', accountId: asha.accountId };
    answers.people = { admin: { ...pageOf([me]), next } };
    const asked: unknown[] = [];
    const peopleOf = answers.peopleOf;
    answers.peopleOf = (body) => {
      asked.push(body);
      if (body.words !== '') return pageOf([ravi]);
      return body.after === null ? peopleOf(body) : pageOf([asha]);
    };
    await open(answers, 'People');
    await press(await screen.findByRole('button', { name: 'Show more people' }));
    expect(await screen.findByText('@asha')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Show more people' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Search in Admin'), 'rav');
    expect(await screen.findByText('@ravi')).toBeOnTheScreen();
    expect(screen.queryByText('@mina')).toBeNull();
    expect(asked).toMatchObject([
      { groupId: 'admin', words: '', after: null },
      { groupId: 'admin', words: '', after: next },
      { groupId: 'admin', words: 'rav', after: null },
    ]);
  });

  it('does not let the last admin go, nor Admin be renamed or deleted', async () => {
    await open(new Answers(), 'People');
    expect(await screen.findByText('Last admin')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Remove Mina' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rename Admin' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Admin' })).toBeNull();
  });

  it('asks before a group with people is deleted, and renames only to a free name', async () => {
    await open(new Answers(), 'People');
    await press(await screen.findByRole('button', { name: /^Testers/u }));
    await press(button('Rename Testers'));
    const name = screen.getByLabelText('New name of Testers');
    await fireEvent.changeText(name, 'friends');
    await press(button('Rename'));
    expect(screen.getByText('There is already a group called friends.')).toBeOnTheScreen();
    await fireEvent.changeText(name, 'First testers');
    await press(button('Rename'));
    expect(screen.getByRole('header', { name: 'First testers' })).toBeOnTheScreen();
    await press(button('Delete First testers'));
    expect(screen.getByText(/^2 people are in First testers/u)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'First testers' })).toBeOnTheScreen();
    await press(button('Delete the group'));
    expect(screen.queryByRole('header', { name: 'First testers' })).toBeNull();
  });
});

describe('history', () => {
  it('puts one change back through the same bar, and names the later change that goes with it', async () => {
    const answers = new Answers();
    const later = entryOf(8, [
      { thing: 'feature_group', feature: 'talk', groupId: TESTERS, groupName: 'Testers', before: true, after: false },
    ]);
    answers.history = [later, ...answers.history];
    answers.preview = () => ({ status: 'ready', impact: [{ feature: 'talk', gain: 0, lose: 2 }], laterChanges: [8] });
    await open(answers, 'History');
    await press(await screen.findByRole('button', { name: 'Put back: Talk for Testers' }));
    expect(
      await bar().findByText(
        'Put back: Talk for Testers. 2 people will lose Talk. This also replaces what was changed later: Talk no longer for Testers.',
      ),
    ).toBeOnTheScreen();
    expect(answers.saves).toEqual([]);
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(answers.saves).toEqual([{ seenRevision: 7, edit: { kind: 'put_back', revision: 7 } }]));
  });

  it('does not throw away an unsaved change for a put back', async () => {
    await open(new Answers());
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await press(button('History'));
    expect(await screen.findByRole('button', { name: 'Put back: Talk for Testers' })).toBeDisabled();
  });
});

it('is a page that does not exist for somebody who stopped being an admin', async () => {
  const answers = new Answers();
  answers.overview = 'not_admin';
  await open(answers);
  expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
  expect(screen.queryByText('Who sees what')).toBeNull();
});
