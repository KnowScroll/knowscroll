import type { PictureOfKind } from '@knowscroll/scroll-model';
import { installSvgMeasure } from '../../../../test-support/svg-measure';
import { pictureStyleOf } from '../styles';
import { drawChart } from './chart';

installSvgMeasure();

const NS = 'http://www.w3.org/2000/svg';
type ChartPicture = PictureOfKind<'chart'>;

function chartOf(values: ChartPicture['values']): ChartPicture {
  return {
    id: 'c',
    kind: 'chart',
    form: 'bars',
    unit: 'deaths',
    values,
    points: [
      { id: 'c1', label: 'Mon', value: '8' },
      { id: 'c2', label: 'Tue', value: '56' },
      { id: 'c3', label: 'Wed', value: '143' },
    ],
  } as ChartPicture;
}

function wordsOnPlate(values: ChartPicture['values']): string[] {
  const style = pictureStyleOf('ink');
  if (style === null) throw new Error('ink is not ported');
  const svg = document.createElementNS(NS, 'svg');
  drawChart(svg, chartOf(values), [{}], { style, dark: false, seed: 'c', textScale: 1 });
  return [...svg.querySelectorAll('text')].map((text) => text.textContent ?? '');
}

describe('the unit of a chart', () => {
  it('is written at the top when the values are shown', () => {
    expect(wordsOnPlate('shown').join(' | ')).toContain('in deaths');
  });

  it('is not written when the values are hidden: it would label numbers the reader cannot see', () => {
    const words = wordsOnPlate('hidden');
    expect(words.join(' | ')).not.toContain('deaths');
    expect(words.join(' | ')).not.toMatch(/\b(8|56|143)\b/u);
  });
});
