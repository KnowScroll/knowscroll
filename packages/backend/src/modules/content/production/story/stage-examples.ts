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
      light: 'dusk',
      things: { bank: { is: 'bank', sign: 'HEYWOOD’S BANK' }, banker: { is: 'person', look: 'gentleman' } },
      beats: [{ p: 'p3', shot: 'beside', main: 'bank', small: 'banker', now: { bank: 'vault-open' } }],
    },
    {
      kind: 'scene',
      place: 'mill-town',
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
      light: 'night',
      things: { money: { is: 'coach', state: 'loaded' } },
      beats: [{ p: 'p8', shot: 'alone', main: 'money' }],
    },
    {
      kind: 'scene',
      place: 'street',
      light: 'night',
      things: { money: { is: 'house', state: 'dark' } },
      beats: [{ p: 'p9', shot: 'close', main: 'money', part: 'window', now: { money: 'lit' } }],
    },
  ],
} as const;

/** Two benches alone: a bicycle pump, and how air gets from a lung into the blood. */
export const EXAMPLE_BENCHES = [
  {
    text: `p4: Push the handle down, and the air under the plate has nowhere to go. It is squeezed.
p5: Then it pushes the flap at the foot open and rushes into the tyre.
p6: Pull the handle up. The flap shuts, and nothing comes back.`,
    bench: {
      kind: 'bench',
      sheet: 'paper',
      words: 'a bicycle pump, cut open, with a flap at its foot',
      parts: [
        { id: 'barrel', is: 'tube', at: [44, 56], size: [44, 72], state: 'open' },
        { id: 'air', is: 'bits', at: [44, 66], size: [32, 44], state: 'spread' },
        { id: 'plunger', is: 'piston', at: [44, 26], size: [34, 46] },
        { id: 'flap', is: 'valve', at: [76, 86], size: [24, 12], state: 'shut' },
      ],
      beats: [
        {
          p: 'p4',
          moves: [
            { do: 'slide', part: 'plunger', right: 0, down: 24 },
            { do: 'grow', part: 'air', size: [32, 16] },
            { do: 'slide', part: 'air', right: 0, down: 14 },
            { do: 'become', part: 'air', state: 'crowded' },
          ],
        },
        {
          p: 'p5',
          moves: [
            { do: 'become', part: 'flap', state: 'open' },
            { do: 'slide', part: 'plunger', right: 0, down: 38 },
            { do: 'slide', part: 'air', right: 44, down: 20 },
            { do: 'grow', part: 'air', size: [24, 10] },
          ],
          close: 'flap',
        },
        {
          p: 'p6',
          moves: [
            { do: 'become', part: 'flap', state: 'shut' },
            { do: 'slide', part: 'plunger', right: 0, down: 0 },
            { do: 'hide', part: 'air' },
          ],
        },
      ],
    },
  },
  {
    text: `p7: The air you breathe in ends in tiny bags. Their wall is thinner than paper, and blood runs along the other side.
p8: Oxygen slips through the wall, and a red cell takes it along.`,
    bench: {
      kind: 'bench',
      sheet: 'flesh',
      words: 'the thin wall between the air in a lung and the blood',
      parts: [
        { id: 'vessel', is: 'tunnel', at: [50, 74], size: [100, 40], state: 'open' },
        { id: 'red', is: 'red-cell', at: [22, 74], size: [30, 20] },
        { id: 'wall', is: 'skin', at: [50, 48], size: [100, 9], state: 'whole' },
        { id: 'oxygen', is: 'bits', at: [50, 22], size: [60, 30], state: 'spread' },
      ],
      beats: [
        { p: 'p7', moves: [{ do: 'slide', part: 'red', right: 26, down: 0 }] },
        {
          p: 'p8',
          moves: [
            { do: 'grow', part: 'oxygen', size: [20, 12] },
            { do: 'slide', part: 'oxygen', right: 28, down: 52 },
            { do: 'become', part: 'oxygen', state: 'crowded' },
            { do: 'slide', part: 'red', right: 56, down: 0 },
          ],
        },
      ],
    },
  },
] as const;
