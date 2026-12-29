import { openedSample } from './opened-scroll.fixture';
import { reportTargetOf } from './report-target';

const paragraph = openedSample.document.paragraphs[1]!.id;

describe('what a report from a Scroll is about (report-target.ts)', () => {
  it('names the paragraph on screen, with the exact revision', () => {
    expect(reportTargetOf(openedSample, paragraph)).toEqual({
      kind: 'asset',
      assetId: openedSample.assetId,
      assetRevision: openedSample.assetRevision,
      title: openedSample.document.title,
      format: 'scroll',
      anchor: { kind: 'scroll', blockId: paragraph },
    });
  });

  it('names no place on the cover, where no paragraph is on screen', () => {
    expect(reportTargetOf(openedSample, undefined)).not.toHaveProperty('anchor');
  });

  it('names the Quick answer a report is about', () => {
    expect(reportTargetOf(openedSample, paragraph, 'answer-1')).toMatchObject({
      anchor: { kind: 'scroll', blockId: paragraph },
      quickAnswerId: 'answer-1',
    });
  });
});
