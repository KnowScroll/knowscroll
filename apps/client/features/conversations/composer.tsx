import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, StyleSheet, TextInput, View, type HostInstance } from 'react-native';
import { borderWidth, layout, radius, spacing, universe } from '@knowscroll/design-tokens';
import {
  glassBlur,
  Icon,
  lightTick,
  PressScale,
  ReplyChip,
  ReplyGone,
  SlideIn,
  Text,
  useFocusRing,
  useTalkTheme,
  useTypeStyle,
} from '@knowscroll/ui';
import { insertMention, mentionedOption, mentionQuery, optionMatches, type MentionOption } from './mention-input';
import { MentionPicker } from './mention-picker';
import { useChatSides } from './use-chat-sides';

const MAX_LENGTH = 2000;
/** The box while it holds one line, and the round buttons beside it. */
const BOX = 46;

/** The message a reply answers, while its chip waits above the box, or that it was removed meanwhile. */
export type ReplyTarget = { readonly author: string; readonly preview: string } | 'removed';

/** A browser's text area keeps the height it was given: this makes it as tall as its words, up to its `maxHeight`. */
function fitToWords(input: ComponentRef<typeof TextInput> | null) {
  const box = input as unknown as HTMLElement | null;
  if (Platform.OS !== 'web' || box?.style === undefined) return;
  box.style.height = 'auto';
  box.style.height = `${String(box.scrollHeight + box.offsetHeight - box.clientHeight)}px`;
}

/**
 * The message box and Send, in the Talk look (D-505): a paper field on the chat's own ground, with no bar, a round glass +
 * before it where something can be added, and a cobalt Send that fades to 45 % while empty, never to a pale tint, and shrinks with a light tick when pressed. The field is one line
 * tall and grows with what is written. Enter sends on the web (Shift+Enter is a new line); on a phone the Send button does.
 * A reply waits as a chip above the field, named for who it answers; its ✕, Esc or sending clears it, and if that message
 * is removed it says so and offers to send without it. A blank message is never sent; the text clears only after Send is
 * pressed, and a failed send stays a bubble in the thread, not text to retype.
 */
