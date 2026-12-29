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
      'How a name becomes an address. The Domain Name System is a hierarchical, distributed naming system, often compared to the phone book of the internet: responsibility for each part of the name space is delegated to a zone, and the name space is a tree. Go through a lookup in which a resolver follows the name from the root of that tree downward, being referred from name server to name server until one returns the answer, and say that caching means the root servers are asked relatively rarely. Name no provider, and do not imply that DNS shows the content of a page.',
    pages: ['https://en.wikipedia.org/wiki/Domain_Name_System', 'https://en.wikipedia.org/wiki/Root_name_server'],
  },
  'https-handshake': {
    explanationUnitId: 'computing-web-requests-https-v1',
    assetId: 'ded6d8ef-0641-482d-ae4c-6faf786457e0',
    systemId: system,
    topicId: 'computing.web-requests',
    facetId: 'computing.web-requests.secure-transport',
    brief:
      'How a browser sets up a private connection. Transport Layer Security lets the two sides agree on how to protect their traffic and prove who the server is before ordinary data flows. Explain the idea of the handshake in plain terms and what encryption protects. Do not say a secure connection makes a site trustworthy, and do not say it hides which site you visit completely.',
    pages: ['https://developer.mozilla.org/en-US/docs/Web/Security/Transport_Layer_Security'],
  },
  'web-caching': {
    explanationUnitId: 'computing-web-requests-caching-v1',
    assetId: '0199148f-9288-4acf-8f2b-d63542cb62d6',
    systemId: system,
    topicId: 'computing.web-requests',
    facetId: 'computing.web-requests.caching',
    brief:
      'Why a page often loads faster the second time. A web cache keeps copies of content it has already fetched, so a repeat request can be answered from a copy instead of going back to the origin server, which can mean less overall delay. Compare how a cache decides what to do with a copy: freshness lets a response be used without re-checking the origin server, validation checks whether a stale copy is still good, and invalidation drops a copy after another request. Do not imply a cache always serves current content, or that it is always safe for private data.',
    pages: ['https://en.wikipedia.org/wiki/Web_cache'],
  },
  'rendering-pipeline': {
    explanationUnitId: 'computing-browsers-rendering-v1',
    assetId: '1eb8e8f8-b42f-4df1-832f-28761d4f03e1',
    systemId: system,
    topicId: 'computing.browsers',
    facetId: 'computing.browsers.rendering',
    brief:
      'From text to pixels. The browser turns the page’s markup and style rules into trees, works out where each element goes, and then paints it to the screen. Explain these steps in order and why a page that waits on heavy resources shows up late. Do not present one browser engine’s internals as universal.',
    pages: ['https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Critical_rendering_path'],
  },
  'event-loop': {
    explanationUnitId: 'computing-browsers-event-loop-v1',
    assetId: '66266597-8b3f-4af3-974b-19683c3a5b76',
    systemId: system,
    topicId: 'computing.browsers',
    facetId: 'computing.browsers.event-loop',
    brief:
      'How a web page takes its messages one at a time. An event loop waits for the next event and hands it to its handler; a page’s JavaScript typically runs on a single thread that takes queued messages one by one, finishing each before it starts the next. Say that one-by-one rule once, in the second section, and give the third section to what fills the queue, such as clicks and other user actions, timers, and input and output, kept in separate task and microtask queues, without saying which of those runs first. Do not say JavaScript is multi-threaded by default, and do not say a page freezes or how long anything takes, which the passages do not state.',
    pages: ['https://en.wikipedia.org/wiki/Event_loop'],
  },
  'same-origin-policy': {
    explanationUnitId: 'computing-browsers-same-origin-v1',
    assetId: '1fd7c725-e8b5-4689-8af8-431c5c936a93',
    systemId: system,
    topicId: 'computing.browsers',
    facetId: 'computing.browsers.same-origin',
    brief:
      'Why one website cannot freely read another’s data in your browser. Under the same-origin policy a script on one page may access data from another only if both have the same origin, and sites can opt in to controlled sharing. Compare a same-origin case with a cross-origin case, including why this protects a signed-in session. Do not suggest the policy stops every kind of attack.',
    pages: ['https://en.wikipedia.org/wiki/Same-origin_policy'],
  },
  'big-o-growth': {
    explanationUnitId: 'computing-algorithms-growth-v1',
    assetId: '823c69ae-5f7d-4484-abfc-b52556515285',
    systemId: system,
    topicId: 'computing.algorithms',
    facetId: 'computing.algorithms.growth',
    brief:
      'How to compare algorithms by how their work grows with the size of the input, not by a stopwatch. Time complexity describes the amount of time an algorithm takes as a function of input size, usually for the worst case. Compare constant, logarithmic and linear growth as the input gets larger, in words and with an example of each, with binary search as the logarithmic example; use no made-up numbers, because the supplied passages give no sample counts. Do not claim the notation predicts running time exactly.',
    pages: ['https://en.wikipedia.org/wiki/Time_complexity'],
  },
  'hybrid-sorting': {
    explanationUnitId: 'computing-algorithms-sorting-v1',
    assetId: '368b6a99-b649-45aa-bf03-c5ee5a3618e5',
    systemId: system,
    topicId: 'computing.algorithms',
    facetId: 'computing.algorithms.sorting',
    brief:
      'Why real sorting code combines methods. Timsort is a stable hybrid of merge sort and insertion sort built for real data, which often already contains runs that are in order; it finds those runs and merges them. Explain what stable means and why exploiting existing order helps. Do not declare any one method the best for every situation.',
    pages: ['https://en.wikipedia.org/wiki/Timsort'],
  },
  'hash-tables': {
    explanationUnitId: 'computing-algorithms-hashing-v1',
    assetId: 'a0a38846-a07e-4ca8-9dc3-01952f623f81',
    systemId: system,
    topicId: 'computing.algorithms',
    facetId: 'computing.algorithms.hashing',
    brief:
      'How a hash table finds an item almost instantly. A hash function turns a key into a position in an array of buckets; because two keys can land in the same place, collisions are handled by chaining or by probing for another slot, and performance falls as the table fills. Show how a key lands in a slot and what a collision looks like. Do not claim lookups are always constant time.',
    pages: ['https://en.wikipedia.org/wiki/Hash_table'],
  },
} as const satisfies SystemRecipes<typeof computingSystem>;
