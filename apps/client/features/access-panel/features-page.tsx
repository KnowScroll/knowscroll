import { StyleSheet, View } from 'react-native';
import { FEATURE_NEEDS, ADMIN_GROUP_ID, type AccessImpact, type FeatureName } from '@knowscroll/contracts';
import { spacing } from '@knowscroll/design-tokens';
import { Text, useDisplay } from '@knowscroll/ui';
import {
  chooseMark,
  chooseOthers,
  flip,
  peopleWith,
  viewOf,
  type AccessDraft,
  type AccessView,
  type Audience,
  type FeatureView,
  type GroupView,
} from './access-edit';
import { featureName, many } from './access-words';
import { Chooser } from './chooser';
import type { AccessEditing } from './use-access-edit';
import { usePanelLook } from './panel-look';
import { PanelNote, PanelSwitch } from './panel-parts';

const ALWAYS_ON = ['Scrolls', 'Explore', 'Keep', 'Copy link', 'Account'] as const;
const MARKS = [
  { value: 'undecided', label: 'Decide later' },
  { value: 'remove', label: 'Remove switch' },
  { value: 'keep', label: 'Keep switch' },
] as const;
const OTHERS = [
  { value: 'coming', label: 'Coming' },
  { value: 'hidden', label: 'Nothing' },
] as const;

/** The least width of the grid's columns: the part's name, a group (or everybody), and what the others see. */
const COLUMN = { name: 150, group: 78, everybody: 90, others: 190 } as const;
const CARDS_UP_TO = 820;

/** The grid needs a wide window, and more of it for every group and for larger text. Without the room, each part is a card. */
export function gridFits(width: number, groups: number, textScale: number): boolean {
  const needed = COLUMN.name + COLUMN.group * groups + COLUMN.everybody + COLUMN.others;
  return width > CARDS_UP_TO && needed * textScale <= width;
}

interface RowProps {
  readonly one: FeatureView;
  readonly view: AccessView;
  readonly editing: AccessEditing;
}

const isChanged = (draft: AccessDraft, feature: FeatureName, to: Audience): boolean =>
  draft.changes.some((change) =>
    to === 'everybody'
      ? change.thing === 'feature_everybody' && change.feature === feature
      : change.thing === 'feature_group' && change.feature === feature && change.groupId === to.groupId,
  );

function GroupSwitch({ one, group, editing }: Omit<RowProps, 'view'> & { readonly group: GroupView }) {
  const { draft, change } = editing;
  const admin = group.groupId === ADMIN_GROUP_ID;
  const to = { groupId: group.groupId };
  return (
    <PanelSwitch
      name={`${featureName[one.feature]} for ${group.name}`}
      on={admin || one.everybody || one.groupIds.includes(group.groupId)}
      kind={admin ? 'always' : one.everybody ? 'through_everybody' : 'own'}
      changed={!one.everybody && isChanged(draft, one.feature, to)}
      onPress={() => change((draft, saved) => flip(saved, draft, one.feature, to))}
    />
  );
}

function EverybodySwitch({ one, editing: { draft, change } }: Omit<RowProps, 'view'>) {
  return (
    <PanelSwitch
      name={`${featureName[one.feature]} for everybody`}
      on={one.everybody}
      kind="own"
      changed={isChanged(draft, one.feature, 'everybody')}
      onPress={() => change((draft, saved) => flip(saved, draft, one.feature, 'everybody'))}
    />
  );
}

/** What the others see; once everybody has the part, what happens to its switch. */
function LastColumn({ one, editing: { change } }: Omit<RowProps, 'view'>) {
  const name = featureName[one.feature];
  return one.everybody ? (
    <Chooser
      name={`What happens to the switch of ${name}`}
      value={one.mark}
      options={MARKS}
      onChange={(mark) => change((draft, saved) => chooseMark(saved, draft, one.feature, mark))}
    />
  ) : (
    <Chooser
      name={`What others see instead of ${name}`}
      value={one.others}
      options={OTHERS}
      onChange={(others) => change((draft, saved) => chooseOthers(saved, draft, one.feature, others))}
    />
  );
}

function PartName({ one, people }: { readonly one: FeatureView; readonly people: number }) {
  const look = usePanelLook();
  const needs = FEATURE_NEEDS[one.feature].map((need) => featureName[need]).join(', ');
  return (
    <View>
      <Text variant="cardTitle" color={look.ink} heading={2}>
        {featureName[one.feature]}
      </Text>
      <Text variant="rowLine" color={look.quiet}>
        {`${one.everybody ? 'Everybody has it' : many(people)}${needs === '' ? '' : `. Needs ${needs}`}`}
      </Text>
    </View>
  );
}

function Head({ name, count }: { readonly name: string; readonly count?: number }) {
  const look = usePanelLook();
  return (
    <>
      <Text variant="metaS" color={look.ink} align="center">
        {name}
      </Text>
      {count === undefined ? null : (
        <Text variant="rowLine" color={look.quiet} align="center">
          {String(count)}
        </Text>
      )}
    </>
  );
}

