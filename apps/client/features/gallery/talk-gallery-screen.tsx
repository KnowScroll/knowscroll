import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  content,
  mentionChipOf,
  personColours,
  radius,
  spacing,
  talkMotion,
  talkMove,
  talkThemes,
  talkTiming,
  universe,
  youColour,
  type MentionChip,
  type TalkMoveName,
  type TalkThemeName,
} from '@knowscroll/design-tokens';
import {
  Button,
  DateCapsule,
  DisplayProvider,
  FadeIn,
  PopIn,
  PressScale,
  QuoteStrip,
  ReactionChips,
  ReactionGlyph,
  ReactionPicker,
  REACTION_KINDS,
  REACTION_LABELS,
  ReplyChip,
  ReplyGone,
  SlideIn,
  SwitchRow,
  TalkBubble,
  TalkButton,
  TalkGround,
  TalkThemeProvider,
  Text,
  Travel,
  useTalkTheme,
  type ReactionKind,
} from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { first } from './gallery-params';
import { Banners } from './talk-gallery-banner';
import { CardBoxAndMenu, HeaderAndCard } from './talk-gallery-chat';
import { Emojis } from './talk-gallery-emoji';
import { ListRows } from './talk-gallery-list';
import { Call } from './talk-gallery-call';
import { Search } from './talk-gallery-search';
import { Threads } from './talk-gallery-thread';
import { FriendTypes } from './talk-gallery-typing';

/** Marker the web smoke looks for; it is never in a production export. */
export const talkGalleryMarker = 'ks-talk-gallery';

/** The foot and the top of the Daylight sky, where a name is hardest to read. */
const daylight = [talkThemes.daylight.ground[2], talkThemes.daylight.ground[0]] as const;

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="heading" heading={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Two friends and you in a group on Talk's ground. */
function Chat({ name }: { readonly name: TalkThemeName }) {
  const theme = useTalkTheme();
  const friends = [
    ['0192f0c4-0000-7000-8000-000000000001', 'Ravi', 'so there are two bulges?'],
    ['0192f0c4-0000-7000-8000-000000000002', 'Meera', 'starting it tonight'],
  ] as const;
  return (
    <View style={styles.chat} testID={`talk-gallery-${name}`}>
      <TalkGround />
      <DateCapsule label={name} />
      {friends.map(([id, friend, words]) => (
        <View key={id} style={styles.theirs}>
          <Text variant="metaS" color={theme.nameOf(id)}>
            {friend}
          </Text>
          <TalkBubble mine={false} by={id} tail>
            <Text variant="bubble" color={theme.bubbleOther.text}>
              {words}
            </Text>
          </TalkBubble>
        </View>
      ))}
      <View style={styles.mine}>
        <TalkBubble mine tail>
          <Text variant="bubble" color={theme.bubbleOwn.text}>
            the far one is water left behind
          </Text>
        </TalkBubble>
      </View>
    </View>
  );
}

function Grounds() {
  return (
    <Section title="Grounds">
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <Chat name={name} />
        </TalkThemeProvider>
      ))}
    </Section>
  );
}

/** How many others gave each, under the gallery's message. */
const THEIRS: ReadonlyMap<ReactionKind, number> = new Map([
  ['ha', 2],
  [':party-parrot:', 1],
]);

/** What a message can look like, with the pieces that stand round it (D-504). */
function MessageStates({ name }: { readonly name: TalkThemeName }) {
  const theme = useTalkTheme();
  const [given, setGiven] = useState<ReadonlySet<ReactionKind>>(new Set(['heart']));
  const toggle = (kind: ReactionKind) =>
    setGiven((now) => new Set(now.has(kind) ? [...now].filter((one) => one !== kind) : [...now, kind]));
  return (
    <View style={[styles.chat, styles.states]} testID={`talk-gallery-messages-${name}`}>
      <TalkGround />
      <ReactionPicker held={given} onPick={toggle} onMore={() => toggle('🎉')} size={50} nearest="spark" />
      <View style={styles.theirs}>
        <TalkBubble mine={false} lit>
          <Text variant="bubble" color={theme.bubbleOther.text}>
            just jumped to
          </Text>
        </TalkBubble>
        <ReactionChips
          reactions={[...REACTION_KINDS, '🎉', ':party-parrot:']
            .filter((kind) => THEIRS.has(kind) || given.has(kind))
            .map((kind) => ({
              kind,
              count: (THEIRS.get(kind) ?? 0) + (given.has(kind) ? 1 : 0),
              mine: given.has(kind),
            }))}
          align="start"
          onTakeBack={toggle}
          onWho={() => undefined}
        />
      </View>
      <View style={styles.mine}>
        <TalkBubble mine>
          <QuoteStrip onOwnBubble author="Ravi" preview="so there are two bulges?" onJump={undefined} />
          <Text variant="bubble" color={theme.bubbleOwn.text}>
            two a day
          </Text>
        </TalkBubble>
      </View>
      <View style={styles.mine}>
        <TalkBubble mine failed>
          <Text variant="bubble" color={theme.text}>
            this one was not sent
          </Text>
        </TalkBubble>
        <View style={styles.inRow}>
          <TalkButton label="Try again" icon="retry" onPress={() => undefined} />
          <TalkButton label="Remove" quiet onPress={() => undefined} />
        </View>
      </View>
      <ReplyChip author="Ravi" preview="so there are two bulges?" onCancel={() => undefined} />
      <ReplyGone onSend={() => undefined} onCancel={() => undefined} />
    </View>
  );
}

