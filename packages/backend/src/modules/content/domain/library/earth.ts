import type { LibrarySystem, SystemRecipes } from './plan.js';

/** Earth and climate: the original three planets, now each with several explanations. */
export const earthSystem = {
  id: 'earth',
  meaning: 'Physical processes of Earth and its astronomical setting.',
  sceneFamily: 'terraced.v1',
  haze: 'amber',
  topics: [
    {
      id: 'earth.seasons',
      meaning: 'Seasonal changes caused by axial tilt and orbital geometry.',
      facets: [
        { id: 'earth.seasons.axial-tilt', meaning: 'Axial tilt changes solar angle and daylight through the year.' },
        {
          id: 'earth.seasons.hemispheres',
          meaning: 'Opposite hemispheres experience contrasting seasonal illumination.',
        },
        {
          id: 'earth.seasons.limits',
          meaning: 'Limits of simplified seasonal geometry, including the distance misconception.',
        },
        {
          id: 'earth.seasons.elsewhere',
          meaning: 'Other planets have seasons too, set by their own tilt and orbit.',
        },
      ],
    },
    {
      id: 'earth.tides',
      meaning: 'Ocean tides under differential gravitational forcing and local conditions.',
      sceneFamily: 'archipelago.v1',
      facets: [
        { id: 'earth.tides.forcing', meaning: 'Differential lunar and solar gravity contributes to tidal forcing.' },
        { id: 'earth.tides.alignment', meaning: 'Sun and Moon alignment changes the combined tidal forcing.' },
        { id: 'earth.tides.coasts', meaning: 'Coastlines and basin dynamics limit simple global tide predictions.' },
      ],
    },
    {
      id: 'earth.greenhouse-effect',
      meaning: 'Atmospheric absorption and emission in Earth radiation balance.',
      sceneFamily: 'ridged.v1',
      facets: [
        { id: 'earth.greenhouse-effect.radiation', meaning: 'Greenhouse gases absorb and emit infrared radiation.' },
        {
          id: 'earth.greenhouse-effect.balance',
          meaning: 'Surface temperature changes until incoming and outgoing energy balance.',
        },
        {
          id: 'earth.greenhouse-effect.limits',
          meaning: 'The blanket analogy has limits and gases do not create energy.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'earth';

export const earthRecipes = {
  seasons: {
    explanationUnitId: 'legacy-cutroom-seasons-v5',
    script: 'seasons-v5',
    assetId: 'af2628f1-98a7-4c39-9f81-628506d247a1',
    systemId: system,
    topicId: 'earth.seasons',
    facetId: 'earth.seasons.axial-tilt',
    supportingFacetId: 'earth.seasons.limits',
    brief:
      'Eratosthenes heard of a town where the Sun stands straight overhead at noon on one day of the year, and measured the Earth with a shadow. Show why the Sun climbs so high there on that day and not on others, and that it is not because the Earth is nearer to it.',
    pages: ['https://en.wikipedia.org/wiki/Eratosthenes', 'https://en.wikipedia.org/wiki/Season'],
  },
  'seasons-hemispheres': {
    explanationUnitId: 'earth-seasons-hemispheres-v1',
    assetId: '8a7d48fe-0397-4e00-91a8-b4700630880f',
    systemId: system,
    topicId: 'earth.seasons',
    facetId: 'earth.seasons.hemispheres',
    brief:
      'The crew of the Belgica, caught in the ice, were the first people to spend a winter in the Antarctic, and the Sun did not rise for weeks. Show why the Sun stays away from one end of the Earth while the other has summer.',
    pages: ['https://en.wikipedia.org/wiki/Belgian_Antarctic_Expedition', 'https://en.wikipedia.org/wiki/Polar_night'],
  },
  'seasons-limits': {
    explanationUnitId: 'earth-seasons-limits-v1',
    assetId: 'cde79338-06f9-4405-aa1c-1ccff9c51d4b',
    systemId: system,
    topicId: 'earth.seasons',
    facetId: 'earth.seasons.limits',
    brief:
      'In 1816 the Earth leaned toward the Sun as in every year, and in much of the world the summer did not come. Mary Shelley sat indoors by a lake in the rain and began Frankenstein. Show what stood between the Sun and the summer.',
    pages: ['https://en.wikipedia.org/wiki/Year_Without_a_Summer', 'https://en.wikipedia.org/wiki/Mary_Shelley'],
  },
  'seasons-elsewhere': {
    explanationUnitId: 'earth-seasons-elsewhere-v1',
    assetId: '226ced46-c82a-44a3-97ac-06d2d9369a30',
    systemId: system,
    topicId: 'earth.seasons',
    facetId: 'earth.seasons.elsewhere',
    brief:
      'William Herschel, a musician in Bath, found a planet from his garden and took it for a comet. That planet, Uranus, lies on its side. Show what that does to its summers and winters.',
    pages: ['https://en.wikipedia.org/wiki/William_Herschel', 'https://en.wikipedia.org/wiki/Uranus'],
  },
  tides: {
    explanationUnitId: 'legacy-cutroom-tides-v4',
    script: 'tides-v4',
    assetId: '8349204a-0c98-45d3-a354-6c73be4a86de',
    systemId: system,
    topicId: 'earth.tides',
    facetId: 'earth.tides.forcing',
    supportingFacetId: 'earth.tides.coasts',
    brief:
      'Arthur Doodson and the brass machine that worked out the tides for the landing in Normandy in 1944. Show how the machine adds up the tide, and why every coast needs numbers of its own.',
    pages: [
      'https://en.wikipedia.org/wiki/Arthur_Thomas_Doodson',
      'https://en.wikipedia.org/wiki/Tide-predicting_machine',
    ],
  },
  'tides-spring-neap': {
    explanationUnitId: 'earth-tides-spring-neap-v1',
    assetId: '058cb4e3-cb0d-4dc6-9dc6-fb75106e24e6',
    systemId: system,
    topicId: 'earth.tides',
    facetId: 'earth.tides.alignment',
    brief:
      'Spring tides, through the night a full moon wrecked Julius Caesar’s ships on the coast of Britain in 55 BC. Show why the tide is highest when the Moon is full.',
    pages: [
      'https://en.wikipedia.org/wiki/Caesar%27s_invasions_of_Britain',
      'https://oceanservice.noaa.gov/facts/springtide.html',
      'https://oceanservice.noaa.gov/facts/tides.html',
    ],
  },
  'tides-coasts': {
    explanationUnitId: 'earth-tides-coasts-v1',
    assetId: 'b364e1fe-fcfc-4c05-8faf-c1931fd64e34',
    systemId: system,
    topicId: 'earth.tides',
    facetId: 'earth.tides.coasts',
    brief:
      'Stephen Saxby warned the newspapers of a very high tide in October 1869, people laughed, and a storm met it in the Bay of Fundy, where the tides are among the highest in the world. Show why the water rises so high in that bay.',
    pages: ['https://en.wikipedia.org/wiki/1869_Saxby_Gale', 'https://en.wikipedia.org/wiki/Bay_of_Fundy'],
  },
  greenhouse: {
    explanationUnitId: 'legacy-cutroom-greenhouse',
    script: 'greenhouse',
    assetId: 'a73a7732-a154-4c10-aa6f-169fa10cd8aa',
    systemId: system,
    topicId: 'earth.greenhouse-effect',
    facetId: 'earth.greenhouse-effect.radiation',
    supportingFacetId: 'earth.greenhouse-effect.limits',
    brief:
      'Eunice Foote put glass cylinders of gas in the sun in the 1850s and saw which one grew hottest. Show what happened in the cylinders, and that the gas made no heat of its own: it kept what came from the Sun.',
    pages: ['https://en.wikipedia.org/wiki/Eunice_Newton_Foote'],
  },
  'greenhouse-radiation': {
    explanationUnitId: 'earth-greenhouse-radiation-paths-v1',
    assetId: '76b65d2e-991a-4be8-9d70-aab9f275396c',
    systemId: system,
    topicId: 'earth.greenhouse-effect',
    facetId: 'earth.greenhouse-effect.radiation',
    brief:
      'John Tyndall climbed glaciers in summer and in winter sent heat through gases in his laboratory in London, and found which of them hold it back. Show what happens to the heat on its way.',
    pages: ['https://en.wikipedia.org/wiki/John_Tyndall', 'https://en.wikipedia.org/wiki/Greenhouse_effect'],
  },
  'greenhouse-balance': {
    explanationUnitId: 'earth-greenhouse-system-balance-v1',
    assetId: '02a7bdec-4628-4360-8f59-de7b459b183d',
    systemId: system,
    topicId: 'earth.greenhouse-effect',
    facetId: 'earth.greenhouse-effect.balance',
    brief:
      'Charles Keeling measured the air on a volcano in Hawaii and saw it breathe in and out every year, a little higher each time.',
    pages: ['https://en.wikipedia.org/wiki/Charles_David_Keeling', 'https://en.wikipedia.org/wiki/Keeling_Curve'],
  },
  'greenhouse-limits': {
    explanationUnitId: 'earth-greenhouse-analogy-audit-v1',
    assetId: 'ff51d698-4d91-4ce9-b54a-4c88f0e9ef9d',
    systemId: system,
    topicId: 'earth.greenhouse-effect',
    facetId: 'earth.greenhouse-effect.limits',
    brief:
      'Horace-Bénédict de Saussure carried a box with glass lids up a mountain to see whether the Sun is weaker up there, and it was not. Half a century later Joseph Fourier thought of that box when he asked what keeps the Earth warm. Show what the glass does, and in what the air is not like a glass lid.',
    pages: [
      'https://en.wikipedia.org/wiki/Horace_B%C3%A9n%C3%A9dict_de_Saussure',
      'https://en.wikipedia.org/wiki/Joseph_Fourier',
      'https://en.wikipedia.org/wiki/Greenhouse_effect',
    ],
  },
} as const satisfies SystemRecipes<typeof earthSystem>;
