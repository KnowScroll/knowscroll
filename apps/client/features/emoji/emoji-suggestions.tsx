import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { ListedEmoji } from '@knowscroll/client-core/emoji-list';
import { universe } from '@knowscroll/design-tokens';
import { Emoji, Text, useTalkTheme } from '@knowscroll/ui';
import { drawnPieces } from '../../providers/emoji';

/** The emoji that fit the code somebody is typing (`:par`), over the message box. The box keeps the cursor and steers it. */
export function EmojiSuggestions({
  id,
  found,
  active,
  onPick,
}: {
  readonly id: string;
  readonly found: readonly ListedEmoji[];
  readonly active: number;
  readonly onPick: (emoji: ListedEmoji) => void;
}) {
  const theme = useTalkTheme();
  return (
    <View
      nativeID={id}
      role="menu"
      accessibilityLabel="Emoji that fit"
      testID="emoji-suggestions"
      style={[styles.menu, { backgroundColor: theme.menu.fill, boxShadow: theme.menu.shadow }]}
    >
      {found.map((emoji, n) => {
        const [look] = drawnPieces(emoji.text);
        return (
          <Pressable
            key={emoji.text}
            nativeID={`${id}-${String(n)}`}
            role="menuitem"
            accessibilityLabel={emoji.name}
            onPointerDown={(event) => {
              if (Platform.OS === 'web') event.preventDefault();
            }}
            onPress={() => onPick(emoji)}
            style={[styles.one, n === active ? styles.active : null]}
          >
            <View aria-hidden importantForAccessibility="no-hide-descendants">
              {typeof look === 'object' ? <Emoji look={look} size={28} /> : null}
            </View>
            <Text variant="uiS" color={theme.menu.text} numberOfLines={1}>{`:${emoji.code}:`}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { width: 300, maxWidth: '100%', padding: 6, borderRadius: 20 },
  one: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 10, borderRadius: 14 },
  active: { backgroundColor: universe.paper2 },
});
