import { describe, expect, it } from 'vitest';
import {
  CATALOGUE_PICTURE_STYLE_TOPICS,
  PICTURE_STYLE_IDS,
  pictureStyleOfTopic,
  pictureStylesSuiting,
  type PictureStyleId,
} from './picture-styles.js';

const systemOf = (topicId: string): string => topicId.slice(0, topicId.indexOf('.'));
const styleOf = (topicId: string): PictureStyleId => {
  const style = pictureStyleOfTopic(topicId);
  if (style === undefined) throw new Error(`no style for ${topicId}`);
  return style;
};

describe('picture styles', () => {
  it('names the nine styles the owner chose, in order', () => {
    expect(PICTURE_STYLE_IDS).toEqual([
      'ink',
      'sketch',
      'blueprint',
      'chalk',
      'riso',
      'engraving',
      'cutout',
      'notebook',
      'mix',
    ]);
  });

  it('gives no style to no topic', () => {
    expect(pictureStyleOfTopic(undefined)).toBeUndefined();
  });

  it('fixes the style of each of the twenty-four catalogue topics', () => {
    // 17 -> 20: the three Machine learning topics of #895 (D-481); 20 -> 24: History's True stories and the three How things work topics (#1065, D-518).
    expect(CATALOGUE_PICTURE_STYLE_TOPICS).toHaveLength(24);
    expect(Object.fromEntries(CATALOGUE_PICTURE_STYLE_TOPICS.map((topic) => [topic, styleOf(topic)]))).toEqual({
      'earth.seasons': 'notebook',
      'earth.tides': 'cutout',
      'earth.greenhouse-effect': 'engraving',
      'space.stars': 'engraving',
      'space.exoplanets': 'mix',
      'space.black-holes': 'chalk',
      'machine-learning.attention': 'ink',
      'machine-learning.transformers': 'blueprint',
      'machine-learning.training': 'chalk',
      'machine-learning.efficiency': 'sketch',
      'machine-learning.recommender-systems': 'riso',
      'machine-learning.reinforcement-learning': 'cutout',
      'machine-learning.model-evaluation': 'notebook',
      'human-body.heart-and-blood': 'notebook',
      'human-body.nervous-system': 'sketch',
      'human-body.immune-system': 'cutout',
      'computing.web-requests': 'riso',
      'computing.browsers': 'blueprint',
      'computing.algorithms': 'mix',
      'history.industrial-revolution': 'riso',
      'history.true-stories': 'ink',
      'how-things-work.everyday-mechanisms': 'blueprint',
      'how-things-work.forces-at-work': 'chalk',
      'how-things-work.shapes-and-distances': 'sketch',
    });
  });

  it('gives the topics of one system different styles, and uses no style more than three times', () => {
    const bySystem = new Map<string, PictureStyleId[]>();
    const uses = new Map<PictureStyleId, number>();
    for (const topic of CATALOGUE_PICTURE_STYLE_TOPICS) {
      const style = styleOf(topic);
      bySystem.set(systemOf(topic), [...(bySystem.get(systemOf(topic)) ?? []), style]);
      uses.set(style, (uses.get(style) ?? 0) + 1);
    }
    for (const styles of bySystem.values()) expect(new Set(styles).size).toBe(styles.length);
    // Twice -> three times: twenty topics cannot fit nine styles at two each (18), and the new Machine learning topics could only take styles its first four did not use (D-481).
    for (const count of uses.values()) expect(count).toBeLessThanOrEqual(3);
  });

  it('lists the styles that suit each system, and all nine for any other', () => {
    expect(pictureStylesSuiting('earth.volcanoes')).toEqual(['notebook', 'cutout', 'engraving']);
    expect(pictureStylesSuiting('space.comets')).toEqual(['chalk', 'blueprint', 'engraving', 'notebook']);
    expect(pictureStylesSuiting('machine-learning.agents')).toEqual(['ink', 'sketch', 'blueprint', 'chalk']);
    expect(pictureStylesSuiting('human-body.digestion')).toEqual(['sketch', 'cutout', 'engraving', 'notebook']);
    expect(pictureStylesSuiting('computing.databases')).toEqual(['blueprint', 'riso']);
    expect(pictureStylesSuiting('history.printing')).toEqual(['ink', 'riso', 'engraving', 'notebook']);
    expect(pictureStylesSuiting('how-things-work.levers')).toEqual(['blueprint', 'chalk', 'sketch', 'ink']);
    expect(pictureStylesSuiting('music.rhythm')).toEqual(PICTURE_STYLE_IDS);
    expect(pictureStylesSuiting('constructor.x')).toEqual(PICTURE_STYLE_IDS);
    expect(pictureStylesSuiting('nodot')).toEqual(PICTURE_STYLE_IDS);
  });

  it('gives a topic added later a stable style that suits its system', () => {
    const grown = [
      'earth.volcanoes',
      'earth.rivers',
      'space.comets',
      'space.galaxies',
      'machine-learning.agents',
      'machine-learning.retrieval',
      'human-body.digestion',
      'human-body.sleep',
      'computing.databases',
      'computing.networks',
      'history.printing',
      'history.railways',
      'how-things-work.levers',
      'music.rhythm',
      'chemistry.bonds',
    ];
    for (const topic of grown) {
      const style = styleOf(topic);
      expect(styleOf(topic)).toBe(style);
      expect(pictureStylesSuiting(topic)).toContain(style);
    }
  });

  it('picks by the FNV-1a hash of the id, so the choice is the same on every machine', () => {
    // Values from an independent FNV-1a computation; a change in the hash or the suit lists would move a Scroll's look.
    expect(styleOf('earth.volcanoes')).toBe('cutout');
    expect(styleOf('computing.databases')).toBe('riso');
    expect(styleOf('music.rhythm')).toBe('mix');
  });

  it('spreads grown topics over the styles that suit a system', () => {
    const seen = new Set(Array.from({ length: 200 }, (_, index) => styleOf(`computing.topic-${index}`)));
    expect(seen).toEqual(new Set(['blueprint', 'riso']));
  });
});
