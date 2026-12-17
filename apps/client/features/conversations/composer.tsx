import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, TextInput, View, type HostInstance } from 'react-native';
import { codeQuery } from '@knowscroll/client-core';
import type { ListedEmoji } from '@knowscroll/client-core/emoji-list';
import { borderWidth, layout, radius, spacing, universe } from '@knowscroll/design-tokens';
import {
  glassBlur,
  Icon,
  lightTick,
  PopIn,
  PressScale,
  ReplyChip,
  ReplyGone,
  ScreenReaderOnly,
  SlideIn,
  stillComposing,
  Text,
  useDisplay,
  useFocusRing,
  useTalkTheme,
  useTypeStyle,
} from '@knowscroll/ui';
import { useDevicePreferences } from '../../providers/device-preferences';
import { withLastEmoji } from '../account/device-preferences';
import { BoxEmoji, boxFont } from '../emoji/box-emoji';
import { EmojiPicker } from '../emoji/emoji-picker';
import { EmojiSuggestions } from '../emoji/emoji-suggestions';
import { useEmojiList } from '../emoji/use-emoji-list';
import { insertMention, mentionedOption, mentionQuery, optionMatches, type MentionOption } from './mention-input';
import { MentionPicker } from './mention-picker';
import { useChatSides } from './use-chat-sides';
import { useMessageBox } from './use-message-box';

/** The box while it holds one line, and the round buttons beside it. */
const BOX = 46;
/** How many emoji are offered for a code that is being typed. */
const MOST_OFFERED = 5;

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
 * A browser lets the hint of a text area run on under the smiley, or wraps it and makes the empty box taller. So on the web
 * the hint is words of ours over the empty box, cut where the smiley begins.
 */
const drawsHint = Platform.OS === 'web';

