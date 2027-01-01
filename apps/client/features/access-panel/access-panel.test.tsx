import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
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

type Repeat = { readonly repeat: () => void };
const mockRouter = { canGoBack: jest.fn(() => true), back: jest.fn(), replace: jest.fn() };
const mockGuard = { on: false, leave: (_: Repeat) => {} };
// What the router does with the guard is in the browser test; here a way out is `mockGuard.leave`.
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePreventRemove: (on: boolean, leave: (_: Repeat) => void) => Object.assign(mockGuard, { on, leave }),
}));

jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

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
  /** Until these are done, no preview, no save and no look-up is answered. */
  counted: Promise<void> = Promise.resolve();
  stored: Promise<void> = Promise.resolve();
  found: Promise<void> = Promise.resolve();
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
        await Promise.race([
          this.found,
          new Promise((_, reject) => request.signal.addEventListener('abort', () => reject(new Error('ended')))),
        ]);
        return json(
          200,
          FoundAccessPersonSchema.parse(
            (body as { who: string }).who === '@asha'
              ? { status: 'found', person: asha, groupIds: [TESTERS] }
              : { status: 'nobody' },
          ),
        );
      case '/history': {
        const { before, limit } = body as { before: number | null; limit: number };
        const entries = this.history.filter(({ revision }) => before === null || revision < before).slice(0, limit);
        return json(200, AccessHistorySchema.parse({ entries, next: null }));
      }
      case '/preview': {
        await this.counted;
        const answer = this.preview(body as SaveAccess);
        return answer === 'fails'
          ? json(503, problem('UNAVAILABLE', 503))
          : json(200, AccessPreviewSchema.parse(answer));
      }
      case '/save': {
        this.saves.push(body as SaveAccess);
        await this.stored;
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

/** Something from outside the screen, and what the screen does with it. */
const happens = (what: () => void) => act(() => Promise.resolve(what()));

/** A promise and the way to end it. */
function held() {
  let end = () => {};
  const promise = new Promise<void>((resolve) => (end = resolve));
  return { promise, end: () => happens(() => end()) };
}

let ended: (() => void) | undefined;
afterEach(() => {
  ended?.();
  onlineManager.setOnline(true);
});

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
    const count = held();
    answers.counted = count.promise;
    await press(screen.getByRole('switch', { name: 'Reels for everybody' }));
    // The sentence stays where it is until the new one is there, and Save waits for it.
    expect(bar().getByText('2 people will see Rooms.')).toBeOnTheScreen();
    expect(bar().getByRole('button', { name: 'Save' })).toBeDisabled();
    await count.end();
    await saveIsReady();
  });

  it('changes nothing and saves nothing a second time while a save is on its way', async () => {
    const answers = new Answers();
    const saving = held();
    answers.stored = saving.promise;
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await press(screen.getByRole('switch', { name: 'Reels for Friends' }));
    expect(screen.getByRole('switch', { name: 'Reels for Friends' })).not.toBeChecked();
    await press(bar().getByRole('button', { name: 'Cancel' }));
    expect(roomsForTesters()).toBeChecked();
    await press(bar().getByRole('button', { name: 'Save' }));
    await press(button('People'));
    await press(await screen.findByRole('button', { name: 'Add to Admin' }));
    await press(button('History'));
    await press(await screen.findByRole('button', { name: 'Put back: Talk for Testers' }));
    expect(bar().queryByText(/^Will be undone/u)).toBeNull();
    answers.overview = withFeature({ ...overviewOf(), revision: 8 }, 'rooms', { groupIds: [TESTERS] });
    await saving.end();
    await waitFor(() => expect(screen.queryByTestId('access-bar')).toBeNull());
    expect(answers.saves).toHaveLength(1);
  });

  it('cannot put a change back while a save of another put back is on its way', async () => {
    const answers = new Answers();
    const saving = held();
    answers.stored = saving.promise;
    answers.history = [
      entryOf(8, [{ thing: 'feature_others', feature: 'rooms', before: 'coming', after: 'hidden' }]),
      ...answers.history,
    ];
    await open(answers, 'History');
    await press(await screen.findByRole('button', { name: 'Put back: Talk for Testers' }));
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await press(button('Put back: Without Rooms: nothing shown'));
    expect(bar().getByText(/^Will be undone: Talk for Testers/u)).toBeOnTheScreen();
    await saving.end();
  });

  it('keeps the edit when a save gets no answer, and says so', async () => {
    const answers = new Answers();
    answers.save = () => 'fails';
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    expect(await bar().findByText('KnowScroll did not answer. Your changes are still here.')).toBeOnTheScreen();
    expect(roomsForTesters()).toBeChecked();
    await waitFor(() => expect(bar().getByRole('button', { name: 'Save again' })).toBeEnabled());
  });

  it('does not say only "Saved." while the page still shows what was there before', async () => {
    const answers = new Answers();
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    // The save is revision 8; what is read is still 7.
    await press(bar().getByRole('button', { name: 'Save' }));
    expect(await bar().findByText(/^Saved\. But this page could not be read again/u)).toBeOnTheScreen();
    expect(screen.queryByText('Saved.')).toBeNull();
    // The switches stay as they were saved, and there is nothing left that leaving would lose.
    expect(roomsForTesters()).toBeChecked();
    expect(mockGuard.on).toBe(false);
    answers.overview = withFeature({ ...overviewOf(), revision: 8 }, 'rooms', { groupIds: [TESTERS] });
    await press(bar().getByRole('button', { name: 'Read again' }));
    expect(await screen.findByText('Saved.')).toBeOnTheScreen();
    expect(screen.queryByTestId('access-bar')).toBeNull();
    expect(roomsForTesters()).toBeChecked();
  });

  it('says that the device is offline instead of counting without end', async () => {
    const answers = new Answers();
    await open(answers);
    const rooms = await screen.findByRole('switch', { name: 'Rooms for Testers' });
    await happens(() => onlineManager.setOnline(false));
    await press(rooms);
    expect(await bar().findByText(/^You are offline\./u)).toBeOnTheScreen();
    expect(bar().getByRole('button', { name: 'Save' })).toBeDisabled();
    await happens(() => onlineManager.setOnline(true));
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

  it('names a second save too that lands before what is saved now is read', async () => {
    const answers = new Answers();
    const second = entryOf(9, [
      { thing: 'member', groupId: FRIENDS, groupName: 'Friends', person: asha, before: false, after: true },
    ]);
    answers.history = [second, theirs, ...answers.history];
    answers.save = ({ seenRevision }) =>
      seenRevision === 9
        ? { status: 'saved', revision: 10, impact: [], laterChanges: [] }
        : { status: 'stale', revision: 8, changes: [theirs] };
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    answers.overview = withFeature({ ...overviewOf(), revision: 9 }, 'reels', { groupIds: [FRIENDS] });
    await press(bar().getByRole('button', { name: 'Save' }));
    expect(
      await bar().findByText(
        'Saved in between. Ravi: Asha added to Friends. Ravi: Reels for Friends. 2 people will see Rooms.',
      ),
    ).toBeOnTheScreen();
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(answers.saves[1]?.seenRevision).toBe(9));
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

  it('does not list somebody who was taken out, and says what that does to an admin', async () => {
    const answers = new Answers();
    answers.overview = {
      ...overviewOf(),
      groups: overviewOf().groups.map((group) => (group.groupId === 'admin' ? { ...group, people: 2 } : group)),
    };
    answers.people = { admin: pageOf([me, asha]) };
    answers.preview = () => ({ status: 'ready', impact: [], laterChanges: [] });
    await open(answers, 'People');
    await press(await screen.findByRole('button', { name: 'Remove Mina' }));
    expect(screen.queryByText('@mina')).toBeNull();
    expect(screen.getByText('Last admin')).toBeOnTheScreen();
    expect(await bar().findByText('You stop being an admin: after Save you cannot come back in.')).toBeOnTheScreen();
  });

  it('saves only after a look-up has ended, so the person is in the save', async () => {
    const answers = new Answers();
    const looking = held();
    answers.found = looking.promise;
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    await press(button('People'));
    await press(await screen.findByRole('button', { name: /^Friends/u }));
    await fireEvent.changeText(screen.getByLabelText('Add somebody by name or e-mail'), '@asha');
    await press(button('Add to Friends'));
    await press(bar().getByRole('button', { name: 'Save' }));
    expect(answers.saves).toEqual([]);
    await looking.end();
    expect(await screen.findByText('Asha is added. Save to make it real.')).toBeOnTheScreen();
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(answers.saves[0]?.edit).toMatchObject({
        changes: [
          { thing: 'feature_group' },
          { thing: 'member', groupId: FRIENDS, accountId: asha.accountId, to: true },
        ],
      }),
    );
  });

  it('adds nobody after Cancel, and says nothing of it', async () => {
    const answers = new Answers();
    const looking = held();
    answers.found = looking.promise;
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await press(button('People'));
    await press(await screen.findByRole('button', { name: /^Friends/u }));
    await fireEvent.changeText(screen.getByLabelText('Add somebody by name or e-mail'), '@asha');
    await press(button('Add to Friends'));
    await press(bar().getByRole('button', { name: 'Cancel' }));
    await looking.end();
    expect(screen.queryByTestId('access-bar')).toBeNull();
    expect(screen.queryByText(/^Asha is/u)).toBeNull();
    expect(screen.queryByText('@asha, also in Testers')).toBeNull();
  });

  it('ends a look-up that gets no answer, so somebody can be added again', async () => {
    const answers = new Answers();
    answers.found = held().promise;
    await open(answers, 'People');
    await fireEvent.changeText(screen.getByLabelText('Add somebody by name or e-mail'), '@asha');
    jest.useFakeTimers();
    try {
      await press(button('Add to Admin'));
      await act(() => jest.advanceTimersByTimeAsync(9_000));
      expect(button('Add to Admin')).toBeDisabled();
      await act(() => jest.advanceTimersByTimeAsync(1_000));
    } finally {
      jest.useRealTimers();
    }
    expect(await screen.findByText('KnowScroll could not look this up. Try again.')).toBeOnTheScreen();
    answers.found = Promise.resolve();
    await press(button('Add to Admin'));
    expect(await screen.findByText('Asha is added. Save to make it real.')).toBeOnTheScreen();
  });

  it('chooses no other group when the open one is gone', async () => {
    await open(new Answers(), 'People');
    await fireEvent.changeText(await screen.findByLabelText('Name of a new group'), 'Press');
    await press(button('Make the group'));
    expect(screen.getByRole('header', { name: 'Press' })).toBeOnTheScreen();
    await press(bar().getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('This group is gone. Choose a group.')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Add somebody by name or e-mail')).toBeNull();
    expect(screen.getByRole('button', { name: /^Admin/u })).toHaveProp('aria-pressed', false);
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
    // Its own name in other letters is free.
    await fireEvent.changeText(name, 'testers');
    await press(button('Rename'));
    expect(screen.getByRole('header', { name: 'testers' })).toBeOnTheScreen();
    await press(button('Rename testers'));
    await fireEvent.changeText(screen.getByLabelText('New name of testers'), 'First testers');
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
        'Will be undone: Talk for Testers. 2 people will lose Talk. This also replaces what was changed later: Talk no longer for Testers.',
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

describe('the way out', () => {
  it('goes back, or to the account when there is nothing before it', async () => {
    await open(new Answers());
    // The page that is still reading has a Back of its own, which is gone when the answer comes.
    await screen.findByRole('switch', { name: 'Rooms for Testers' });
    await press(button('Back to account'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await press(button('Back to account'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/account');
  });

  it('asks before an edit is lost, and only then', async () => {
    await open(new Answers());
    await screen.findByRole('switch', { name: 'Rooms for Testers' });
    expect(mockGuard.on).toBe(false);
    await press(roomsForTesters());
    expect(mockGuard.on).toBe(true);
    const repeat = jest.fn();
    await happens(() => mockGuard.leave({ repeat }));
    expect(bar().getByText('You have changes that are not saved. If you leave now, they are lost.')).toBeOnTheScreen();
    await press(bar().getByRole('button', { name: 'Stay' }));
    expect(repeat).not.toHaveBeenCalled();
    expect(roomsForTesters()).toBeChecked();
    await saveIsReady();
    await happens(() => mockGuard.leave({ repeat }));
    await press(bar().getByRole('button', { name: 'Leave without saving' }));
    expect(repeat).toHaveBeenCalledTimes(1);
    expect(mockGuard.on).toBe(false);
    expect(roomsForTesters()).not.toBeChecked();
  });

  it('does not say that a save on its way is lost', async () => {
    const answers = new Answers();
    const storing = held();
    answers.stored = storing.promise;
    await open(answers);
    await press(await screen.findByRole('switch', { name: 'Rooms for Testers' }));
    await saveIsReady();
    await press(bar().getByRole('button', { name: 'Save' }));
    const repeat = jest.fn();
    await happens(() => mockGuard.leave({ repeat }));
    expect(
      bar().getByText('Your changes are being saved. If you leave now, you do not see whether it worked.'),
    ).toBeOnTheScreen();
    await press(bar().getByRole('button', { name: 'Leave' }));
    expect(repeat).toHaveBeenCalledTimes(1);
    await storing.end();
  });
});

it('says that it is reading, and that it cannot while the device is offline', async () => {
  const answers = new Answers();
  await happens(() => onlineManager.setOnline(false));
  await open(answers);
  expect(screen.getByText("Can't reach KnowScroll")).toBeOnTheScreen();
  await happens(() => onlineManager.setOnline(true));
  expect(await screen.findByRole('switch', { name: 'Rooms for Testers' })).toBeOnTheScreen();
});

it('shows the title and Back before the first answer', async () => {
  const answers = new Answers();
  const reading = held();
  const to = answers.to.bind(answers);
  answers.to = async (request) => {
    await reading.promise;
    return to(request);
  };
  await open(answers);
  expect(screen.getByLabelText('Loading who sees what')).toBeOnTheScreen();
  expect(button('Back to account')).toBeOnTheScreen();
  await reading.end();
  expect(await screen.findByRole('switch', { name: 'Rooms for Testers' })).toBeOnTheScreen();
});

it('is a page that does not exist for somebody who stopped being an admin', async () => {
  const answers = new Answers();
  answers.overview = 'not_admin';
  await open(answers);
  expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
  expect(screen.queryByText('Who sees what')).toBeNull();
});
