import { CATALOGUE_PICTURE_STYLE_TOPICS, pictureStyleOfTopic } from '@knowscroll/scroll-model';
import { describe, expect, it } from 'vitest';
import { LIBRARY_SYSTEMS } from './index.js';

/** The picture style of each topic lives in scroll-model (shared with the reader); this proves it names today's catalogue exactly. */
const catalogueTopics = LIBRARY_SYSTEMS.flatMap((system) => system.topics.map((topic) => topic.id));

describe('the picture style of each library topic', () => {
  it('names every topic of the library plan, and only those', () => {
    expect([...CATALOGUE_PICTURE_STYLE_TOPICS].sort()).toEqual([...catalogueTopics].sort());
    // 17 -> 20: the three Machine learning topics of #895 (D-481); 20 -> 24: four topics of #1065 (D-518).
    expect(catalogueTopics).toHaveLength(24);
  });

  it('gives every topic a style, and the topics of one system different ones', () => {
    for (const system of LIBRARY_SYSTEMS) {
      const styles = system.topics.map((topic) => pictureStyleOfTopic(topic.id));
      expect(styles, system.id).not.toContain(undefined);
      expect(new Set(styles).size, system.id).toBe(styles.length);
    }
  });
});