/**
 * The message box and Send, in the Talk look (D-505): a paper field on the chat's own ground, with no bar, a round glass +
 * before it where something can be added, and a cobalt Send that fades to 45 % while empty, never to a pale tint, and shrinks with a light tick when pressed. The field is one line
 * tall and grows with what is written. Enter sends on the web (Shift+Enter is a new line); on a phone the Send button does.
 * A reply waits as a chip above the field, named for who it answers; its ✕, Esc or sending clears it, and if that message
 * is removed it says so and offers to send without it. The smiley at its right end opens all emoji (D-515), and a colon with two
 * letters offers those that fit. A blank message is never sent; the text clears only after Send is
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
  const smileFocus = useFocusRing('onLight');
  const { breakpoint } = useDisplay();
  const { preferences, update } = useDevicePreferences();
  const [focused, setFocused] = useState(false);
  const [picker, setPicker] = useState(false);
  const [told, setTold] = useState<{ readonly words: string; readonly count: number }>();
  // From the first moment in the box, so that a code that is typed fast finds its emoji.
  const list = useEmojiList(picker ? 'picker' : focused ? 'box' : undefined);
  const emojis = typeof list === 'object' ? list : undefined;
  const message = useMessageBox(value, onChange, (code) => emojis?.textOfCode(code));
  const { box, caret } = message;
  const [dismissed, setDismissed] = useState<string>();
  const [active, setActive] = useState(0);
  const menuId = useId();
  const queryKey = `${value}:${caret}`;
  const asks = focused && dismissed !== queryKey;
  const query = mentions === undefined ? undefined : mentionQuery(box, caret);
  const matches = mentions?.filter((option) => query !== undefined && optionMatches(option, query.query)) ?? [];
  const mentioning = asks && query !== undefined;
  const code = asks && !mentioning ? codeQuery(box, caret) : undefined;
  const offered = code === undefined ? [] : (emojis?.findEmoji(code.query, MOST_OFFERED) ?? []);
  const open = mentioning || offered.length > 0;
  const choices = mentioning ? matches.length : offered.length;
  const selected = mentions === undefined ? undefined : mentionedOption(value, mentions);
  const activeIndex = Math.min(active, Math.max(0, choices - 1));
  const canPick = mentioning
    ? matches[activeIndex] !== undefined && matches[activeIndex].disabled !== true
    : offered.length > 0;
  const activeId = mentioning ? matches[activeIndex]?.id : offered.length > 0 ? String(activeIndex) : undefined;

  const pick = (option: MentionOption) => {
    if (query === undefined || option.disabled === true) return;
    const next = insertMention(box, query, option.insert);
    if (!message.write(next.text, next.caret)) return;
    setDismissed(undefined);
    input.current?.focus();
  };
  /** A phone has the emoji where its keyboard was, so a pick there does not bring the keyboard back. */
  const sheet = Platform.OS !== 'web' || breakpoint === 'compact' || breakpoint === 'phone';
  const pickEmoji = (emoji: ListedEmoji, from?: number) => {
    const stays = picker && sheet;
    const text = emojis?.inTone(emoji, preferences.emojiTone) ?? emoji.text;
    const fits = message.insert(text, { ...(from === undefined ? {} : { from }), moveCursor: !stays });
    setTold({ words: fits ? `${emoji.name} added` : 'The message is full', count: (told?.count ?? 0) + 1 });
    if (!fits) return;
    lightTick();
    update({ lastEmoji: withLastEmoji(preferences.lastEmoji, emoji.text) });
    if (!stays) input.current?.focus();
  };
  const pickActive = () => {
    const option = matches[activeIndex];
    const emoji = offered[activeIndex];
    if (mentioning) {
      if (option !== undefined) pick(option);
    } else if (emoji !== undefined) pickEmoji(emoji, code?.start);
  };
  const whole = useRef<HostInstance>(null);
  const closePicker = useCallback((backToBox: boolean) => {
    setPicker(false);
    if (backToBox) input.current?.focus();
  }, []);
  useCloseOutside(whole, picker, closePicker);
  const text = value.trim();
  const send = () => {
    if (text === '') return;
    lightTick();
    setPicker(false);
    onSend(text);
  };
  const words = {
    fontFamily: boxFont(type.fontFamily),
    fontSize: type.fontSize,
    lineHeight: type.lineHeight,
    paddingLeft: spacing[4],
    paddingRight: BOX + 2,
    paddingVertical: 10,
  };
  const emojiPicker = (
    <EmojiPicker
      list={list}
      sheet={sheet}
      last={preferences.lastEmoji}
      tone={preferences.emojiTone}
      onTone={(emojiTone) => update({ emojiTone })}
      onPick={pickEmoji}
      onClose={() => closePicker(!sheet)}
    />
  );
  return (
    <View
      ref={whole}
      collapsable={false}
      style={[
        styles.box,
        { paddingHorizontal: sides },
        // The messages fade into this colour just above.
        sheet && picker ? { backgroundColor: theme.ground[2] } : null,
      ]}
      testID="composer"
    >
      <View style={styles.column}>
        {mentioning ? <MentionPicker id={menuId} options={matches} active={activeIndex} onPick={pick} /> : null}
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
                onPress={() => {
                  setPicker(false);
                  onPlus();
                }}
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
          <View style={styles.field}>
            <TextInput
              ref={input}
              accessibilityLabel={`Message ${name}`}
              placeholder={drawsHint ? undefined : `Message ${name}`}
              placeholderTextColor={theme.input.placeholder}
              value={box}
              onChangeText={(next) => {
                setActive(0);
                message.typed(next);
              }}
              selection={message.selection}
              onSelectionChange={(event) => {
                const next = event.nativeEvent.selection;
                message.moved(next);
                if (next.start !== next.end) setDismissed(`${value}:${next.end}`);
              }}
              aria-haspopup="menu"
              aria-autocomplete="list"
              aria-controls={open ? menuId : undefined}
              aria-activedescendant={open && activeId !== undefined ? `${menuId}-${activeId}` : undefined}
              multiline
              rows={1}
              maxLength={message.maxLength}
              allowFontScaling={false}
              onFocus={() => {
                setFocused(true);
                // The keyboard comes back to where the emoji were.
                if (sheet) setPicker(false);
              }}
              onBlur={() => setFocused(false)}
              onKeyPress={(event) => {
                const key = event.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                if (Platform.OS !== 'web' || stillComposing(key)) return;
                if (open && key.key === 'Enter' && key.shiftKey === true) {
                  setDismissed(queryKey);
                  return;
                }
                if (open && key.key === 'Tab' && (key.shiftKey === true || !canPick)) {
                  setDismissed(queryKey);
                  return;
                }
                if (open && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(key.key)) {
                  (event as unknown as { preventDefault?: () => void }).preventDefault?.();
                  if (key.key === 'Escape') setDismissed(queryKey);
                  else if (key.key === 'ArrowDown') setActive((activeIndex + 1) % Math.max(choices, 1));
                  else if (key.key === 'ArrowUp') setActive((activeIndex + choices - 1) % Math.max(choices, 1));
                  else pickActive();
                } else if (key.key === 'Escape' && picker) {
                  (event as unknown as { preventDefault?: () => void }).preventDefault?.();
                  setPicker(false);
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
                words,
                {
                  backgroundColor: theme.input.fill,
                  color: theme.input.text,
                  borderColor: focused ? theme.focus : theme.input.edge,
                },
              ]}
            />
            {drawsHint && box === '' ? (
              <View aria-hidden pointerEvents="none" style={styles.hint}>
                <Text
                  variant="bodyS"
                  color={theme.input.placeholder}
                  numberOfLines={1}
                  testID="composer-hint"
                  style={words}
                >
                  {`Message ${name}`}
                </Text>
              </View>
            ) : null}
            <BoxEmoji box={input} text={box} style={words} />
            <Pressable
              {...smileFocus.props}
              accessibilityRole="button"
              accessibilityLabel="Emoji"
              aria-haspopup="dialog"
              aria-expanded={picker}
              onPointerDown={(event) => {
                // The cursor stays in the box, unless a phone's keyboard has to make room.
                if (Platform.OS === 'web' && !sheet) event.preventDefault();
              }}
              onPress={() => {
                if (picker) closePicker(true);
                else {
                  if (sheet) input.current?.blur();
                  setPicker(true);
                }
              }}
              testID="composer-emoji"
              style={[styles.smile, smileFocus.style]}
            >
              <View style={[styles.face, picker ? styles.faceOn : null]}>
                <Icon name="smile" size={24} color={theme.input.text} />
              </View>
            </Pressable>
            {mentioning || offered.length === 0 ? null : (
              <View style={styles.over}>
                <EmojiSuggestions
                  id={menuId}
                  found={offered}
                  active={activeIndex}
                  onPick={(emoji) => pickEmoji(emoji, code?.start)}
                />
              </View>
            )}
            {sheet ? null : (
              <PopIn show={picker} style={[styles.over, styles.overRight]}>
                {emojiPicker}
              </PopIn>
            )}
          </View>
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
        {sheet ? (
          <SlideIn from="bottom" show={picker}>
            {emojiPicker}
          </SlideIn>
        ) : null}
        <ScreenReaderOnly>
          <View accessibilityLiveRegion="polite">
            {told === undefined ? null : (
              <Text key={told.count} variant="meta">
                {told.words}
              </Text>
            )}
          </View>
        </ScreenReaderOnly>
      </View>
    </View>
  );
}