function Grid({ view, editing, impact }: PageProps & { readonly view: AccessView }) {
  const look = usePanelLook();
  const line = { borderTopColor: look.line, borderTopWidth: 1 };
  return (
    <View style={[styles.grid, { backgroundColor: look.card, borderColor: look.edge }]}>
      <View style={[styles.row, styles.head, { backgroundColor: look.sunken }]}>
        <View style={[styles.cell, styles.name]}>
          <Text variant="metaS" color={look.ink}>
            Part of the app
          </Text>
        </View>
        {view.groups.map((group) => (
          <View key={group.groupId} style={[styles.cell, styles.group]}>
            <Head name={group.name} count={group.people} />
          </View>
        ))}
        <View style={[styles.cell, styles.everybody]}>
          <Head name="Everybody" count={editing.saved.people} />
        </View>
        <View style={[styles.cell, styles.others]}>
          <Head name="The others see" />
        </View>
      </View>
      {view.features.map((one) => (
        <View key={one.feature} style={[styles.row, line]}>
          <View style={[styles.cell, styles.name]}>
            <PartName one={one} people={peopleWith(editing.saved, impact, one.feature)} />
          </View>
          {view.groups.map((group) => (
            <View key={group.groupId} style={[styles.cell, styles.group, styles.middle]}>
              <GroupSwitch one={one} group={group} editing={editing} />
            </View>
          ))}
          <View style={[styles.cell, styles.everybody, styles.middle, { backgroundColor: look.everybody }]}>
            <EverybodySwitch one={one} editing={editing} />
          </View>
          <View style={[styles.cell, styles.others]}>
            <LastColumn one={one} editing={editing} />
          </View>
        </View>
      ))}
      <AlwaysOn style={[styles.always, line]} />
    </View>
  );
}

function Cards({ view, editing, impact }: PageProps & { readonly view: AccessView }) {
  const look = usePanelLook();
  const line = [styles.cardLine, { borderTopColor: look.line }];
  const label = (words: string) => (
    <Text variant="rowTitle" color={look.ink} style={styles.cardLabel}>
      {words}
    </Text>
  );
  return (
    <View style={styles.cards}>
      {view.features.map((one) => (
        <View key={one.feature} style={[styles.card, { backgroundColor: look.card, borderColor: look.edge }]}>
          <View style={styles.cardName}>
            <PartName one={one} people={peopleWith(editing.saved, impact, one.feature)} />
          </View>
          {view.groups.map((group) => (
            <View key={group.groupId} style={line}>
              {label(group.name)}
              <GroupSwitch one={one} group={group} editing={editing} />
            </View>
          ))}
          <View style={[line, styles.cardEverybody, { backgroundColor: look.everybody }]}>
            {label('Everybody')}
            <EverybodySwitch one={one} editing={editing} />
          </View>
          <View style={line}>
            {label(one.everybody ? 'Its switch' : 'The others see')}
            <LastColumn one={one} editing={editing} />
          </View>
        </View>
      ))}
      <AlwaysOn style={[styles.always, styles.alwaysCard, { backgroundColor: look.sunken }]} />
    </View>
  );
}

function AlwaysOn({ style }: { readonly style: React.ComponentProps<typeof View>['style'] }) {
  const look = usePanelLook();
  return (
    <View style={style}>
      <Text variant="rowTitle" color={look.ink}>
        Always on
      </Text>
      {ALWAYS_ON.map((part) => (
        <Text key={part} variant="notice" color={look.quiet}>
          {part}
        </Text>
      ))}
    </View>
  );
}

interface PageProps {
  readonly editing: AccessEditing;
  /** What the server counted for the unsaved switches. */
  readonly impact: AccessImpact;
}

/** Features: which part of the app goes to whom. A grid where there is room, a card for each part where there is not. */
export function FeaturesPage({ editing, impact }: PageProps) {
  const { width, textScale } = useDisplay();
  const view = viewOf(editing.saved, editing.draft);
  const Table = gridFits(width, view.groups.length, textScale) ? Grid : Cards;
  return (
    <>
      <Table view={view} editing={editing} impact={impact} />
      <PanelNote>
        {
          'Admins always have everything. When everybody has a part, choose what happens to its switch: "Remove switch" tells an agent to take it out of the code.'
        }
      </PanelNote>
      {editing.saved.removed.length === 0 ? null : (
        <PanelNote>{`Removed from the code: ${editing.saved.removed.join(', ')}.`}</PanelNote>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  head: { alignItems: 'flex-end' },
  cell: { paddingVertical: spacing[3], paddingHorizontal: spacing[2], justifyContent: 'center', minWidth: 0 },
  middle: { alignItems: 'center' },
  name: { flexGrow: 1.5, flexBasis: COLUMN.name, paddingLeft: 22 },
  group: { flexGrow: 1, flexBasis: COLUMN.group },
  everybody: { flexGrow: 1, flexBasis: COLUMN.everybody },
  others: { flexBasis: COLUMN.others },
  always: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    rowGap: spacing['1.5'],
    columnGap: 18,
    paddingVertical: spacing[4],
    paddingHorizontal: 22,
  },
  alwaysCard: { borderRadius: 18 },
  cards: { gap: spacing[3] },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    paddingTop: spacing[4],
    paddingBottom: spacing['2.5'],
    paddingHorizontal: 18,
  },
  cardName: { marginBottom: spacing[2] },
  cardLine: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    borderTopWidth: 1,
  },
  // A name of 24 wide letters without a space breaks instead of pushing the switch out of the card.
  cardLabel: { flexShrink: 1, minWidth: 0, fontWeight: '500' },
  cardEverybody: { marginHorizontal: -18, paddingHorizontal: 18 },
});
