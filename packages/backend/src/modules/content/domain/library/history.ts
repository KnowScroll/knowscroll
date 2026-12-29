import type { LibrarySystem, SystemRecipes } from './plan.js';

/**
 * History: the Industrial Revolution, told as a mix of agreed facts and live debate, and True stories (#1065, D-518), four events told
 * from what is documented. Recipes name no dates or statistics unless the research pages support them.
 */
export const historySystem = {
  id: 'history',
  meaning: 'How past events and ideas shaped the world, told with their uncertainties.',
  sceneFamily: 'ridged.v1',
  haze: 'pink',
  topics: [
    {
      id: 'history.industrial-revolution',
      meaning: 'The shift from hand tools and farms to machines and factories, beginning in Britain.',
      facets: [
        {
          id: 'history.industrial-revolution.causes',
          meaning: 'Why industrialisation began where and when it did, and which causes historians weigh.',
        },
        {
          id: 'history.industrial-revolution.technology',
          meaning: 'New machines and power sources changed how goods were made.',
        },
        {
          id: 'history.industrial-revolution.consequences',
          meaning: 'Industrialisation changed where people lived and how they worked.',
        },
        {
          id: 'history.industrial-revolution.interpretation',
          meaning: 'Historians disagree about why and when Western Europe pulled ahead.',
        },
      ],
    },
    {
      id: 'history.true-stories',
      meaning: 'Real events told in order from what is documented, with what is not known said plainly.',
      facets: [
        {
          id: 'history.true-stories.dissolution-1905',
          meaning: 'Norway and Sweden ended their union in 1905 by talks, not war.',
        },
        {
          id: 'history.true-stories.flannan-isles',
          meaning: 'Three lighthouse keepers vanished in 1900, and what is documented about it.',
        },
        {
          id: 'history.true-stories.red-paperclip',
          meaning: 'A blogger traded one red paperclip up to a house in fourteen swaps.',
        },
        {
          id: 'history.true-stories.million-dollar-homepage',
          meaning: 'Alex Tew, a student, sold a million pixels of one web page to pay for university.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'history';

export const historyRecipes = {
  'industrial-causes': {
    explanationUnitId: 'history-industrial-revolution-causes-v1',
    assetId: '9b82e818-5e5e-41c9-9a61-db8d78442de7',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.causes',
    brief:
      'Abraham Darby made cooking pots, and to make them cheaply he learned to melt iron without wood. Show what happens in his furnace.',
    pages: ['https://en.wikipedia.org/wiki/Abraham_Darby_I', 'https://en.wikipedia.org/wiki/Coalbrookdale'],
  },
  'steam-power': {
    explanationUnitId: 'history-industrial-revolution-steam-v1',
    assetId: '76be558c-8736-4a27-a38a-e41a8929be55',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.technology',
    brief:
      'James Watt, a broken model of a Newcomen engine, and the separate condenser. Show what happens inside the engine.',
    pages: [
      'https://en.wikipedia.org/wiki/Watt_steam_engine',
      'https://en.wikipedia.org/wiki/James_Watt',
      'https://en.wikipedia.org/wiki/Newcomen_atmospheric_engine',
    ],
  },
  'factory-system': {
    explanationUnitId: 'history-industrial-revolution-factory-v1',
    assetId: '0c45799b-08a8-43e7-b90d-d84c4f8398b7',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.technology',
    brief:
      'Samuel Slater left England with the plans of its cotton mills in his head, because the law would not let them out on paper.',
    pages: ['https://en.wikipedia.org/wiki/Samuel_Slater'],
  },
  'industrial-towns': {
    explanationUnitId: 'history-industrial-revolution-towns-v1',
    assetId: 'efc43005-b9cc-4035-b30b-b95fd4f05782',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.consequences',
    brief: 'Manchester, from one cotton mill to the town they called Cottonopolis.',
    pages: ['https://en.wikipedia.org/wiki/Cottonopolis', 'https://en.wikipedia.org/wiki/History_of_Manchester'],
  },
  'industrial-debate': {
    explanationUnitId: 'history-industrial-revolution-debate-v1',
    assetId: '547d4699-c765-4626-8099-3694135ca438',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.interpretation',
    brief:
      'Lord Macartney brought the Emperor of China the best machines of Britain in 1793, and was told that China had no need of them.',
    pages: ['https://en.wikipedia.org/wiki/Macartney_Embassy'],
  },
  'dissolution-1905': {
    explanationUnitId: 'history-true-stories-dissolution-1905-v1',
    assetId: '7731990a-f2ae-4f87-bcd7-f72a9d151b26',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.dissolution-1905',
    brief: 'How Norway left its union with Sweden in 1905 without a war, and got a king of its own.',
    pages: [
      'https://en.wikipedia.org/wiki/Dissolution_of_the_union_between_Norway_and_Sweden',
      'https://en.wikipedia.org/wiki/Haakon_VII',
      'https://en.wikipedia.org/wiki/1905_Norwegian_union_dissolution_referendum',
    ],
  },
  'flannan-isles': {
    explanationUnitId: 'history-true-stories-flannan-isles-v1',
    assetId: '6cd4b973-bfae-49db-87b5-75fea8d30203',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.flannan-isles',
    brief:
      'The three keepers of the Flannan Isles lighthouse who disappeared in December 1900, told only from what is documented. Nobody knows what happened to them: the superintendent’s view is his own view. No ghosts, no invented log book entries.',
    pages: ['https://en.wikipedia.org/wiki/Flannan_Isles_Lighthouse', 'https://en.wikipedia.org/wiki/Flannan_Isles'],
  },
  'red-paperclip': {
    explanationUnitId: 'history-true-stories-red-paperclip-v1',
    assetId: '250f8a36-dd15-4717-b74b-7884af230472',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.red-paperclip',
    brief: 'Kyle MacDonald traded one red paper clip, swap by swap, up to a house.',
    pages: ['https://en.wikipedia.org/wiki/One_red_paperclip'],
  },
  'million-dollar-homepage': {
    explanationUnitId: 'history-true-stories-million-dollar-homepage-v1',
    assetId: '44cd42aa-2d8f-464b-a780-3a64215a88b9',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.million-dollar-homepage',
    brief: 'Alex Tew, a student, sold a million pixels of one web page to pay for university.',
    pages: ['https://en.wikipedia.org/wiki/The_Million_Dollar_Homepage'],
  },
} as const satisfies SystemRecipes<typeof historySystem>;
