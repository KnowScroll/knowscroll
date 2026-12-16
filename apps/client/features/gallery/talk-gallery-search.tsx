import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { markWords } from '@knowscroll/client-core';
import { radius, spacing } from '@knowscroll/design-tokens';
import { FootPill, FoundGroup, FoundRow, SearchField, TalkGround, TalkRow, TalkThemeProvider } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { ROW_FACE } from '../conversations/person-row';

/** Authored people and words, never product data. */
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: `0199a000-0000-7000-8000-0000000000d${String(n)}`,
  handle: `gallery.${String(n)}`,
  displayName,
});
const ravi = person(1, 'Ravi Menon');
const messages = [
  {
    who: 'Ravi Menon',
    day: '9 Dec',
    words: 'so the far bulge is water left behind, and that is why there are two tides a day',
  },
  { who: 'You', day: '2 Nov', words: 'Tide tables for the trip, we should leave before six' },
];

/** Searching Talk (D-511), on both grounds: the field, a name and messages with the words marked, and the way back. */
export function Search() {
  const [typed, setTyped] = useState('tide');
  return (
    <>
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <View style={styles.stage} testID={`talk-gallery-search-${name}`}>
            <TalkGround />
            <View style={styles.field}>
              <SearchField
                label={`Search names and messages, ${name}`}
                placeholder="Search"
                value={typed}
                onChange={setTyped}
              />
            </View>
            <View style={styles.field}>
              <SearchField
                label={`Search in Ravi Menon, ${name}`}
                placeholder="Search"
                where={{ face: <PersonAvatar person={ravi} size={22} />, name: ravi.displayName }}
                value={typed}
                onChange={setTyped}
                onClose={() => setTyped('')}
              />
            </View>
            <FoundGroup
              label="Chats, threads and rooms"
              count="1"
              level={3}
              rows={[
                {
                  key: 'name',
                  row: (
                    <TalkRow
                      label="Tidewatchers"
                      href="/gallery-talk"
                      onPress={() => undefined}
                      leading={<PersonAvatar person={ravi} size={ROW_FACE} />}
                      name="Tidewatchers"
                      found={markWords('Tidewatchers', typed)}
                      line="Thread · 3 people"
                      testID={`gallery-found-name-${name}`}
                    />
                  ),
                },
              ]}
            />
            <FoundGroup
              label="Messages"
              count={String(messages.length)}
              level={3}
              rows={messages.map(({ who, day, words }, n) => ({
                key: day,
                row: (
                  <FoundRow
                    label={`${who}, ${day}, ${words}`}
                    href="/gallery-talk"
                    onPress={() => undefined}
                    leading={<PersonAvatar person={ravi} size={36} />}
                    who={who}
                    where="in Moon & tides"
                    day={day}
                    pieces={markWords(words, typed)}
                    current={n === 0}
                    testID={`gallery-found-${name}-${String(n)}`}
                  />
                ),
              }))}
            />
            <FootPill
              icon="chevronDown"
              label="Back to latest"
              onPress={() => undefined}
              testID={`gallery-back-${name}`}
            />
          </View>
        </TalkThemeProvider>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: radius.card, overflow: 'hidden', padding: spacing[5], gap: spacing[3] },
  field: { flexDirection: 'row' },
});
