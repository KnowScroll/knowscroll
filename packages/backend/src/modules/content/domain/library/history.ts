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
          meaning: 'A student sold a million pixels of a web page to pay for university.',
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
      'Why industrialisation began where it did. Historians point to several enabling factors, such as high agricultural productivity that freed workers from the land, and they debate the start, the end and the pace of the change. Lay the factors out in an order a reader can follow, without years. Do not present one cause as settled or Britain’s lead as inevitable.',
    pages: ['https://en.wikipedia.org/wiki/Industrial_Revolution'],
  },
  'steam-power': {
    explanationUnitId: 'history-industrial-revolution-steam-v1',
    assetId: '76be558c-8736-4a27-a38a-e41a8929be55',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.technology',
    brief:
      'How the steam engine turned heat into motion. The Watt engine is described as the first truly efficient steam engine and was a driving force of the Industrial Revolution; it improved on the earlier atmospheric engine. Go through the cycle of the engine stroke by stroke. Do not credit a single inventor with creating steam power, and give no invented efficiencies.',
    pages: ['https://en.wikipedia.org/wiki/Watt_steam_engine'],
  },
  'factory-system': {
    explanationUnitId: 'history-industrial-revolution-factory-v1',
    assetId: '0c45799b-08a8-43e7-b90d-d84c4f8398b7',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.technology',
    brief:
      'How factories changed the way goods were made. The factory system was first adopted in Britain at the start of the Industrial Revolution and replaced the putting-out, or domestic, system. Compare the two ways of working in terms of where work happened and who owned the machinery. Do not romanticise either way of working.',
    pages: ['https://en.wikipedia.org/wiki/Factory_system'],
  },
  'industrial-towns': {
    explanationUnitId: 'history-industrial-revolution-towns-v1',
    assetId: 'efc43005-b9cc-4035-b30b-b95fd4f05782',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.consequences',
    brief:
      'How industrialisation moved people into towns. Until the late eighteenth century farming barely improved, so most people farmed and towns were small centres of trade and small-scale making; then the agricultural and industrial revolutions freed workers from the land, and by 1891 a larger share of people in England and Wales lived in towns than in France, Prussia or the United States. Give the third section to Manchester, the cotton city, as the period’s example: its first steam-run mill, the canal and railway that fed it, the cotton mills that spread to the towns around it, the warehouses and banks at its centre, and how an account dated 1830 described it. Use only what the passages say about the eighteenth and nineteenth centuries, never the general statements about cities today, give urban figures as shares of the population rather than numbers of people, and do not reduce the change to a verdict of good or bad.',
    pages: ['https://en.wikipedia.org/wiki/Urbanization', 'https://en.wikipedia.org/wiki/Cottonopolis'],
  },
  'industrial-debate': {
    explanationUnitId: 'history-industrial-revolution-debate-v1',
    assetId: '547d4699-c765-4626-8099-3694135ca438',
    systemId: system,
    topicId: 'history.industrial-revolution',
    facetId: 'history.industrial-revolution.interpretation',
    brief:
      'Why did Western Europe pull ahead, and when? The Great Divergence is the term for that shift, and scholars have proposed many explanations, including mineral deposits, geography, culture, institutions and luck, while the timing is disputed among historians. Compare the main views of when it began and what each leans on, and say what the supplied passages state about coal, technology and culture. Do not declare a winner, and do not present Europe’s lead as inevitable.',
    pages: ['https://en.wikipedia.org/wiki/Great_Divergence'],
  },
  'dissolution-1905': {
    explanationUnitId: 'history-true-stories-dissolution-1905-v1',
    assetId: '7731990a-f2ae-4f87-bcd7-f72a9d151b26',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.dissolution-1905',
    brief:
      'How Norway left its union with Sweden in 1905 by negotiation. Tell it in order: the quarrel over foreign policy and Norway’s own consuls, the vote of the Storting on 7 June, the vote of the people on 13 August, and Sweden’s recognition of Norway on 26 October, followed by a Danish prince taking the Norwegian throne on 18 November. Mention the months of tension and the fear of war that came before it. Do not say the outcome was certain, and give no detail of the talks themselves.',
    pages: ['https://en.wikipedia.org/wiki/Dissolution_of_the_union_between_Norway_and_Sweden'],
  },
  'flannan-isles': {
    explanationUnitId: 'history-true-stories-flannan-isles-v1',
    assetId: '6cd4b973-bfae-49db-87b5-75fea8d30203',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.flannan-isles',
    brief:
      'The disappearance of the three keepers of the Flannan Isles lighthouse in December 1900, told only from what is documented. Say who was there, how the dark light was first noticed, and what the relief party found on 26 December: the gate and door closed, the clock unwound, the lamps cleaned and no one on the island. Give the superintendent’s conclusion as his own view of what most likely happened, a huge sea at the west landing, and not as a proven cause; the page calls the disappearance mysterious. Do not offer any supernatural explanation, do not quote log book entries and do not retell tales of ghosts, spies or sea serpents.',
    pages: ['https://en.wikipedia.org/wiki/Flannan_Isles_Lighthouse'],
  },
  'red-paperclip': {
    explanationUnitId: 'history-true-stories-red-paperclip-v1',
    assetId: '250f8a36-dd15-4717-b74b-7884af230472',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.red-paperclip',
    brief:
      'How a Canadian blogger, Kyle MacDonald, swapped one red paperclip for a house in fourteen online trades over about a year. Tell it in steps: the first trade on 14 July 2005, a few of the middle trades, and the last, a film role for a house in Kipling, Saskatchewan, on 12 July 2006. Say what the house later became. Do not say that anyone can repeat it, and do not give values for the things traded.',
    pages: ['https://en.wikipedia.org/wiki/One_red_paperclip'],
  },
  'million-dollar-homepage': {
    explanationUnitId: 'history-true-stories-million-dollar-homepage-v1',
    assetId: '44cd42aa-2d8f-464b-a780-3a64215a88b9',
    systemId: system,
    topicId: 'history.true-stories',
    facetId: 'history.true-stories.million-dollar-homepage',
    brief:
      'How a student, Alex Tew, tried to pay for university by selling a million pixels of a web page at one dollar each, in blocks of 100 pixels. Tell it in order: the idea in August 2005, the slow start with friends and family, the press attention that followed, the last thousand pixels sold by auction, and the total the page states. Mention the attack and ransom demand during the auction and that many of the links stopped working later. Do not give his profit and do not call it a lasting success.',
    pages: ['https://en.wikipedia.org/wiki/The_Million_Dollar_Homepage'],
  },
} as const satisfies SystemRecipes<typeof historySystem>;
