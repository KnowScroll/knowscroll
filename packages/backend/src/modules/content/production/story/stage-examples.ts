/** A story with people, a town and a map, shortened. Its subject is never one of the library's test stories. */
export const EXAMPLE_TEXT = `p1: In 1772 a bank opened in Manchester. Every day its money left for London, by coach and horses.
p2: Highwaymen attacked many of the coaches.
p3: It was called Arthur Heywood's Bank. No bank in the town held its own reserve of notes and coins until 1829.
p4: In 1781 Richard Arkwright opened a mill on Miller Street and ran it on steam.
p5: By 1853 the city had 108 cotton mills.
p6 (quotation): Dark and smoky from the coal vapours, it resembles a huge forge or workshop.
p7: After 1853 the number fell, and new mills opened in the towns around it: Bury, Oldham, Bolton.
p8: Manchester's money had to leave every day and take its chances on the road.
p9: A century later it was the spinning that had moved out. The money stayed in.`;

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
        { p: 'p4', shot: 'alone', main: 'mill' },
        { p: 'p5', shot: 'many', main: 'stacks', now: { stacks: 108 }, number: '108', weather: 'smoke' },
        { p: 'p6', shot: 'quote' },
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
          p: 'p7',
          show: ['city', 'bury', 'oldham', 'bolton'],
          now: { city: 'quiet', bury: 'smoking', oldham: 'smoking', bolton: 'smoking' },
        },
      ],
    },
    {
      kind: 'scene',
      place: 'road',
      year: 1790,
      light: 'night',
      things: { money: { is: 'coach', state: 'loaded' } },
      beats: [{ p: 'p8', shot: 'alone', main: 'money' }],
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
p5: Then it pushes the flap at the foot open and rushes into the tyre.
p6: Pull the handle up. The flap shuts, and nothing comes back.`,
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
        {
          p: 'p6',
          shows:
            'The hand has pulled the plate up to the top. The flap is shut again. The dots are all in the tyre, and the tube under the plate is empty.',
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
