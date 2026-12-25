import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '@knowscroll/design-tokens';
import { Button, TalkBubble, TalkGround, TalkThemeProvider, Text, useTalkTheme } from '@knowscroll/ui';
import { Arriving, ChatScroll, FriendTypingRow } from '../conversations/chat-scroll';
import { useFollowEnd } from '../conversations/use-follow-end';

/** Authored words, never product data. The friend wrote the even ones. */
const opening = [
  'the far side one confused me at first',
  'earth is pulled more than the far water, so it’s left behind',
];
const answer = 'ohh. that’s the second bulge';

function Chat({ lines, types }: { readonly lines: readonly string[]; readonly types: boolean }) {
  const theme = useTalkTheme();
  const newest = String(lines.length) + (types ? ':typing' : '');
  const end = useFollowEnd(newest);
  return (
    <ChatScroll
      end={end}
      newest={newest}
      older={{ more: false, loading: false, load: () => undefined }}
      offline={false}
      testID="talk-gallery-typing-chat"
    >
      {lines.map((line, n) => {
        const mine = n === 1;
        return (
          <View key={String(n)} style={[styles.row, mine ? styles.mine : styles.theirs]}>
            <Arriving when={n >= opening.length}>
              <TalkBubble mine={mine}>
                <Text variant="bubble" color={mine ? theme.bubbleOwn.text : theme.bubbleOther.text}>
                  {line}
                </Text>
              </TalkBubble>
            </Arriving>
          </View>
        );
      })}
      <FriendTypingRow show={types} name="Ravi Menon" newest={lines.length} />
    </ChatScroll>
  );
}

/** The dots of a friend who types (D-507), on both grounds: they come, and give their place to the message or fade. */
export function FriendTypes() {
  const [lines, setLines] = useState<readonly string[]>(opening);
  const [types, setTypes] = useState(false);
  const send = () => {
    setLines([...lines, answer]);
    setTypes(false);
  };
  return (
    <>
      <View style={styles.buttons}>
        <Button label="Ravi types" onPress={() => setTypes(true)} />
        <Button label="Ravi sends it" onPress={send} />
        <Button label="Ravi stops" onPress={() => setTypes(false)} />
      </View>
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <View style={styles.stage} testID={`talk-gallery-typing-${name}`}>
            <TalkGround />
            <Chat lines={lines} types={types} />
          </View>
        </TalkThemeProvider>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  stage: { height: 300, borderRadius: radius.panel, overflow: 'hidden' },
  row: { marginTop: spacing[1] },
  theirs: { alignItems: 'flex-start' },
  mine: { alignItems: 'flex-end' },
});
