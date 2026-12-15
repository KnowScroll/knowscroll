import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '@knowscroll/design-tokens';
import { Button, TalkGround, TalkGroup, TalkListLoading, TalkRow, TalkThemeProvider } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { ROW_FACE } from '../conversations/person-row';

/** Authored people and words, never product data. */
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: `0199a000-0000-7000-8000-0000000000c${String(n)}`,
  handle: `gallery.${String(n)}`,
  displayName,
});
const ravi = { person: person(1, 'Ravi Menon'), line: 'Did you see the second part?' };
const people = [
  ravi,
  { person: person(2, 'Asha Rao'), line: 'Saving it for the train tomorrow' },
  { person: person(3, 'Venkatanarasimharajuvaripeta Lakshminarayanan'), line: 'You: see you in the thread' },
];

/** Talk's list (D-506), on both grounds: a row that goes to the top with new words, every mark, and the first read. */
export function ListRows() {
  const [writes, setWrites] = useState(0);
  // Each time the one at the bottom writes, and goes to the top.
  const turn = writes % people.length;
  const order = [...people.slice(people.length - turn), ...people.slice(0, people.length - turn)];
  return (
    <>
      <Button label="The last one writes" onPress={() => setWrites(writes + 1)} />
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <View style={styles.stage} testID={`talk-gallery-list-${name}`}>
            <TalkGround />
            <TalkGroup
              label="People"
              level={3}
              rows={order.map(({ person: who, line }, index) => ({
                key: who.personId,
                row: (
                  <TalkRow
                    label={`${who.displayName}, ${line}`}
                    href="/gallery-talk"
                    onPress={() => undefined}
                    leading={<PersonAvatar person={who} size={ROW_FACE} />}
                    name={who.displayName}
                    line={line}
                    time="12:42"
                    unread={writes > 0 && index === 0}
                    testID={`gallery-row-${name}-${String(index)}`}
                  />
                ),
              }))}
            />
            <TalkGroup
              label="Every mark"
              level={3}
              rows={[
                { key: 'mentions', tag: 'Private', mentions: '@ 3', said: 'Private, 3 mentions' },
                { key: 'count', count: '4', said: '4 new messages' },
                { key: 'muted', muted: true, said: 'muted' },
                { key: 'open', current: true, said: 'open' },
              ].map(({ key, said, ...marks }) => ({
                key,
                row: (
                  <TalkRow
                    label={`${ravi.person.displayName}, ${said}`}
                    href="/gallery-talk"
                    onPress={() => undefined}
                    leading={<PersonAvatar person={ravi.person} size={ROW_FACE} />}
                    name={ravi.person.displayName}
                    line={ravi.line}
                    {...marks}
                    testID={`gallery-row-${name}-${key}`}
                  />
                ),
              }))}
            />
            <TalkListLoading label="Loading your chats" level={3} groups={[{ label: 'Being read', rows: 2 }]} />
          </View>
        </TalkThemeProvider>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { padding: spacing[5], borderRadius: radius.panel, overflow: 'hidden' },
});