export function Composer({
  name,
  value,
  onChange,
  onSend,
  replyTo,
  onCancelReply,
  focusSignal,
  mentions,
  onPlus,
  plusName = 'Share or start',
  plusOpen,
  plusPlace,
  bar = false,
}: {
  readonly name: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly onSend: (text: string) => void;
  readonly replyTo?: ReplyTarget | undefined;
  readonly onCancelReply?: (() => void) | undefined;
  /** Each new value puts the cursor in the box (a button elsewhere that says "answer here"). */
  readonly focusSignal?: number | undefined;
  /** Only rooms supply this roster (people and residents, in the order the menu draws them). Other conversation composers retain their existing behavior. */
  readonly mentions?: readonly MentionOption[];
  /** The "+" before the box, which opens what can be added (share, a new thread). */
  readonly onPlus?: (() => void) | undefined;
  /** What the "+" is called: the name of its menu. */
  readonly plusName?: string;
  /** Given when the "+" opens a menu: whether that is open. */
  readonly plusOpen?: boolean | undefined;
  /** Where the "+" stands, for a menu that grows out of it. */
  readonly plusPlace?: RefObject<HostInstance | null> | undefined;
  /** The page behind has no ground of Talk's, as a room's own thread page: the box then stands on a bar of it. */
  readonly bar?: boolean;
}) {
  const theme = useTalkTheme();
  const sides = useChatSides().box;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (focusSignal !== undefined && focusSignal > 0) input.current?.focus();
  }, [focusSignal]);
  useLayoutEffect(() => fitToWords(input.current), [value]);
  const type = useTypeStyle('bodyS');
  const sendFocus = useFocusRing(theme.focusTone);
  const plusFocus = useFocusRing(theme.focusTone);
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(value.length);
  const [selection, setSelection] = useState<{ start: number; end: number }>();
  const [dismissed, setDismissed] = useState<string>();
  const [active, setActive] = useState(0);
  const menuId = useId();
  const query = mentions === undefined ? undefined : mentionQuery(value, caret);
  const queryKey = `${value}:${caret}`;
  const matches = mentions?.filter((option) => query !== undefined && optionMatches(option, query.query)) ?? [];
  const open = focused && query !== undefined && dismissed !== queryKey;
  const selected = mentions === undefined ? undefined : mentionedOption(value, mentions);
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));
  const pick = (option: MentionOption) => {
    if (query === undefined || option.disabled === true) return;
    const next = insertMention(value, query, option.insert);
    if (next.text.length > MAX_LENGTH) return;
    onChange(next.text);
    setCaret(next.caret);
    setSelection({ start: next.caret, end: next.caret });
    setDismissed(undefined);
    input.current?.focus();
  };
  const text = value.trim();
  const send = () => {
    if (text === '') return;
    lightTick();
    onSend(text);
  };
  return (
    <View
      style={[
        styles.box,
        { paddingHorizontal: sides },
        bar ? [styles.bar, { backgroundColor: theme.bar.fill, borderTopColor: theme.bar.edge }] : null,
      ]}
      testID="composer"
    >
      <View style={styles.column}>
        {open ? <MentionPicker id={menuId} options={matches} active={activeIndex} onPick={pick} /> : null}
        {selected === undefined ? null : (
          <View
            accessibilityLiveRegion="polite"
            style={[styles.recipient, { backgroundColor: theme.pill.fill, borderColor: theme.pill.edge }]}
          >
            <Text
              variant="metaS"
              color={theme.pill.text}
            >{`To ${selected.name} · ${selected.label}${selected.status === undefined ? '' : ` · ${selected.status}`}`}</Text>
          </View>
        )}
        {/* It stays while there is no reply, so a screen reader hears one arrive. */}
        <View accessibilityLiveRegion="polite" style={replyTo === undefined ? styles.noReply : null}>
          {replyTo === undefined || onCancelReply === undefined ? null : (
            <SlideIn from="bottom">
              {replyTo === 'removed' ? (
                <ReplyGone onSend={text === '' ? undefined : send} onCancel={onCancelReply} />
              ) : (
                <ReplyChip author={replyTo.author} preview={replyTo.preview} onCancel={onCancelReply} />
              )}
            </SlideIn>
          )}
        </View>
        <View style={styles.row}>
          {onPlus === undefined ? null : (
            <View ref={plusPlace} collapsable={false}>
              <PressScale
                {...plusFocus.props}
                accessibilityRole="button"
                accessibilityLabel={plusName}
                {...(plusOpen === undefined ? null : { 'aria-haspopup': 'menu' as const, 'aria-expanded': plusOpen })}
                onPress={onPlus}
                testID="composer-plus"
                style={[
                  styles.plus,
                  plusOpen
                    ? { backgroundColor: universe.paper, borderColor: universe.paper }
                    : { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge },
                  glassBlur(),
                  plusFocus.style,
                ]}
              >
                <Icon name="plus" size={22} color={plusOpen ? universe.ink : theme.bar.text} />
              </PressScale>
            </View>
          )}
          <TextInput
            ref={input}
            accessibilityLabel={`Message ${name}`}
            placeholder={`Message ${name}`}
            placeholderTextColor={theme.input.placeholder}
            value={value}
            onChangeText={(next) => {
              setCaret(Math.max(0, Math.min(next.length, caret + next.length - value.length)));
              setSelection(undefined);
              setActive(0);
              onChange(next);
            }}
            selection={selection}
            onSelectionChange={(event) => {
              const next = event.nativeEvent.selection;
              setCaret(next.end);
              setSelection(undefined);
              if (next.start !== next.end) setDismissed(`${value}:${next.end}`);
            }}
            aria-haspopup={mentions === undefined ? undefined : 'menu'}
            aria-autocomplete={mentions === undefined ? undefined : 'list'}
            aria-controls={open ? menuId : undefined}
            aria-activedescendant={
              open && matches[activeIndex] !== undefined ? `${menuId}-${matches[activeIndex].id}` : undefined
            }
            multiline
            rows={1}
            maxLength={MAX_LENGTH}
            allowFontScaling={false}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyPress={(event) => {
              const key = event.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
              if (Platform.OS !== 'web') return;
              if (key.isComposing === true) return;
              if (open && key.key === 'Enter' && key.shiftKey === true) {
                setDismissed(queryKey);
                return;
              }
              if (
                open &&
                key.key === 'Tab' &&
                (key.shiftKey === true || matches[activeIndex] === undefined || matches[activeIndex]?.disabled === true)
              ) {
                setDismissed(queryKey);
                return;
              }
              if (open && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(key.key)) {
                (event as unknown as { preventDefault?: () => void }).preventDefault?.();
                if (key.key === 'Escape') setDismissed(queryKey);
                else if (key.key === 'ArrowDown') setActive((activeIndex + 1) % Math.max(matches.length, 1));
                else if (key.key === 'ArrowUp')
                  setActive((activeIndex + matches.length - 1) % Math.max(matches.length, 1));
                else if (matches[activeIndex] !== undefined) pick(matches[activeIndex]);
              } else if (key.key === 'Escape' && onCancelReply !== undefined && replyTo !== undefined) {
                (event as unknown as { preventDefault?: () => void }).preventDefault?.();
                onCancelReply();
              } else if (key.key === 'Enter' && key.shiftKey !== true) {
                (event as unknown as { preventDefault?: () => void }).preventDefault?.();
                send();
              }
            }}
            style={[
              styles.input,
              {
                fontFamily: type.fontFamily,
                fontSize: type.fontSize,
                lineHeight: type.lineHeight,
                backgroundColor: theme.input.fill,
                color: theme.input.text,
                borderColor: focused ? theme.focus : theme.input.edge,
              },
            ]}
          />
          <PressScale
            {...sendFocus.props}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            aria-disabled={text === ''}
            disabled={text === ''}
            onPress={send}
            testID="send-message"
            style={[
              styles.send,
              { backgroundColor: theme.send.fill, boxShadow: theme.send.shadow },
              text === '' ? styles.sendEmpty : null,
              sendFocus.style,
            ]}
          >
            <Icon name="arrowRight" size={22} color={theme.send.glyph} />
          </PressScale>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingTop: spacing[3], paddingBottom: spacing[3], borderTopWidth: borderWidth.hairline },
  box: { paddingTop: spacing[1], paddingBottom: spacing['3.5'] },
  /** On wide screens the box keeps the reading measure, centred under the messages. */
  column: { gap: spacing[2], width: '100%', maxWidth: layout.measureDesktop, alignSelf: 'center' },
  /** Out of the column, which would leave a gap for it. */
  noReply: { position: 'absolute' },
  recipient: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing[2] },
  input: {
    flex: 1,
    minHeight: BOX,
    maxHeight: 140,
    borderWidth: 2,
    borderRadius: 24,
    paddingHorizontal: spacing[4],
    paddingVertical: 10,
  },
  plus: {
    width: BOX,
    height: BOX,
    borderRadius: BOX / 2,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  send: {
    width: BOX,
    height: BOX,
    borderRadius: BOX / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Disabled is the same cobalt, fainter, never a pale tint. */
  sendEmpty: { opacity: 0.45 },
});
