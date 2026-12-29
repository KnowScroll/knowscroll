import type { LibrarySystem, SystemRecipes } from './plan.js';

/** Computing and the web: how a page reaches a browser, how it is drawn, and how algorithms scale. */
export const computingSystem = {
  id: 'computing',
  meaning: 'How the web, browsers and everyday algorithms work.',
  question: 'What really happens between your screen and the world?',
  sceneFamily: 'terraced.v1',
  haze: 'cobalt',
  topics: [
    {
      id: 'computing.web-requests',
      meaning: 'What happens between typing an address and seeing a page.',
      question: 'Where does a page come from?',
      sceneFamily: 'archipelago.v1',
      facets: [
        {
          id: 'computing.web-requests.naming',
          meaning: 'The Domain Name System turns a name into the address of a server.',
        },
        {
          id: 'computing.web-requests.secure-transport',
          meaning: 'A secure connection lets a browser and server exchange data privately.',
        },
        {
          id: 'computing.web-requests.caching',
          meaning: 'Caches reuse earlier responses to save time and traffic.',
        },
      ],
    },
    {
      id: 'computing.browsers',
      meaning: 'How a browser turns code into a page you can use.',
      question: 'How does code become a page you can use?',
      facets: [
        {
          id: 'computing.browsers.rendering',
          meaning: 'Parsing, styling, layout and painting turn markup into pixels.',
        },
        {
          id: 'computing.browsers.event-loop',
          meaning: 'Scripts run one task at a time, and events wait their turn.',
        },
        {
          id: 'computing.browsers.same-origin',
          meaning: 'The same-origin policy keeps one site’s pages from reading another’s data.',
        },
      ],
    },
    {
      id: 'computing.algorithms',
      meaning: 'Ways of solving problems with code, and how their cost grows with the size of the problem.',
      question: 'Why are some problems so much harder than others?',
      sceneFamily: 'ridged.v1',
      facets: [
        {
          id: 'computing.algorithms.growth',
          meaning: 'Cost is described by how the work grows with the size of the input.',
        },
        {
          id: 'computing.algorithms.sorting',
          meaning: 'Different sorting strategies trade speed, memory and stability.',
        },
        {
          id: 'computing.algorithms.hashing',
          meaning: 'Hash tables give fast lookups by turning keys into positions.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'computing';

export const computingRecipes = {
  'dns-lookup': {
    explanationUnitId: 'computing-web-requests-dns-v1',
    assetId: '7617baa4-811c-49a7-b686-a4f32af3f974',
    systemId: system,
    topicId: 'computing.web-requests',
    facetId: 'computing.web-requests.naming',
    brief:
      'Jon Postel kept the list of the internet’s names for years, and one day in 1998 he asked the machines to listen to his computer instead of the government’s. Show how a name is looked up.',
    pages: ['https://en.wikipedia.org/wiki/Jon_Postel', 'https://en.wikipedia.org/wiki/Domain_Name_System'],
  },
  'https-handshake': {
    explanationUnitId: 'computing-web-requests-https-v1',
    assetId: 'ded6d8ef-0641-482d-ae4c-6faf786457e0',
    systemId: system,
    topicId: 'computing.web-requests',
    facetId: 'computing.web-requests.secure-transport',
    brief:
      'DigiNotar, a small Dutch company that vouched for web sites, was broken into in 2011, and somebody could pass for Google. Show how a browser decides whom to believe.',
    pages: ['https://en.wikipedia.org/wiki/DigiNotar'],
  },
  'web-caching': {
    explanationUnitId: 'computing-web-requests-caching-v1',
    assetId: '0199148f-9288-4acf-8f2b-d63542cb62d6',
    systemId: system,
    topicId: 'computing.web-requests',
    facetId: 'computing.web-requests.caching',
    brief:
      'Daniel Lewin and Tom Leighton found a way to keep the web from choking, by keeping copies close to people. Show where the copies are.',
    pages: ['https://en.wikipedia.org/wiki/Akamai_Technologies', 'https://en.wikipedia.org/wiki/Daniel_Lewin'],
  },
  'rendering-pipeline': {
    explanationUnitId: 'computing-browsers-rendering-v1',
    assetId: '1eb8e8f8-b42f-4df1-832f-28761d4f03e1',
    systemId: system,
    topicId: 'computing.browsers',
    facetId: 'computing.browsers.rendering',
    brief: 'Acid2, a smiling face that no browser could draw, and the race to draw it.',
    pages: ['https://en.wikipedia.org/wiki/Acid2'],
  },
  'event-loop': {
    explanationUnitId: 'computing-browsers-event-loop-v1',
    assetId: '66266597-8b3f-4af3-974b-19683c3a5b76',
    systemId: system,
    topicId: 'computing.browsers',
    facetId: 'computing.browsers.event-loop',
    brief:
      'Brendan Eich had ten days in 1995 to make a language for web pages, and pages still run on it. It can do only one thing at a time. Show how a page still seems to do many: whatever happens waits in a line.',
    pages: ['https://en.wikipedia.org/wiki/Brendan_Eich', 'https://en.wikipedia.org/wiki/JavaScript'],
  },
  'same-origin-policy': {
    explanationUnitId: 'computing-browsers-same-origin-v1',
    assetId: '1fd7c725-e8b5-4689-8af8-431c5c936a93',
    systemId: system,
    topicId: 'computing.browsers',
    facetId: 'computing.browsers.same-origin',
    brief:
      'Samy Kamkar wanted a few more friends on MySpace, and had a million in a day. Show how his page made others work for him.',
    pages: ['https://en.wikipedia.org/wiki/Samy_(computer_worm)', 'https://en.wikipedia.org/wiki/Samy_Kamkar'],
  },
  'big-o-growth': {
    explanationUnitId: 'computing-algorithms-growth-v1',
    assetId: '823c69ae-5f7d-4484-abfc-b52556515285',
    systemId: system,
    topicId: 'computing.algorithms',
    facetId: 'computing.algorithms.growth',
    brief:
      'The great Kolmogorov told a seminar that long multiplication cannot be done faster, and within a week a student showed him that it can.',
    pages: ['https://en.wikipedia.org/wiki/Karatsuba_algorithm', 'https://en.wikipedia.org/wiki/Anatoly_Karatsuba'],
  },
  'hybrid-sorting': {
    explanationUnitId: 'computing-algorithms-sorting-v1',
    assetId: '368b6a99-b649-45aa-bf03-c5ee5a3618e5',
    systemId: system,
    topicId: 'computing.algorithms',
    facetId: 'computing.algorithms.sorting',
    brief:
      'Tony Hoare found a way to sort words in Moscow, and won sixpence from his boss, who did not believe that it was fast. Show how it sorts.',
    pages: ['https://en.wikipedia.org/wiki/Tony_Hoare', 'https://en.wikipedia.org/wiki/Quicksort'],
  },
  'hash-tables': {
    explanationUnitId: 'computing-algorithms-hashing-v1',
    assetId: 'a0a38846-a07e-4ca8-9dc3-01952f623f81',
    systemId: system,
    topicId: 'computing.algorithms',
    facetId: 'computing.algorithms.hashing',
    brief:
      'Hans Peter Luhn, who came from the textile trade, taught machines to find things by putting each in a numbered bucket. Show how a thing finds its bucket.',
    pages: ['https://en.wikipedia.org/wiki/Hans_Peter_Luhn', 'https://en.wikipedia.org/wiki/Hash_function'],
  },
} as const satisfies SystemRecipes<typeof computingSystem>;
