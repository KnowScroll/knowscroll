import type { LibrarySystem, SystemRecipes } from './plan.js';

/**
 * How things work (#1065, D-518): everyday machines, structures and measurements, explained step by step. It names no
 * `sceneFamily` and no `haze`, so both are assigned from its id when the catalogue imports it (D-419).
 * Recipes name no figure a research page does not state.
 */
export const howThingsWorkSystem = {
  id: 'how-things-work',
  meaning: 'How everyday machines, structures and measurements work, step by step.',
  topics: [
    {
      id: 'how-things-work.everyday-mechanisms',
      meaning: 'Small machines in daily life, and the one trick inside each that makes it work.',
      facets: [
        {
          id: 'how-things-work.everyday-mechanisms.soap-pump',
          meaning: 'A pump bottle lifts liquid up a tube and a one-way valve stops it running back.',
        },
        {
          id: 'how-things-work.everyday-mechanisms.retractable-pen',
          meaning: 'A click pen uses cams and a spring to hold its tip in or out.',
        },
        {
          id: 'how-things-work.everyday-mechanisms.lockstitch',
          meaning: 'A sewing machine joins an upper and a lower thread inside the cloth.',
        },
        {
          id: 'how-things-work.everyday-mechanisms.pumped-storage',
          meaning: 'A power station stores spare electricity by lifting water and gets it back by letting it fall.',
        },
      ],
    },
    {
      id: 'how-things-work.forces-at-work',
      meaning: 'Everyday things that stay up, float, feel heavy or slide, explained by the forces on them.',
      facets: [
        {
          id: 'how-things-work.forces-at-work.arches',
          meaning: 'A curved row of blocks carries a load by pressing together, and needs a frame while it is built.',
        },
        {
          id: 'how-things-work.forces-at-work.apparent-weight',
          meaning: 'What a scale shows can change while gravity on you stays the same.',
        },
        {
          id: 'how-things-work.forces-at-work.floating-ice',
          meaning: 'Ice floats because it is less dense than water, which sets how much of it is hidden.',
        },
        {
          id: 'how-things-work.forces-at-work.angle-of-repose',
          meaning: 'A pile of loose grains can be only so steep before it slides.',
        },
      ],
    },
    {
      id: 'how-things-work.shapes-and-distances',
      meaning: 'How shapes, angles and measured distances describe the world.',
      facets: [
        {
          id: 'how-things-work.shapes-and-distances.regular-polygons',
          meaning: 'Equal sides and equal angles, and what happens as the number of sides grows.',
        },
        {
          id: 'how-things-work.shapes-and-distances.longitude',
          meaning: 'Lines of longitude are angles around the Earth, and they are tied to the time of day.',
        },
        {
          id: 'how-things-work.shapes-and-distances.earth-moon-distance',
          meaning: 'How far the Moon is, how that is measured, and that it changes.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'how-things-work';

export const howThingsWorkRecipes = {
  'soap-pump': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-soap-pump-v1',
    assetId: 'f643e2d4-57eb-4952-8c84-cf168d3fcb81',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.soap-pump',
    brief:
      'Robert Taylor put soap in a bottle with a pump, and bought up every pump there was so that nobody could copy him. Show how the pump lifts the soap.',
    pages: [
      'https://en.wikipedia.org/wiki/Robert_R._Taylor',
      'https://en.wikipedia.org/wiki/Softsoap',
      'https://en.wikipedia.org/wiki/Soap_dispenser',
    ],
  },
  'retractable-pen': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-retractable-pen-v1',
    assetId: 'a27e2c7c-d358-4c20-98e2-fc6764c3c38b',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.retractable-pen',
    brief:
      'László Bíró saw that the ink of newspapers dries at once, and wanted a pen that writes with it. Show what the ball in the tip does.',
    pages: [
      'https://en.wikipedia.org/wiki/L%C3%A1szl%C3%B3_B%C3%ADr%C3%B3',
      'https://en.wikipedia.org/wiki/Ballpoint_pen',
    ],
  },
  lockstitch: {
    explanationUnitId: 'how-things-work-everyday-mechanisms-lockstitch-v1',
    assetId: 'c20f6de2-47db-4c13-b8b7-d2eb4369a920',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.lockstitch',
    brief:
      'The lockstitch: how a sewing machine ties two threads together with a needle that never lets go, and the people who fought over it. Show how the stitch is made.',
    pages: [
      'https://en.wikipedia.org/wiki/Lockstitch',
      'https://en.wikipedia.org/wiki/Walter_Hunt_(inventor)',
      'https://en.wikipedia.org/wiki/Elias_Howe',
      'https://en.wikipedia.org/wiki/Isaac_Singer',
    ],
  },
  'pumped-storage': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-pumped-storage-v1',
    assetId: '62e98078-19d8-48ae-b30b-437af4db08a0',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.pumped-storage',
    brief:
      'When a big match ends in Britain, a million kettles go on at once, and a mountain in Wales is kept ready for that minute. Show what happens inside the mountain.',
    pages: ['https://en.wikipedia.org/wiki/TV_pickup', 'https://en.wikipedia.org/wiki/Dinorwig_Power_Station'],
  },
  arches: {
    explanationUnitId: 'how-things-work-forces-at-work-arches-v1',
    assetId: '388e9e9a-13e2-42cb-a6f3-23bee0c8201e',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.arches',
    brief:
      'William Edwards built a bridge over the Taff at Pontypridd, and it fell, and fell again, until he left holes in it. Show why the holes kept it up.',
    pages: [
      'https://en.wikipedia.org/wiki/Old_Bridge,_Pontypridd',
      'https://en.wikipedia.org/wiki/William_Edwards_(architect)',
    ],
  },
  'apparent-weight': {
    explanationUnitId: 'how-things-work-forces-at-work-apparent-weight-v1',
    assetId: 'adbb545d-f383-45f1-9458-8e3bd86c16fc',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.apparent-weight',
    brief:
      'The aeroplane they call the Vomit Comet, in which people float for less than half a minute at a time. Show why they float.',
    pages: ['https://en.wikipedia.org/wiki/Reduced-gravity_aircraft'],
  },
  'floating-ice': {
    explanationUnitId: 'how-things-work-forces-at-work-floating-ice-v1',
    assetId: '966bdd53-2bcc-4e45-b5b1-ef48d0970a91',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.floating-ice',
    brief:
      'Geoffrey Pyke wanted to win the war with a ship of ice, and a small one was built on a lake in Canada. Show why ice floats and what the wood pulp does.',
    pages: ['https://en.wikipedia.org/wiki/Project_Habakkuk'],
  },
  'angle-of-repose': {
    explanationUnitId: 'how-things-work-forces-at-work-angle-of-repose-v1',
    assetId: '5a7811d0-4a12-447c-9d0d-0ac866213e9f',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.angle-of-repose',
    brief:
      'The antlion digs a hole in the sand, just as steep as sand can stand, and waits at the bottom. Show why the ant slides.',
    pages: ['https://en.wikipedia.org/wiki/Antlion'],
  },
  'regular-polygons': {
    explanationUnitId: 'how-things-work-shapes-and-distances-regular-polygons-v1',
    assetId: 'b606561e-21bb-42eb-aee8-779a065c3cc0',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.regular-polygons',
    brief:
      'Gauss was not yet twenty when he drew a shape with seventeen equal sides, which nobody had managed in two thousand years.',
    pages: ['https://en.wikipedia.org/wiki/Carl_Friedrich_Gauss', 'https://en.wikipedia.org/wiki/Heptadecagon'],
  },
  longitude: {
    explanationUnitId: 'how-things-work-shapes-and-distances-longitude-v1',
    assetId: '9106ffbd-9056-4981-a933-2f83d15ddd2c',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.longitude',
    brief: 'John Harrison, a carpenter, and the clock that could find a ship at sea. Show how his clock kept time.',
    pages: ['https://en.wikipedia.org/wiki/John_Harrison', 'https://en.wikipedia.org/wiki/Marine_chronometer'],
  },
  'earth-moon-distance': {
    explanationUnitId: 'how-things-work-shapes-and-distances-earth-moon-distance-v1',
    assetId: '88f23efb-3312-4d04-8f9f-34ae6cd0b989',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.earth-moon-distance',
    brief:
      'A Soviet rover was lost on the Moon for almost forty years, until somebody shone a laser at the right spot and it answered. Show how light measures the way to the Moon.',
    pages: [
      'https://en.wikipedia.org/wiki/Lunokhod_1',
      'https://en.wikipedia.org/wiki/Lunar_Laser_Ranging_experiments',
    ],
  },
} as const satisfies SystemRecipes<typeof howThingsWorkSystem>;