/** Closes the emoji when somebody presses anywhere else, and with the Back button of a phone. */
function useCloseOutside(inside: RefObject<HostInstance | null>, open: boolean, close: (backToBox: boolean) => void) {
  useEffect(() => {
    if (!open) return undefined;
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        close(false);
        return true;
      });
      return () => back.remove();
    }
    const press = (event: PointerEvent) => {
      if ((inside.current as unknown as HTMLElement | null)?.contains(event.target as Node) !== true) close(false);
    };
    document.addEventListener('pointerdown', press, true);
    return () => document.removeEventListener('pointerdown', press, true);
  }, [inside, open, close]);
}

const styles = StyleSheet.create({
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
  field: { flex: 1, minWidth: 0 },
  input: { width: '100%', minHeight: BOX, maxHeight: 140, borderWidth: 2, borderRadius: 24 },
  /** Inside the edge of the box, where its words begin. */
  hint: { position: 'absolute', top: 2, left: 2, right: 2 },
  smile: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  face: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  faceOn: { backgroundColor: universe.paper2 },
  /** Over the box and the messages, not between them: nothing moves when it opens. */
  over: { position: 'absolute', left: 0, bottom: BOX + 10 },
  overRight: { left: 'auto', right: 0, transformOrigin: '92% 100%' },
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