function Messages() {
  return (
    <Section title="Messages">
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <MessageStates name={name} />
        </TalkThemeProvider>
      ))}
    </Section>
  );
}

function Reactions() {
  const grounds = [universe.sky, universe.paper, daylight[0]] as const;
  return (
    <Section title="Reactions">
      {grounds.map((ground) => (
        <View key={ground} style={[styles.ground, { backgroundColor: ground }]}>
          {REACTION_KINDS.map((kind) => (
            <View key={kind} style={styles.reaction}>
              {[44, 24, 16].map((size) => (
                <ReactionGlyph key={size} kind={kind} size={size} />
              ))}
              <Text variant="uiLabel" color={ground === universe.sky ? universe.label : universe.ink}>
                {REACTION_LABELS[kind]}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </Section>
  );
}

function Face({ colour, letter }: { readonly colour: string; readonly letter: string }) {
  return (
    <View style={[styles.face, { backgroundColor: colour }]}>
      <Text variant="ui" color={universe.ink}>
        {letter}
      </Text>
    </View>
  );
}

function People() {
  return (
    <Section title="People">
      {Object.values(personColours).map((colour) => (
        <View key={colour.name} style={styles.person}>
          <Face colour={colour.face} letter={colour.name.slice(0, 1).toUpperCase()} />
          <View style={[styles.sample, { backgroundColor: universe.sky }]}>
            <Text variant="uiS" color={colour.nameOnDark}>
              {colour.name}
            </Text>
          </View>
          {daylight.map((ground) => (
            <View key={ground} style={[styles.sample, { backgroundColor: ground }]}>
              <Text variant="uiS" color={colour.nameOnLight}>
                {colour.name}
              </Text>
            </View>
          ))}
          <View style={[styles.sample, { backgroundColor: colour.bubbleOnLight }]}>
            <Text variant="bodyS" color={universe.ink}>
              ohh
            </Text>
          </View>
        </View>
      ))}
      <View style={styles.person}>
        <Face colour={youColour.face} letter="Y" />
        <View style={[styles.sample, { backgroundColor: youColour.bubble }]}>
          <Text variant="bodyS" color={universe.paper}>
            you
          </Text>
        </View>
      </View>
    </Section>
  );
}

function Chip({ look, words }: { readonly look: MentionChip; readonly words: string }) {
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: look.fill },
        look.edge === null ? null : { borderColor: look.edge, borderWidth: 1.5 },
      ]}
    >
      <Text variant="uiS" color={look.text}>
        {words}
      </Text>
    </View>
  );
}

/** The three residents of the boards, by the colour of their emblem. */
const residents = [
  ['Tala', '#FFE44D'],
  ['Orin', '#2C46E8'],
  ['Mira', '#E8452C'],
] as const;

function Mentions() {
  const person = { kind: 'person', personId: '0192f0c4-0000-7000-8000-000000000001' } as const;
  return (
    <Section title="Mentions">
      {[false, true].map((onOwnBubble) => (
        <View
          key={String(onOwnBubble)}
          style={[styles.ground, { backgroundColor: onOwnBubble ? universe.cobalt : universe.paper }]}
        >
          <Chip look={mentionChipOf({ kind: 'you' }, onOwnBubble)} words="@you" />
          <Chip look={mentionChipOf(person, onOwnBubble)} words="@a friend" />
          {residents.map(([name, colour]) => (
            <Chip key={name} look={mentionChipOf({ kind: 'resident', colour }, onOwnBubble)} words={`@${name}`} />
          ))}
        </View>
      ))}
    </Section>
  );
}

const Block = () => <View style={styles.block} />;

/** What each move looks like on a plain block; `testID` names the play, so a test can wait for a new one. */
function Example({ name, testID }: { readonly name: TalkMoveName; readonly testID: string }) {
  const [left, setLeft] = useState(false);
  switch (name) {
    case 'pop':
      return (
        <View style={styles.inRow}>
          {[0, 1, 2, 3, 4].map((place) => (
            <PopIn key={place} delay={place * talkTiming.stagger} testID={place === 0 ? testID : undefined}>
              <Block />
            </PopIn>
          ))}
        </View>
      );
    case 'slide':
      return (
        <SlideIn from="bottom" distance={60} testID={testID}>
          <Block />
        </SlideIn>
      );
    case 'fade':
      return (
        <FadeIn testID={testID}>
          <Block />
        </FadeIn>
      );
    case 'exit':
      return (
        <View testID={testID}>
          <PopIn show={!left}>
            <PressScale accessibilityRole="button" accessibilityLabel="Send it away" onPress={() => setLeft(true)}>
              <Block />
            </PressScale>
          </PopIn>
        </View>
      );
    case 'travel':
      return (
        <View testID={testID} style={styles.trip}>
          {left ? <Text variant="uiS">There</Text> : null}
          <Travel from={{ x: 0, y: 76, size: 44 }} to={{ x: 220, y: 48, size: 24 }} onArrive={() => setLeft(true)}>
            <ReactionGlyph kind="spark" size={24} />
          </Travel>
        </View>
      );
    case 'press':
      return (
        <View testID={testID}>
          <PressScale accessibilityRole="button" accessibilityLabel="Hold me">
            <Block />
          </PressScale>
        </View>
      );
  }
}

function Move({ name, reduced }: { readonly name: TalkMoveName; readonly reduced: boolean }) {
  const [plays, setPlays] = useState(0);
  const { duration, easing } = talkMove(name, reduced);
  return (
    <View style={styles.move}>
      <Text variant="uiS">{`${name} · ${String(duration)} ms · ${easing.join(', ')}`}</Text>
      <View style={styles.stage}>
        <Example key={plays} name={name} testID={`talk-gallery-move-${name}-${String(plays)}`} />
      </View>
      <Button variant="ghost" size="sm" label={`Play ${name}`} onPress={() => setPlays((count) => count + 1)} />
    </View>
  );
}

/**
 * Talk's pieces on one page with no backend (`/gallery-talk`, only in gallery builds): its two grounds, what a message can look like, the reaction drawings, the
 * colours of people and mentions, and every move. `?motion=reduce` opens it with motion turned down.
 */
export function TalkGalleryScreen() {
  useDocumentTitle('Talk gallery');
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const [reduced, setReduced] = useState(first(params.motion) === 'reduce');
  return (
    <DisplayProvider value={{ reducedMotion: reduced, ...(first(params.scale) === '2' ? { textScale: 2 } : {}) }}>
      <ScrollView
        testID={talkGalleryMarker}
        contentContainerStyle={[
          styles.page,
          { paddingTop: insets.top + spacing[4], paddingBottom: insets.bottom + spacing[8] },
        ]}
      >
        <Text variant="displayL" heading={1}>
          Talk gallery
        </Text>
        <SwitchRow label="Less motion" on={reduced} onChange={setReduced} />
        <Section title="Motion">
          {(Object.keys(talkMotion) as TalkMoveName[]).map((name) => (
            <Move key={name} name={name} reduced={reduced} />
          ))}
        </Section>
        <Grounds />
        <Section title="Talk’s list">
          <ListRows />
        </Section>
        <Section title="A friend who types">
          <FriendTypes />
        </Section>
        <Section title="Emoji">
          <Emojis />
        </Section>
        <Section title="Search">
          <Search />
        </Section>
        <Section title="The call card">
          <Call />
        </Section>
        <Section title="Banners">
          <Banners />
        </Section>
        <Section title="Header and name card">
          <HeaderAndCard />
        </Section>
        <Section title="A thread’s header and card">
          <Threads />
        </Section>
        <Section title="Shared card, message box and its +">
          <CardBoxAndMenu />
        </Section>
        <Messages />
        <Reactions />
        <People />
        <Mentions />
      </ScrollView>
    </DisplayProvider>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: content.paper, paddingHorizontal: spacing[4], gap: spacing[6] },
  section: { gap: spacing[3] },
  ground: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radius.panel,
  },
  chat: {
    height: 420,
    justifyContent: 'flex-end',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radius.panel,
    overflow: 'hidden',
  },
  states: { height: undefined },
  theirs: { alignItems: 'flex-start', gap: spacing[1] },
  mine: { alignItems: 'flex-end' },
  reaction: { alignItems: 'center', gap: spacing[2] },
  person: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  face: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sample: { paddingHorizontal: spacing[3], paddingVertical: spacing[2], borderRadius: radius.md },
  chip: { paddingHorizontal: spacing[2], paddingVertical: spacing[1], borderRadius: radius.md },
  move: { gap: spacing[2] },
  stage: { height: 120, justifyContent: 'center' },
  inRow: { flexDirection: 'row', gap: spacing[2] },
  trip: { height: 120 },
  block: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: universe.cobalt },
});
