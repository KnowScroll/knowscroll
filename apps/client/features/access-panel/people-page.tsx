import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import {
  ADMIN_GROUP_ID,
  FEATURE_NAMES,
  GroupNameSchema,
  MAX_GROUP_NAME_LETTERS,
  type FeatureSight,
} from '@knowscroll/contracts';
import { personColourOf, radius, spacing, universe } from '@knowscroll/design-tokens';
import { ScreenReaderOnly, Skeleton, Text, useDisplay, useFocusRing } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import {
  addedTo,
  deleteGroup,
  groupsOf,
  nameGroup,
  nameIsTaken,
  setMember,
  sightsOfGroup,
  viewOf,
  type AccessView,
  type GroupView,
  type KnownPerson,
} from './access-edit';
import { peopleQuery } from './access-queries';
import { featureName, many, personLine, personName } from './access-words';
import type { AccessEditing, LookedUp } from './use-access-edit';
import { FocusPlace } from './panel-focus';
import { usePanelLook } from './panel-look';
import { LineForm, NotRead, PanelButton, PanelInput, PanelNote } from './panel-parts';

const SIDE_BY_SIDE_FROM = 820;

interface GroupProps {
  readonly scope: AccountScope;
  readonly editing: AccessEditing;
  readonly view: AccessView;
  readonly group: GroupView;
}

/** What an admin wrote as a name, or why it cannot be one. */
function checkedName(view: AccessView, written: string, except?: string): { name: string } | { problem: string } {
  const name = written.trim();
  if (!GroupNameSchema.safeParse(name).success)
    return { problem: `A name has 1 to ${String(MAX_GROUP_NAME_LETTERS)} letters.` };
  return nameIsTaken(view, name, except) ? { problem: `There is already a group called ${name}.` } : { name };
}

function Problem({ words }: { readonly words: string }) {
  const look = usePanelLook();
  return (
    <View role="status">
      {words === '' ? null : (
        <Text variant="notice" color={look.danger}>
          {words}
        </Text>
      )}
    </View>
  );
}

function GroupButton({
  group,
  chosen,
  boxed,
  onPress,
}: {
  readonly group: GroupView;
  readonly chosen: boolean;
  readonly boxed: boolean;
  readonly onPress: () => void;
}) {
  const look = usePanelLook();
  const focus = useFocusRing('onLight');
  const ink = chosen ? look.onChosen : look.ink;
  return (
    <Pressable
      {...focus.props}
      role="button"
      aria-pressed={chosen}
      onPress={onPress}
      style={[
        styles.groupButton,
        boxed ? { borderWidth: 1, borderColor: look.edge, backgroundColor: look.card } : null,
        chosen ? { backgroundColor: look.chosen, borderColor: look.chosen } : null,
        focus.style,
      ]}
    >
      <Text variant="cardTitle" color={ink}>
        {group.name}
      </Text>
      <Text variant="rowLine" color={chosen ? look.onChosen : look.quiet}>
        {many(group.people)}
      </Text>
    </Pressable>
  );
}

function NewGroup({
  view,
  editing,
  onMade,
}: Pick<GroupProps, 'view' | 'editing'> & { readonly onMade: (groupId: string) => void }) {
  const [written, setWritten] = useState('');
  const [problem, setProblem] = useState('');
  const make = () => {
    const checked = checkedName(view, written);
    if ('problem' in checked) return setProblem(checked.problem);
    const groupId = newCommandId();
    editing.change((draft, saved) => nameGroup(saved, draft, groupId, checked.name));
    setWritten('');
    setProblem('');
    onMade(groupId);
  };
  return (
    <View style={styles.newGroup}>
      <LineForm
        name="Name of a new group"
        placeholder="New group"
        value={written}
        onChange={(next) => {
          setWritten(next);
          setProblem('');
        }}
        submit="Make"
        submitName="Make the group"
        maxLength={MAX_GROUP_NAME_LETTERS}
        onSubmit={make}
      />
      <Problem words={problem} />
    </View>
  );
}

const sightWords: Readonly<Record<FeatureSight, string>> = { on: '', coming: ', coming', hidden: '' };

