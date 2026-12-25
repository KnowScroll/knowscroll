import type { ConversationContentProjection, ConversationMessage } from '@knowscroll/contracts';
import { rootOfCard, sharedRoots } from './thread-roots';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const metadata = (title: string) => ({ kind: 'scroll' as const, title, summary: '', language: 'en' });
const available = (asset: number, title: string): ConversationContentProjection => ({
  status: 'available',
  target: { assetId: id(asset), assetRevision: 1 },
  metadata: metadata(title),
});
const card = (content: ConversationContentProjection) =>
  ({ status: 'available', body: { kind: 'content', content } }) as ConversationMessage;
const words = { status: 'available', body: { kind: 'text', text: 'hello' } } as ConversationMessage;

describe('what a thread of this chat can be about', () => {
  it('is each Reel and Scroll shared in it once, the newest first', () => {
    const messages = [card(available(1, 'Tides')), words, card(available(2, 'Moon')), card(available(1, 'Tides'))];
    expect(sharedRoots(messages).map((root) => root.metadata.title)).toEqual(['Tides', 'Moon']);
  });

  it('is the updated one where a Scroll was corrected, and leaves out what was withdrawn', () => {
    const corrected = {
      status: 'corrected',
      target: { assetId: id(1), assetRevision: 1 },
      current: { assetId: id(1), assetRevision: 2, metadata: metadata('Tides, corrected') },
    } as ConversationContentProjection;
    const gone = {
      status: 'unavailable',
      target: { assetId: id(3), assetRevision: 1 },
    } as ConversationContentProjection;
    expect(rootOfCard(corrected)).toEqual({
      target: { assetId: id(1), assetRevision: 2 },
      metadata: metadata('Tides, corrected'),
    });
    expect(sharedRoots([card(gone), card(corrected)])).toHaveLength(1);
    expect(sharedRoots([words])).toEqual([]);
  });
});
