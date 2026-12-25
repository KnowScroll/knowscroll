import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { OutgoingMessage, QuoteView } from '@knowscroll/client-core';
import { talkThemes, type TalkThemeName } from '@knowscroll/design-tokens';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { EndedNote, OutgoingBubble } from './message-views';

type Colour = readonly [number, number, number];
const rgb = (hex: string): Colour => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return [red, green, blue];
};
const luminance = (colour: Colour): number => {
  const [red = 0, green = 0, blue = 0] = colour.map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (first: Colour, second: Colour): number => {
  const [light = 0, dark = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};
/** A colour as it looks when its layer is partly see-through over a ground. */
const over = (colour: Colour, ground: Colour, opacity: number): Colour => [
  colour[0] * opacity + ground[0] * (1 - opacity),
  colour[1] * opacity + ground[1] * (1 - opacity),
  colour[2] * opacity + ground[2] * (1 - opacity),
];

const sending = (status: OutgoingMessage['status']): OutgoingMessage => ({
  commandId: 'one',
  status,
  body: { kind: 'text', text: 'the sun does a third' },
});
const bubble = (status: OutgoingMessage['status'], theme: TalkThemeName = 'sky') => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <TalkThemeProvider name={theme}>
      <OutgoingBubble
        entry={sending(status)}
        answered={undefined}
        onRetry={jest.fn()}
        onDismiss={jest.fn()}
        onSendWithoutQuote={jest.fn()}
      />
    </TalkThemeProvider>
  </DisplayProvider>
);

describe('a message on its way', () => {
  for (const name of ['sky', 'daylight'] as const)
    it(`can be read while it waits, on every part of the ${name} ground`, async () => {
      await render(bubble('waiting', name));
      const { opacity = 1 } = StyleSheet.flatten(screen.getByTestId('outgoing-words').props.style as object) as {
        opacity?: number;
      };
      const { bubbleOwn, ground } = talkThemes[name];
      expect(opacity).toBeLessThan(1);
      for (const part of ground) {
        const words = over(rgb(bubbleOwn.text), rgb(part), opacity);
        expect(contrast(words, over(rgb(bubbleOwn.fill), rgb(part), opacity))).toBeGreaterThanOrEqual(4.5);
      }
    });

  it('says how it goes in one place that stays, so a screen reader hears each change', async () => {
    await render(bubble('sending'));
    const place = () => screen.getByTestId('outgoing-word');
    expect(place()).toHaveProp('accessibilityLiveRegion', 'polite');
    await screen.rerender(bubble('waiting'));
    expect(place()).toHaveTextContent('Waiting to send');
    await screen.rerender(bubble('unconfirmed'));
    expect(place()).toHaveTextContent(/Didn’t send\./);
  });

  it('can go without its quote when it can’t be a reply any more, and says why', async () => {
    const without = jest.fn();
    const refused = (answered: Partial<QuoteView>) => (
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <TalkThemeProvider name="sky">
          <OutgoingBubble
            entry={{ ...sending('not_sent'), replyTo: 'asked' }}
            answered={{ messageId: 'asked', sequence: 1, author: undefined, preview: '', ...answered }}
            onRetry={jest.fn()}
            onDismiss={jest.fn()}
            onSendWithoutQuote={without}
          />
        </TalkThemeProvider>
      </DisplayProvider>
    );
    await render(refused({}));
    expect(screen.getByTestId('outgoing-word')).toHaveTextContent(/The message you answered was removed\./u);
    await screen.rerender(refused({ blocked: true }));
    expect(screen.getByTestId('outgoing-word')).toHaveTextContent(/You blocked the person you answered\./u);
    await fireEvent.press(screen.getByRole('button', { name: 'Send without it' }));
    expect(without).toHaveBeenCalledTimes(1);
  });
});

describe('the note under a chat that has ended', () => {
  const note = (words: string | undefined) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <EndedNote>{words}</EndedNote>
    </DisplayProvider>
  );
  it('has its place before the chat ends, so a screen reader hears it arrive', async () => {
    await render(note(undefined));
    const place = screen.getByTestId('ended-place');
    expect(place).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(place).toBeEmptyElement();
    await screen.rerender(note('Ravi left this chat.'));
    expect(screen.getByTestId('ended-place')).toHaveTextContent('Ravi left this chat.');
  });
});
