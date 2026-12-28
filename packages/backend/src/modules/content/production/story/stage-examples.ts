import type { StageReply } from './stage-writer.js';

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
} as const satisfies StageReply;

/** A bench alone: a pin lock whose key lifts the pins until the plug can turn. */
export const EXAMPLE_BENCH = {
  kind: 'bench',
  sheet: 'paper',
  words: 'a lock cut open from the side, with four pins and a key',
  parts: [
    {
      id: 'housing',
      strokes: [
        {
          draw: 'shape',
          points: [
            [6, 8],
            [94, 8],
            [94, 54],
            [6, 54],
          ],
          tone: 'ink',
        },
        { draw: 'bar', from: [22, 14], to: [22, 54], width: 11, tone: 'pale' },
        { draw: 'bar', from: [40, 14], to: [40, 54], width: 11, tone: 'pale' },
        { draw: 'bar', from: [58, 14], to: [58, 54], width: 11, tone: 'pale' },
        { draw: 'bar', from: [76, 14], to: [76, 54], width: 11, tone: 'pale' },
      ],
    },
    {
      id: 'plug',
      strokes: [
        {
          draw: 'shape',
          points: [
            [6, 56],
            [94, 56],
            [94, 94],
            [6, 94],
          ],
          tone: 'mid',
        },
        { draw: 'bar', from: [22, 56], to: [22, 78], width: 11, tone: 'pale' },
        { draw: 'bar', from: [40, 56], to: [40, 78], width: 11, tone: 'pale' },
        { draw: 'bar', from: [58, 56], to: [58, 78], width: 11, tone: 'pale' },
        { draw: 'bar', from: [76, 56], to: [76, 78], width: 11, tone: 'pale' },
        { draw: 'bar', from: [6, 84], to: [94, 84], width: 13, tone: 'pale' },
      ],
    },
    { id: 'pin-one', strokes: [{ draw: 'bar', from: [22, 40], to: [22, 77], width: 8, tone: 'ink' }] },
    { id: 'pin-two', strokes: [{ draw: 'bar', from: [40, 46], to: [40, 77], width: 8, tone: 'ink' }] },
    { id: 'pin-three', strokes: [{ draw: 'bar', from: [58, 36], to: [58, 77], width: 8, tone: 'ink' }] },
    { id: 'pin-four', strokes: [{ draw: 'bar', from: [76, 43], to: [76, 77], width: 8, tone: 'ink' }] },
    {
      id: 'key',
      strokes: [
        {
          draw: 'shape',
          points: [
            [8, 88],
            [8, 82],
            [22, 71],
            [31, 81],
            [40, 75],
            [49, 82],
            [58, 67],
            [67, 81],
            [76, 73],
            [86, 82],
            [104, 82],
            [104, 88],
          ],
          tone: 'thread',
        },
      ],
    },
  ],
  beats: [
    { p: 'p4', moves: [{ do: 'slide', part: 'key', right: 96, down: 0 }] },
    {
      p: 'p5',
      moves: [
        { do: 'slide', part: 'key', right: 0, down: 0 },
        { do: 'slide', part: 'pin-one', right: 0, down: -7 },
        { do: 'slide', part: 'pin-two', right: 0, down: -3 },
        { do: 'slide', part: 'pin-three', right: 0, down: -11 },
        { do: 'slide', part: 'pin-four', right: 0, down: -5 },
      ],
    },
  ],
} as const;
