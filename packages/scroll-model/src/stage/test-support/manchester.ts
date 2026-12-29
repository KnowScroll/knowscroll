import type { StagedParagraph } from '../check/index.js';

/**
 * "The money left by coach", the story of the approved mock, in the stage language. It is the measure for the language: what the mock
 * draws by hand must be sayable here.
 */
export const MANCHESTER_TITLE = 'The money left by coach';

const texts: readonly (readonly [string, string])[] = [
  ['p1', 'In 1772 a bank opened in Manchester. Every day its money left for London, by coach and horses.'],
  ['p2', 'Highwaymen attacked many of the coaches.'],
  ['p3', 'It was called Arthur Heywood’s Bank. Manchester could make money before it could keep it.'],
  ['p4', 'No bank in the town held its own reserve of notes and coins until 1829.'],
  ['p5', 'Most people still worked the land. Towns were small places with a market and a few workshops.'],
  [
    'p6',
    'Then the fields began to yield more, and fewer hands were needed. The spare hands made for Manchester and Birmingham.',
  ],
  ['p7', 'In 1781 Richard Arkwright opened a mill on Miller Street and ran it on steam. It was inefficient at first.'],
  ['p8', 'By 1853 the city had 108 cotton mills.'],
  [
    'p9',
    'Follow the cotton in. It landed at Liverpool. Then it came up the Bridgewater Canal, on the same water as the coal.',
  ],
  ['p10', 'When civil war cut off the American supply, bales came from India.'],
  ['p11', 'Dark and smoky from the coal vapours, it resembles a huge forge or workshop.'],
  ['p12', 'Johanna Schopenhauer’s description was printed in 1830. She could hear the place, too.'],
  ['p13', 'Now look again at those 108 mills. Manchester never had more.'],
  ['p14', 'After 1853 the number fell, and new mills opened in the towns around it: Bury, Oldham, Rochdale, Bolton.'],
  [
    'p15',
    'What grew in the middle was everything else. Manchester had about 1,000 warehouses in 1806 and 1,819 by 1815.',
  ],
  ['p16', 'Richard Cobden put one up on Mosley Street in the style of an Italian palace, and many more followed.'],
  ['p17', 'The great warehouses stood five or six storeys high. At night, he wrote, they were lit from top to bottom.'],
  ['p18', 'In 1854 a magazine writer visited the largest. It was worthy, the writer said, of Cottonopolis.'],
  ['p19', 'Within twelve miles of the Royal Exchange lay 280 cotton towns and villages, and the city lent to them.'],
  ['p20', 'In 1801, 17% of people in England and Wales lived in a city of more than 20,000. By 1891 it was 54%.'],
  ['p21', 'In 1772 Manchester’s money had to leave every day and take its chances on the road.'],
  ['p22', 'A century later it was the spinning that had moved out. The money stayed in.'],
  ['p23', 'Manchester was named for its cotton and got rich looking after it.'],
];
export const MANCHESTER_PARAGRAPHS: readonly StagedParagraph[] = texts.map(([id, text]) => ({
  id,
  text,
  quote: id === 'p11',
}));

const towns = {
  money: { name: 'Manchester', where: 'middle', as: 'mills', state: 'smoking' },
  bury: { name: 'Bury', where: 'north-west', as: 'town' },
  rochdale: { name: 'Rochdale', where: 'north-east', as: 'town' },
  oldham: { name: 'Oldham', where: 'east', as: 'town' },
  bolton: { name: 'Bolton', where: 'west', as: 'town' },
} as const;
const smoking = { bury: 'smoking', rochdale: 'smoking', oldham: 'smoking', bolton: 'smoking' } as const;
const around = ['money', 'bury', 'rochdale', 'oldham', 'bolton'];

