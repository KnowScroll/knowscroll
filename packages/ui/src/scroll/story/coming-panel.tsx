import { StyleSheet, Text, View } from 'react-native';
import { content, story } from '@knowscroll/design-tokens';
import { useDisplay } from '../../display/display';
import { storyStyle } from './story-type';
import { fittingSize, holdLastWords, sizeAt } from './type-size';
import { useRoom } from './use-room';
import { evenLines } from './web-styles';

export interface ComingPanelProps {
  /** Over the title: "Part 2". */
  readonly over?: string | undefined;
  readonly title: string;
  /** The page it stands beside: dark like a story and a Reel, or the paper of an essay. */
  readonly look?: 'dark' | 'paper' | undefined;
  /** What comes down from above shows its foot first, so its words stand there. */
  readonly wordsAt?: 'top' | 'foot' | undefined;
  /** What floats over the foot of it (the tab bar). */
  readonly foot?: number | undefined;
}

const { cover, colour, type } = story;
/** The title takes at most this share of the height. */
const MOST = 0.5;

/**
 * What a swipe brings when only its name is known: the cover of a Scroll without its picture. The Reel or the Scroll itself takes its
 * place when it is there.
 */
export function ComingPanel({ over, title, look = 'dark', wordsAt = 'top', foot = 0 }: ComingPanelProps) {
  const { textScale } = useDisplay();
  const { room, measure } = useRoom();
  const width = Math.min(room.width, story.wide.words) - cover.left - cover.right;
  const held = holdLastWords(title, 'title', width, cover.leastTitle);
  const size = fittingSize(held, 'title', { width, height: MOST * room.height }, cover.leastTitle, type.title.size);
  const dark = look === 'dark';
  const place = wordsAt === 'top' ? { top: cover.top } : { bottom: foot + cover.top };
  return (
    <View {...measure} style={[styles.panel, { backgroundColor: dark ? colour.control : content.paper }]}>
      <View style={[styles.words, place, { width }]}>
        {over === undefined ? null : (
          <Text
            allowFontScaling={false}
            style={[storyStyle('dek', sizeAt('dek', textScale)), { color: dark ? colour.dek : content.ink }]}
          >
            {over}
          </Text>
        )}
        <Text
          allowFontScaling={false}
          style={[storyStyle('title', size), evenLines, { color: dark ? colour.strong : content.ink }]}
        >
          {held}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0, overflow: 'hidden' },
  words: { position: 'absolute', left: cover.left, gap: cover.footGap / 2 },
});