/** What somebody in only this group sees, with the unsaved switches. */
function Sees({ view, group }: Pick<GroupProps, 'view' | 'group'>) {
  const look = usePanelLook();
  const sights = sightsOfGroup(view, group.groupId);
  const chip = (key: string, sight: FeatureSight, words: string) => {
    const paint = { on: look.on, coming: look.coming, hidden: { fill: look.sunken, ink: look.quiet } }[sight];
    return (
      <View key={key} role="listitem" style={[styles.chip, { backgroundColor: paint.fill }]}>
        <Text variant="uiS" color={paint.ink} style={sight === 'hidden' ? styles.hidden : null}>
          {words}
        </Text>
        {sight === 'hidden' ? (
          <ScreenReaderOnly>
            <Text variant="uiS">, not shown</Text>
          </ScreenReaderOnly>
        ) : null}
      </View>
    );
  };
  return (
    <View role="list" aria-label="What they see" style={styles.sees}>
      {chip('scrolls', 'on', 'Scrolls')}
      {FEATURE_NAMES.map((feature) =>
        chip(feature, sights[feature], `${featureName[feature]}${sightWords[sights[feature]]}`),
      )}
    </View>
  );
}

/** The group's name with Rename and Delete. A group with people in it asks before it goes. */
function GroupHead({ view, group, editing }: Omit<GroupProps, 'scope'>) {
  const look = usePanelLook();
  const [doing, setDoing] = useState<'nothing' | 'renaming' | 'deleting'>('nothing');
  const [written, setWritten] = useState(group.name);
  const [problem, setProblem] = useState('');
  /** How often a form or a question here was closed: the focus goes back to the button that opened it. */
  const [turns, setTurns] = useState({ rename: 0, delete: 0 });
  const close = (which: keyof typeof turns) => {
    setDoing('nothing');
    setTurns((now) => ({ ...now, [which]: now[which] + 1 }));
  };
  const rename = () => {
    const checked = checkedName(view, written, group.groupId);
    if ('problem' in checked) return setProblem(checked.problem);
    editing.change((draft, saved) => nameGroup(saved, draft, group.groupId, checked.name));
    close('rename');
  };
  const remove = () => editing.change((draft, saved) => deleteGroup(saved, draft, group.groupId));
  if (doing === 'renaming')
    return (
      <View style={styles.headForm}>
        <LineForm
          name={`New name of ${group.name}`}
          placeholder="Name"
          value={written}
          onChange={(next) => {
            setWritten(next);
            setProblem('');
          }}
          submit="Rename"
          maxLength={MAX_GROUP_NAME_LETTERS}
          focused
          onSubmit={rename}
        />
        <Problem words={problem} />
        <View style={styles.buttons}>
          <PanelButton label="Keep the name" onPress={() => close('rename')} />
        </View>
      </View>
    );
  return (
    <View>
      <View style={styles.head}>
        <Text variant="heading" color={look.ink} heading={2} style={styles.headName}>
          {group.name}
        </Text>
        {group.groupId === ADMIN_GROUP_ID ? null : (
          <View style={styles.buttons}>
            <PanelButton
              label="Rename"
              name={`Rename ${group.name}`}
              focusTurn={turns.rename}
              onPress={() => {
                setWritten(group.name);
                setProblem('');
                setDoing('renaming');
              }}
            />
            <PanelButton
              kind="danger"
              label="Delete"
              name={`Delete ${group.name}`}
              focusTurn={turns.delete}
              onPress={() => (group.people > 0 ? setDoing('deleting') : remove())}
            />
          </View>
        )}
      </View>
      <View role="status">
        {doing !== 'deleting' ? null : (
          <View style={[styles.ask, { borderColor: look.danger }]}>
            <Text variant="notice" color={look.ink}>
              {`${many(group.people)} ${group.people === 1 ? 'is' : 'are'} in ${group.name}. They leave it and lose what only this group gives them.`}
            </Text>
            <View style={styles.buttons}>
              <PanelButton kind="main" label="Delete the group" onPress={remove} />
              <PanelButton label="Keep it" onPress={() => close('delete')} />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

/** What came of a look-up. It is read from the edit, so it never says "added" of somebody who is not there any more. */
function foundWords(found: LookedUp, { group, view, editing }: Omit<GroupProps, 'scope'>) {
  switch (found.status) {
    case 'nobody':
      return {
        words: 'Nobody with this name has an account yet. They can be added after they sign up.',
        good: false,
      };
    case 'unanswered':
      return { words: 'KnowScroll could not look this up. Try again.', good: false };
    case 'found': {
      const isThis = ({ person }: KnownPerson) => person.accountId === found.person.accountId;
      if (addedTo(editing.draft, group.groupId).some(isThis))
        return { words: `${personName(found.person)} is added. Save to make it real.`, good: true };
      return groupsOf(view, editing.draft, found).some(({ groupId }) => groupId === group.groupId)
        ? { words: `${personName(found.person)} is already here.`, good: false }
        : { words: '', good: false };
    }
  }
}

/** Finds one account by its exact handle or e-mail. What was written goes to the server once and is not kept. */
function AddPerson({ group, view, editing }: Omit<GroupProps, 'scope'>) {
  const look = usePanelLook();
  const [written, setWritten] = useState('');
  const [found, setFound] = useState<LookedUp>();
  const message = found === undefined ? undefined : foundWords(found, { group, view, editing });
  const add = async () => {
    const who = written.trim();
    if (who === '' || editing.add === undefined) return;
    const answer = await editing.add(group.groupId, who);
    setFound(answer);
    if (answer.status === 'found') setWritten('');
  };
  return (
    <>
      <LineForm
        name="Add somebody by name or e-mail"
        placeholder="@name or e-mail"
        value={written}
        onChange={setWritten}
        submit="Add"
        submitName={`Add to ${group.name}`}
        busy={editing.add === undefined}
        onSubmit={() => void add()}
      />
      <View role="status" style={styles.message}>
        <Text variant="notice" color={message?.good === true ? look.good : look.danger}>
          {message?.words ?? ''}
        </Text>
      </View>
    </>
  );
}

function PersonRow({
  known,
  group,
  view,
  editing,
  focusTurn,
  onRemove,
}: Omit<GroupProps, 'scope'> & {
  readonly known: KnownPerson;
  readonly focusTurn: number;
  readonly onRemove: () => void;
}) {
  const look = usePanelLook();
  const { person } = known;
  const name = personName(person);
  const others = groupsOf(view, editing.draft, known).flatMap((one) =>
    one.groupId === group.groupId ? [] : [one.name],
  );
  const last = group.groupId === ADMIN_GROUP_ID && group.people === 1;
  return (
    <FocusPlace role="listitem" turn={focusTurn} style={[styles.person, { borderTopColor: look.line }]}>
      <View style={[styles.face, { backgroundColor: personColourOf(person.accountId).face }]} aria-hidden>
        <Text variant="rowTitle" color={universe.ink}>
          {name.charAt(0).toUpperCase()}
        </Text>
      </View>
      <View style={styles.personWords}>
        <Text variant="rowTitle" color={look.ink}>
          {name}
        </Text>
        <Text variant="rowLine" color={look.quiet}>
          {`${personLine(person)}${others.length === 0 ? '' : `, also in ${others.join(', ')}`}`}
        </Text>
      </View>
      {last ? (
        <Text variant="rowLine" color={look.quiet} style={styles.last}>
          Last admin
        </Text>
      ) : (
        <PanelButton kind="danger" label="Remove" name={`Remove ${name}`} onPress={onRemove} />
      )}
    </FocusPlace>
  );
}

const saysOneOf = (known: KnownPerson, words: string): boolean => {
  const { profile } = known.person;
  const looked = words.trim().replace(/^@/u, '').toLowerCase();
  return looked === '' || [profile?.name, profile?.handle].some((text) => text?.toLowerCase().includes(looked));
};

/** The people of one group: those the draft adds first, then the saved ones, page by page. */
function GroupPeople({ scope, group, view, editing }: GroupProps) {
  const [words, setWords] = useState('');
  const people = useInfiniteQuery({ ...peopleQuery(scope, group.groupId, words), enabled: !group.made });
  const added = addedTo(editing.draft, group.groupId).filter((known) => saysOneOf(known, words));
  const addedIds = new Set(added.map(({ person }) => person.accountId));
  const stored = (people.data?.pages ?? []).flatMap((page) =>
    page.people.flatMap(({ person, otherGroupIds }): KnownPerson[] => {
      const known = { person, savedGroupIds: [group.groupId, ...otherGroupIds] };
      const stays = groupsOf(view, editing.draft, known).some(({ groupId }) => groupId === group.groupId);
      return stays && !addedIds.has(person.accountId) ? [known] : [];
    }),
  );
  const shown = [...added, ...stored];
  const firstPage = people.data?.pages[0];
  /** Who has the focus after somebody was removed: the next in the list, or the one before; `undefined` when nobody is left. */
  const [next, setNext] = useState<{ readonly accountId: string | undefined; readonly turn: number }>();
  const remove = (known: KnownPerson, index: number) => {
    const neighbour = shown[index + 1] ?? shown[index - 1];
    editing.change((draft) => setMember(draft, known, group.groupId, false));
    setNext((now) => ({ accountId: neighbour?.person.accountId, turn: (now?.turn ?? 0) + 1 }));
  };
  const isLong = words !== '' || (firstPage !== undefined && firstPage.next !== null);
  return (
    <>
      {isLong ? (
        <View style={styles.search}>
          <PanelInput name={`Search in ${group.name}`} placeholder="Search" value={words} onChange={setWords} />
        </View>
      ) : null}
      {people.isError ? (
        <NotRead words="The people could not be read." onRetry={() => void people.refetch()} />
      ) : people.isLoading ? (
        <Skeleton label="Loading the people" rows={2} />
      ) : shown.length === 0 ? (
        <FocusPlace turn={next?.turn ?? 0}>
          <PanelNote>
            {words === '' ? 'Nobody yet. Add the first person above.' : 'Nobody here with this name.'}
          </PanelNote>
        </FocusPlace>
      ) : null}
      {shown.length === 0 ? null : (
        <View role="list" aria-label={`People in ${group.name}`}>
          {shown.map((known, index) => (
            <PersonRow
              key={known.person.accountId}
              known={known}
              group={group}
              view={view}
              editing={editing}
              focusTurn={next?.accountId === known.person.accountId ? next.turn : 0}
              onRemove={() => remove(known, index)}
            />
          ))}
        </View>
      )}
      {people.hasNextPage ? (
        <View style={styles.more}>
          <PanelButton
            label="Show more people"
            busy={people.isFetchingNextPage}
            onPress={() => void people.fetchNextPage()}
          />
        </View>
      ) : null}
    </>
  );
}

/** People: the groups on one side; on the other what one group sees and who is in it. */
export function PeoplePage({
  scope,
  editing,
  groupId,
  onGroup,
}: {
  readonly scope: AccountScope;
  readonly editing: AccessEditing;
  /** The group that is open. It can be gone: a new one that was cancelled, or one that was deleted here or by somebody else. */
  readonly groupId: string;
  readonly onGroup: (groupId: string) => void;
}) {
  const look = usePanelLook();
  const wide = useDisplay().width > SIDE_BY_SIDE_FROM;
  const view = viewOf(editing.saved, editing.draft);
  const group = view.groups.find((one) => one.groupId === groupId);
  // On a phone the groups are one row; the ones to choose from come into view when the open one is gone.
  const row = useRef<ScrollViewInstance>(null);
  const isGone = group === undefined;
  useEffect(() => {
    if (isGone) row.current?.scrollTo({ x: 0, animated: false });
  }, [isGone]);
  const groups: ReactNode = (
    <>
      {view.groups.map((one) => (
        <GroupButton
          key={one.groupId}
          group={one}
          chosen={one.groupId === groupId}
          boxed={!wide}
          onPress={() => onGroup(one.groupId)}
        />
      ))}
      <NewGroup view={view} editing={editing} onMade={onGroup} />
    </>
  );
  return (
    <View style={wide ? styles.sideBySide : styles.stacked}>
      {wide ? (
        <View style={styles.groups}>{groups}</View>
      ) : (
        <ScrollView ref={row} horizontal contentContainerStyle={styles.groupRow} keyboardShouldPersistTaps="handled">
          {groups}
        </ScrollView>
      )}
      <View
        key={groupId}
        style={[styles.panel, wide ? styles.panelWide : null, { backgroundColor: look.card, borderColor: look.edge }]}
      >
        {group === undefined ? (
          <View role="status">
            <FocusPlace turn={1}>
              <Text variant="bubble" color={look.ink}>
                This group is gone. Choose a group.
              </Text>
            </FocusPlace>
          </View>
        ) : (
          <>
            <GroupHead view={view} group={group} editing={editing} />
            <Sees view={view} group={group} />
            <AddPerson group={group} view={view} editing={editing} />
            <GroupPeople scope={scope} group={group} view={view} editing={editing} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sideBySide: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  stacked: { gap: spacing[5] },
  groups: { width: 300, gap: spacing['1.5'] },
  groupRow: { gap: spacing['1.5'], alignItems: 'flex-start' },
  groupButton: { paddingVertical: spacing['3.5'], paddingHorizontal: spacing[4], borderRadius: 18 },
  newGroup: { minWidth: 230, gap: spacing[1] },
  panelWide: { flex: 1, minWidth: 0 },
  panel: { borderWidth: 1, borderRadius: 24, paddingVertical: spacing[5], paddingHorizontal: 22 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  headName: { flexGrow: 1, flexShrink: 1 },
  headForm: { gap: spacing[2] },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  ask: { gap: spacing[3], marginTop: spacing[3], padding: spacing['3.5'], borderWidth: 1, borderRadius: radius.lg },
  sees: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['1.5'],
    marginTop: spacing['3.5'],
    marginBottom: spacing[5],
  },
  chip: { flexDirection: 'row', paddingVertical: spacing['1.5'], paddingHorizontal: spacing[3], borderRadius: 15 },
  hidden: { textDecorationLine: 'line-through' },
  message: { minHeight: 22, marginVertical: spacing[1] },
  search: { flexDirection: 'row', marginBottom: spacing[2] },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[2],
    borderTopWidth: 1,
  },
  face: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  last: { paddingHorizontal: spacing[3] },
  personWords: { flex: 1, minWidth: 0 },
  more: { alignItems: 'flex-start', marginTop: spacing[2] },
});
