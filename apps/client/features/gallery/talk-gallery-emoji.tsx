import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '@knowscroll/design-tokens';
import {
  BigEmoji,
  Emoji,
  EmojiWords,
  partyPictures,
  TalkBubble,
  TalkGround,
  TalkThemeProvider,
  Text,
  useTalkTheme,
} from '@knowscroll/ui';
import { bigEmoji } from '../../providers/emoji';

/** Authored words, never product data. The friend wrote the even ones. */
const messages = [
  'We did it. The whole series in one week! :blob-cheer:',
  'Told you :blob-cool: part two gets even better 🔥 and then we go on 😄',
  '🎉',
  ':party-parrot::fast-parrot::green-parrot:',
  '❤️🔥🤯👏🏽',
];

function Chat({ name, all }: { readonly name: string; readonly all: boolean }) {
  const theme = useTalkTheme();
  return (
    <View style={styles.chat} testID={`talk-gallery-emoji-${name}`}>
      <TalkGround />
      {messages.map((text, n) => {
        const mine = n % 2 === 1;
        const big = bigEmoji(text);
        return (
          <View key={text} style={mine ? styles.mine : styles.theirs}>
            {big === undefined ? (
              <TalkBubble mine={mine}>
                <Text variant="bubble" color={mine ? theme.bubbleOwn.text : theme.bubbleOther.text}>
                  <EmojiWords variant="bubble">{text}</EmojiWords>
                </Text>
              </TalkBubble>
            ) : (
              <BigEmoji looks={big} mine={mine} />
            )}
          </View>
        );
      })}
      {all ? (
        <View style={styles.all}>
          {Object.keys(partyPictures).map((code) => (
            <Emoji
              key={code}
              look={{ text: `:${code}:`, party: { code, name: code.replaceAll('-', ' ') } }}
              size={32}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Emoji among words, and alone and big, on both grounds, and every party emoji once (D-515). */
export function Emojis() {
  return (['sky', 'daylight'] as const).map((name) => (
    <TalkThemeProvider key={name} name={name}>
      <Chat name={name} all={name === 'sky'} />
    </TalkThemeProvider>
  ));
}

const styles = StyleSheet.create({
  chat: { gap: spacing[3], padding: spacing[4], borderRadius: radius.panel, overflow: 'hidden' },
  theirs: { alignItems: 'flex-start' },
  mine: { alignItems: 'flex-end' },
  all: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
