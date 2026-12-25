import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { RoomMention } from '@knowscroll/contracts';
import { personColourOf, universe, youColour } from '@knowscroll/design-tokens';
import { mentionedWords } from './mention-words';

const ravi = { personId: 'person-ravi', displayName: 'Ravi Menon', handle: 'ravi' };
const mention = { kind: 'person', start: 0, length: 5, person: ravi } as unknown as RoomMention;

const chip = async (context: { onOwnBubble: boolean; ownPersonId: string | undefined }) => {
  await render(<Text>{mentionedWords('@ravi look', [mention], context)}</Text>);
  return screen.getByLabelText('mentions Ravi Menon');
};

describe('a mention in a message', () => {
  it('of a friend is a chip in their face colour, in ink words', async () => {
    expect(await chip({ onOwnBubble: false, ownPersonId: 'me' })).toHaveStyle({
      backgroundColor: personColourOf(ravi.personId).face,
      color: universe.ink,
    });
  });

  it('keeps that colour on your own cobalt bubble', async () => {
    expect(await chip({ onOwnBubble: true, ownPersonId: 'me' })).toHaveStyle({
      backgroundColor: personColourOf(ravi.personId).face,
    });
  });

  it('of you is solid yellow', async () => {
    expect(await chip({ onOwnBubble: false, ownPersonId: ravi.personId })).toHaveStyle({
      backgroundColor: youColour.face,
      color: universe.ink,
    });
  });
});
