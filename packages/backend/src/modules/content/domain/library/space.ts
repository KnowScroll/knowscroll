import type { LibrarySystem, SystemRecipes } from './plan.js';

/** Space: stars, other worlds and black holes, and how astronomers know about them. */
export const spaceSystem = {
  id: 'space',
  meaning: 'Stars, planets and black holes, and the methods astronomers use to study them.',
  sceneFamily: 'archipelago.v1',
  haze: 'violet',
  topics: [
    {
      id: 'space.stars',
      meaning: 'How stars shine, how their mass shapes their lives and how they are measured.',
      sceneFamily: 'terraced.v1',
      facets: [
        {
          id: 'space.stars.fusion',
          meaning: 'Fusion in the core powers a star while gas pressure balances gravity.',
        },
        { id: 'space.stars.lifecycle', meaning: 'A star’s mass sets how it ages and how it ends.' },
        {
          id: 'space.stars.measurement',
          meaning: 'Colour and brightness tell astronomers a star’s temperature, size and kind.',
        },
      ],
    },
    {
      id: 'space.exoplanets',
      meaning: 'Planets orbiting other stars, how they are found and what they are like.',
      facets: [
        {
          id: 'space.exoplanets.detection',
          meaning: 'Most exoplanets are found indirectly, through their effect on starlight.',
        },
        {
          id: 'space.exoplanets.habitability',
          meaning: 'Whether liquid water could exist on a planet depends on starlight and many other factors.',
        },
        {
          id: 'space.exoplanets.diversity',
          meaning: 'Worlds around other stars include kinds with no counterpart in the Solar System.',
        },
      ],
    },
    {
      id: 'space.black-holes',
      meaning: 'Regions where gravity is so strong that nothing, not even light, can return.',
      sceneFamily: 'ridged.v1',
      facets: [
        {
          id: 'space.black-holes.formation',
          meaning: 'Black holes form when massive stars collapse, and some grow far larger by other routes.',
        },
        {
          id: 'space.black-holes.horizon',
          meaning: 'The event horizon is the boundary beyond which nothing can escape.',
        },
        {
          id: 'space.black-holes.evidence',
          meaning: 'Black holes are known from their effects on stars, gas and spacetime, not by direct sight.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'space';

export const spaceRecipes = {
  'stars-fusion': {
    explanationUnitId: 'space-stars-fusion-v1',
    assetId: '637df7a3-e65d-4c94-8205-36e95818e7f8',
    systemId: system,
    topicId: 'space.stars',
    facetId: 'space.stars.fusion',
    brief:
      'What makes the stars shine, and the people who first worked it out. Show what happens in the middle of a star.',
    pages: ['https://en.wikipedia.org/wiki/Fritz_Houtermans', 'https://en.wikipedia.org/wiki/Hans_Bethe'],
  },
  'stars-lifecycle': {
    explanationUnitId: 'space-stars-lifecycle-v1',
    assetId: '62f0627c-4a90-4008-8cf2-cac958cbb226',
    systemId: system,
    topicId: 'space.stars',
    facetId: 'space.stars.lifecycle',
    brief:
      'Chandrasekhar worked out on a ship to England that a star can be too heavy to end quietly, and the most famous astronomer of the time laughed at it in public. Show what happens to a star that is too heavy.',
    pages: [
      'https://en.wikipedia.org/wiki/Subrahmanyan_Chandrasekhar',
      'https://en.wikipedia.org/wiki/Chandrasekhar_limit',
    ],
  },
  'stars-colour-brightness': {
    explanationUnitId: 'space-stars-colour-brightness-v1',
    assetId: 'c3942f38-34d4-4234-8803-9994433b2b68',
    systemId: system,
    topicId: 'space.stars',
    facetId: 'space.stars.measurement',
    brief:
      'Cecilia Payne read the light of the stars and found what they are made of, and was told that it could not be right.',
    pages: ['https://en.wikipedia.org/wiki/Cecilia_Payne-Gaposchkin'],
  },
  'exoplanet-transit': {
    explanationUnitId: 'space-exoplanets-transit-v1',
    assetId: 'f625ad99-e71c-4bc0-980e-4636455d8b02',
    systemId: system,
    topicId: 'space.exoplanets',
    facetId: 'space.exoplanets.detection',
    brief:
      'A star in Pegasus wobbled every four days, and two astronomers in Geneva found the first planet around a star like the Sun. Show how a planet makes its star wobble.',
    pages: ['https://en.wikipedia.org/wiki/51_Pegasi_b', 'https://en.wikipedia.org/wiki/Didier_Queloz'],
  },
  'exoplanet-habitable-zone': {
    explanationUnitId: 'space-exoplanets-habitable-zone-v1',
    assetId: '96737a4f-4cf8-453c-88eb-ddb450116111',
    systemId: system,
    topicId: 'space.exoplanets',
    facetId: 'space.exoplanets.habitability',
    brief: 'Gliese 581g, a planet announced as a good place for life, and then found not to be there.',
    pages: ['https://en.wikipedia.org/wiki/Gliese_581g', 'https://en.wikipedia.org/wiki/Gliese_581'],
  },
  'exoplanet-kinds': {
    explanationUnitId: 'space-exoplanets-kinds-v1',
    assetId: '1351c4b6-0388-46e0-9956-c9da2405f041',
    systemId: system,
    topicId: 'space.exoplanets',
    facetId: 'space.exoplanets.diversity',
    brief:
      'The first planets ever found outside the Solar System circle a dead star, and it was the ticking of the star that gave them away.',
    pages: ['https://en.wikipedia.org/wiki/PSR_B1257%2B12', 'https://en.wikipedia.org/wiki/Aleksander_Wolszczan'],
  },
  'black-hole-formation': {
    explanationUnitId: 'space-black-holes-formation-v1',
    assetId: 'e98ed4cd-e3fd-4463-acd7-7a68a16f2c82',
    systemId: system,
    topicId: 'space.black-holes',
    facetId: 'space.black-holes.formation',
    brief:
      'The Vela satellites watched for secret atom bomb tests and saw flashes that came from no place on Earth: the last light of stars that fall in on themselves. Show how such a star becomes a black hole.',
    pages: ['https://en.wikipedia.org/wiki/Vela_(satellite)', 'https://en.wikipedia.org/wiki/Gamma-ray_burst'],
  },
  'black-hole-horizon': {
    explanationUnitId: 'space-black-holes-horizon-v1',
    assetId: 'f1b42f11-432b-4533-ad08-bba27304d457',
    systemId: system,
    topicId: 'space.black-holes',
    facetId: 'space.black-holes.horizon',
    brief:
      'Karl Schwarzschild solved Einstein’s new equations while he served in the First World War, and in his answer stood a line around a star that nothing can come back over. Show what that line is.',
    pages: ['https://en.wikipedia.org/wiki/Karl_Schwarzschild', 'https://en.wikipedia.org/wiki/Schwarzschild_radius'],
  },
  'black-hole-evidence': {
    explanationUnitId: 'space-black-holes-evidence-v1',
    assetId: 'ae9f0a1f-da32-41c5-a92b-63af00633461',
    systemId: system,
    topicId: 'space.black-holes',
    facetId: 'space.black-holes.evidence',
    brief:
      'Stephen Hawking bet Kip Thorne that Cygnus X-1 was no black hole, and lost. Show what gave the black hole away.',
    pages: ['https://en.wikipedia.org/wiki/Cygnus_X-1'],
  },
} as const satisfies SystemRecipes<typeof spaceSystem>;
