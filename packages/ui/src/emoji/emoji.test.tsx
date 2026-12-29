/// <reference types="node" />
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { DisplayProvider } from '../display/display';
import { Text } from '../text/text';
import { Emoji, EmojiContext, EmojiWords, partyPictures, type EmojiSetting } from '.';

const parrot = { text: ':party-parrot:', party: { code: 'party-parrot', name: 'party parrot' } };
/** Cuts at the one code and the one emoji that these tests use. */
const cut: EmojiSetting['cut'] = (text) =>
  text
    .split(/(:party-parrot:|🎉)/u)
    .filter((piece) => piece !== '')
    .map((piece) =>
      piece === ':party-parrot:' ? parrot : piece === '🎉' ? { text: piece, moving: '/1f389.bin' } : piece,
    );

const show = (children: ReactNode, { moving = true, reducedMotion = false } = {}) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>
      <EmojiContext value={{ cut, say: (text) => text, moving }}>{children}</EmojiContext>
    </DisplayProvider>,
  );
const line = (text: string) => (
  <Text variant="bubble" testID="line">
    <EmojiWords variant="bubble">{text}</EmojiWords>
  </Text>
);

test('a text without emoji stays one run of words', async () => {
  await show(line('Did you see it?'));
  expect(screen.getByTestId('line')).toHaveTextContent('Did you see it?');
  expect(screen.getByTestId('line').children).toEqual(['Did you see it?']);
});

test('a party emoji stands in the words as a picture with a name', async () => {
  await show(line('We did it :party-parrot: today'));
  expect(screen.getByLabelText('party parrot')).toBeOnTheScreen();
  expect(screen.getByLabelText('party parrot').props['source']).toEqual(partyPictures['party-parrot']?.moving);
  expect(screen.getByTestId('line')).toHaveTextContent(/^We did it\s+today$/u);
});

test('in a text with very many, the first thirty move and the rest are letters', async () => {
  await show(line('🎉'.repeat(200)));
  expect(screen.getByTestId('line').children.filter((child) => typeof child !== 'string')).toHaveLength(30);
  expect(screen.getByTestId('line')).toHaveTextContent(new RegExp('🎉{170}$', 'u'));
});

test.each([
  ['with the switch off', { moving: false }],
  ['with less motion', { reducedMotion: true }],
])('%s it shows its still picture, and other emoji are letters', async (_, setting) => {
  await show(line('We did it :party-parrot: 🎉'), setting);
  expect(screen.getByLabelText('party parrot').props['source']).toEqual(partyPictures['party-parrot']?.still);
  expect(screen.getByTestId('line')).toHaveTextContent(/🎉$/u);
});

test('a code that has no picture here shows nothing broken', async () => {
  await show(<Emoji look={{ text: ':newer:', party: { code: 'newer', name: 'newer' } }} size={26} />);
  expect(screen.queryByLabelText('newer')).toBeNull();
});

test('no two party pictures have one name on Android, which drops the ending and every sign in between', () => {
  const pictures = readdirSync(join(__dirname, '../../assets/emoji/party'));
  const names = pictures.map((file) => file.replace(/\.\w+$/, '').replace(/[^a-z0-9_]/g, ''));
  expect(pictures).toHaveLength(96);
  expect(names.filter((name, n) => names.indexOf(name) !== n)).toEqual([]);
});