export const MANCHESTER_STAGING = {
  language: 'stage-language.v1',
  thread: 'money',
  drawings: [],
  stages: [
    {
      kind: 'scene',
      year: 1772,
      place: 'road',
      light: 'dusk',
      things: { money: { is: 'coach', state: 'loaded' }, riders: { is: 'rider', look: 'robber', state: 'running' } },
      beats: [
        { p: 'p1', shot: 'alone', main: 'money', label: { on: 'money', text: 'London' } },
        { p: 'p2', shot: 'approach', main: 'money', from: 'riders' },
      ],
    },
    {
      kind: 'scene',
      year: 1800,
      place: 'street',
      light: 'dusk',
      things: {
        heywood: { is: 'bank', sign: 'HEYWOOD’S BANK' },
        money: { is: 'coach', state: 'loaded' },
        vault: { is: 'bank', sign: '1829' },
        banker: { is: 'person', look: 'gentleman' },
      },
      beats: [
        { p: 'p3', shot: 'beside', main: 'heywood', small: 'money' },
        { p: 'p4', shot: 'beside', main: 'vault', small: 'banker', now: { vault: 'vault-open' } },
      ],
    },
    {
      kind: 'scene',
      year: 1780,
      place: 'field',
      light: 'dusk',
      things: {
        hands: { is: 'person', look: 'farmer', state: 'hammering', count: 7 },
        corn: { is: 'sheaves', count: 12 },
      },
      beats: [
        { p: 'p5', shot: 'many', main: 'hands' },
        { p: 'p6', shot: 'wide', things: ['hands', 'corn'], now: { hands: 1 } },
      ],
    },
    {
      kind: 'scene',
      year: 1820,
      place: 'mill-town',
      light: 'day',
      things: {
        mill: { is: 'mill', state: 'working', sign: '1781' },
        stacks: { is: 'chimneys', state: 'smoking', count: 1 },
      },
      beats: [
        { p: 'p7', shot: 'alone', main: 'mill' },
        { p: 'p8', shot: 'many', main: 'stacks', now: { stacks: 108 }, number: '108', weather: 'smoke' },
      ],
    },
    {
      kind: 'scene',
      year: 1862,
      place: 'river',
      light: 'day',
      weather: 'smoke',
      things: {
        cotton: { is: 'boat', look: 'barge', sign: 'LIVERPOOL' },
        bales: { is: 'boat', look: 'barge', sign: 'INDIA' },
      },
      beats: [
        { p: 'p9', shot: 'alone', main: 'cotton' },
        { p: 'p10', shot: 'alone', main: 'bales' },
        { p: 'p11', shot: 'quote' },
      ],
    },
    {
      kind: 'scene',
      year: 1830,
      place: 'mill-town',
      light: 'day',
      weather: 'smoke',
      things: {
        mill: { is: 'mill', state: 'working' },
        writer: { is: 'person', look: 'lady-1800s', state: 'reading' },
      },
      beats: [{ p: 'p12', shot: 'beside', main: 'mill', small: 'writer' }],
    },
    {
      kind: 'map',
      land: 'inland',
      light: 'night',
      places: towns,
      beats: [
        { p: 'p13', show: ['money'], number: '108' },
        { p: 'p14', show: around, now: smoking },
        { p: 'p15', show: around, now: { money: 'lit' } },
      ],
    },
    {
      kind: 'scene',
      year: 1850,
      place: 'street',
      light: 'dusk',
      things: {
        money: { is: 'warehouse' },
        great: { is: 'warehouse', state: 'lit', sign: 'COTTONOPOLIS' },
        visitor: { is: 'person', look: 'gentleman', state: 'looking-up' },
      },
      beats: [
        { p: 'p16', shot: 'alone', main: 'money' },
        { p: 'p17', shot: 'alone', main: 'money', now: { money: 'lit' }, light: 'night' },
        { p: 'p18', shot: 'beside', main: 'great', small: 'visitor' },
      ],
    },
    {
      kind: 'map',
      land: 'inland',
      light: 'night',
      places: { ...towns, money: { ...towns.money, state: 'lit' } },
      beats: [
        {
          p: 'p19',
          show: around,
          now: smoking,
          villages: 280,
          ring: { around: 'money', text: 'twelve miles' },
          joins: [
            ['bury', 'money'],
            ['rochdale', 'money'],
            ['oldham', 'money'],
            ['bolton', 'money'],
          ],
        },
      ],
    },
    {
      kind: 'scene',
      year: 1850,
      place: 'square',
      light: 'day',
      things: {},
      beats: [{ p: 'p20', shot: 'share', inside: 'town', part: 17, when: '1801', then: { part: 54, when: '1891' } }],
    },
    {
      kind: 'scene',
      year: 1772,
      place: 'road',
      light: 'night',
      things: { money: { is: 'coach', state: 'loaded' } },
      beats: [{ p: 'p21', shot: 'alone', main: 'money' }],
    },
    {
      kind: 'scene',
      year: 1870,
      place: 'street',
      light: 'night',
      things: { money: { is: 'house', state: 'treasure' } },
      beats: [
        { p: 'p22', shot: 'alone', main: 'money' },
        { p: 'p23', shot: 'close', main: 'money', part: 'treasure' },
      ],
    },
  ],
} as const;
