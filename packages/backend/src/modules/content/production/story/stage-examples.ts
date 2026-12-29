import type { Page } from './pages.js';

const page = (id: string, see: string, text: string, ...more: readonly string[]): Page => ({
  id,
  text,
  see,
  more: more.map((each, index) => ({ id: `${id}${String.fromCharCode(98 + index)}`, text: each })),
  quote: false,
});
/** A story with people, a town and a map, shortened. Its subject is never one of the library's test stories. */
export const EXAMPLE_PAGES: readonly Page[] = [
  page(
    'p1',
    'A coach with two horses on an empty road at dusk.',
    'In 1772 a bank opened in Manchester. Every day its money left for London, by coach and horses.',
  ),
  page('p2', 'Robbers on horses come up behind the coach.', 'Highwaymen attacked many of the coaches.'),
  page(
    'p3',
    'A man stands small before a great bank with its vault open.',
    'It was called Arthur Heywood’s Bank.',
    'No bank in the town held its own reserve of notes and coins until 1829.',
  ),
  page(
    'p5',
    'A brick mill with a smoking chimney.',
    'In 1781 Richard Arkwright opened a mill on Miller Street and ran it on steam.',
  ),
  page('p6', 'A whole skyline of smoking chimneys.', 'By 1853 the city had 108 cotton mills.'),
  {
    ...page('p7', '', 'Dark and smoky from the coal vapours, it resembles a huge forge or workshop.'),
    quote: true,
  },
  page(
    'p8',
    'A map: Manchester in the middle, and around it Bury, Oldham and Bolton begin to smoke.',
    'After 1853 the number fell, and new mills opened in the towns around it: Bury, Oldham, Bolton.',
  ),
  page(
    'p9',
    'One window of a dark house in the town is lit.',
    'A century later it was the spinning that had moved out.',
    'The money stayed in.',
  ),
];

export const EXAMPLE_STAGING = {
  thread: 'money',
  stages: [
    {
      kind: 'scene',
      place: 'road',
      year: 1772,
      light: 'dusk',
      things: { money: { is: 'coach', state: 'loaded' }, riders: { is: 'rider', look: 'robber', state: 'running' } },
      beats: [
        { p: 'p1', shot: 'alone', main: 'money', label: { on: 'money', text: 'London' } },
        { p: 'p2', shot: 'approach', main: 'money', from: 'riders' },
      ],
    },
    {
      kind: 'scene',
      place: 'street',
      year: 1829,
      light: 'dusk',
      things: { bank: { is: 'bank', sign: 'HEYWOOD’S BANK' }, banker: { is: 'person', look: 'gentleman' } },
      beats: [{ p: 'p3', shot: 'beside', main: 'bank', small: 'banker', now: { bank: 'vault-open' } }],
    },
    {
      kind: 'scene',
      place: 'mill-town',
      year: 1853,
      light: 'day',
      things: {
        mill: { is: 'mill', state: 'working', sign: '1781' },
        stacks: { is: 'chimneys', state: 'smoking', count: 1 },
      },
      beats: [
        { p: 'p5', shot: 'alone', main: 'mill' },
        { p: 'p6', shot: 'many', main: 'stacks', now: { stacks: 108 }, number: '108', weather: 'smoke' },
        { p: 'p7', shot: 'quote' },
      ],
    },
    {
      kind: 'map',
      land: 'inland',
      light: 'night',
      places: {
        city: { name: 'Manchester', where: 'middle', as: 'mills', state: 'smoking' },
        bury: { name: 'Bury', where: 'north', as: 'town' },
        oldham: { name: 'Oldham', where: 'east', as: 'town' },
        bolton: { name: 'Bolton', where: 'north-west', as: 'town' },
      },
      beats: [
        {
          p: 'p8',
          show: ['city', 'bury', 'oldham', 'bolton'],
          now: { city: 'quiet', bury: 'smoking', oldham: 'smoking', bolton: 'smoking' },
        },
      ],
    },
    {
      kind: 'scene',
      place: 'street',
      year: 1880,
      light: 'night',
      things: { money: { is: 'house', state: 'dark' } },
      beats: [{ p: 'p9', shot: 'close', main: 'money', part: 'window', now: { money: 'lit' } }],
    },
  ],
} as const;

/** Two sketches alone: a bicycle pump, and how air gets from a lung into the blood. */
export const EXAMPLE_SKETCHES = [
  {
    text: `p4: Push the handle down, and the air under the plate has nowhere to go. It is squeezed.
p5: Then it pushes the flap at the foot open and rushes into the tyre.`,
    sketch: {
      kind: 'sketch',
      sheet: 'paper',
      words: 'a bicycle pump, cut open from top to bottom, with a flap at its foot that opens into the tyre',
      thread: false,
      beats: [
        {
          p: 'p4',
          shows:
            'The pump is a tall tube, open at the top. A plate on a rod fits inside it, and a hand on the handle pushes it half way down. Under the plate the air is crowded: many small dots close together. The flap at the foot, on the right, is shut. The thick wall of the tyre lies beyond it.',
        },
        {
          p: 'p5',
          shows:
            'The hand has pushed the plate nearly to the foot. The flap is swung open to the right, and the dots stream through it into the tyre.',
        },
      ],
    },
  },
  {
    text: `p7: The air you breathe in ends in tiny bags. Their wall is thinner than paper, and blood runs along the other side.
p8: Oxygen slips through the wall, and a red cell takes it along.`,
    sketch: {
      kind: 'sketch',
      sheet: 'flesh',
      words: 'the thin wall between the air in a lung and the blood, seen very close',
      thread: false,
      beats: [
        {
          p: 'p7',
          shows:
            'A thin wall runs across the whole picture. Above it is air, with a few large dots of oxygen in it. Below it is a wide blood vessel, from edge to edge, with one big round red cell at its left end, dented in the middle.',
        },
        {
          p: 'p8',
          shows:
            'The red cell has come to the middle of the vessel. Two dots are passing through the wall above it, and three already lie on the cell.',
        },
      ],
    },
  },
] as const;
