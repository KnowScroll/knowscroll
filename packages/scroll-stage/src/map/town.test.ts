import { pictureAt, prepareStaging, Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { isDry } from './land.js';

describe('a port at the coast', () => {
  it.each([
    ['coast-north', 'north-west'],
    ['coast-south', 'south'],
    ['coast-south', 'south-west'],
    ['coast-south', 'south-east'],
    ['coast-north', 'north-east'],
    ['coast-west', 'west'],
    ['coast-east', 'north-east'],
  ] as const)('stands dry with its ships in the water: %s, %s', (land, where) => {
    // In a second map it is not what the story is about, so it is drawn smaller.
    for (const thread of ['port', 'town']) {
      const staging = Staging.parse({
        language: 'stage-language.v1',
        thread,
        drawings: [],
        stages: [
          {
            kind: 'map',
            land,
            light: 'day',
            places: {
              port: { name: 'Alexandria', where, as: 'port' },
              town: { name: 'Syene', where: 'middle', as: 'town' },
            },
            beats: [{ p: 'p1', show: ['port', 'town'] }],
          },
        ],
      });
      const { under } = pictureAt(prepareStaging(staging), 1);
      const port = under.kind === 'map' ? under.places.find(({ id }) => id === 'port') : undefined;
      if (port === undefined) throw new Error('no port on the map');
      expect(isDry(land, port)).toBe(true);
      expect(port.ships).toHaveLength(3);
      for (const { x, y } of port.ships)
        expect(isDry(land, { x: port.x + x * port.scale, y: port.y + y * port.scale })).toBe(false);
    }
  });
});
