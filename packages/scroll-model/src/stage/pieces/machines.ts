import type { Pieces } from './entry.js';

/** Parts of machines. Dark ones have a pale edge, so that they can be told apart wherever they lie. */
export const MACHINE_PIECES = {
  block: {
    states: ['whole', 'cracked'],
    words: 'a block',
    note: 'a solid black body of any shape: a housing, a table, a wall',
  },
  plate: {
    states: ['whole', 'cracked'],
    words: 'a plate',
    note: 'the same, but pale: a sheet of metal or paper, a floor',
  },
  tube: {
    states: ['open', 'closed'],
    open: true,
    words: 'a tube, cut open',
    note: 'two walls and a floor, taller than wide or wider than tall; open has no lid; put what is inside after it',
  },
  piston: {
    states: ['whole'],
    words: 'a piston',
    note: 'a plate as wide as its box, with a rod that rises to the top of its box',
  },
  valve: { states: ['shut', 'open'], open: true, words: 'a valve', note: 'a flap in a short piece of pipe' },
  rod: {
    states: ['whole', 'broken'],
    words: 'a rod',
    note: 'a round bar with an eye at each end, along the longer side of its box',
  },
  lever: { states: ['whole'], words: 'a lever', note: 'a long beam with a pin in its middle; turn it' },
  stand: {
    states: ['whole'],
    standing: true,
    words: 'a stand',
    note: 'the foot a lever or a wheel turns on, its point at the top',
  },
  cog: {
    ratio: 1,
    states: ['whole', 'worn'],
    words: 'a toothed wheel',
    note: 'turn it; two that meet turn opposite ways',
  },
  wheel: { ratio: 1, states: ['whole'], words: 'a wheel with spokes' },
  pulley: { ratio: 1, states: ['whole'], words: 'a pulley', note: 'a small wheel with a groove for a rope' },
  coil: {
    states: ['whole'],
    open: true,
    words: 'a coiled spring',
    note: 'along the longer side of its box; make it shorter to press it',
  },
  hairspring: { ratio: 1, states: ['loose', 'tight'], open: true, words: 'a flat spiral spring' },
  screw: { states: ['whole'], words: 'a screw', note: 'along the longer side of its box' },
  hook: { ratio: 0.7, states: ['whole'], words: 'a hook' },
  needle: {
    ratio: 0.09,
    states: ['whole'],
    words: 'a needle',
    note: 'upright, its point at the bottom, its eye near the point',
  },
  bobbin: {
    ratio: 1,
    states: ['full', 'empty'],
    words: 'a bobbin with thread',
    note: 'a small spool, seen from its end',
  },
  cloth: { states: ['whole', 'torn'], strip: true, words: 'a piece of cloth', note: 'a long flat band, cut through' },
  weight: { ratio: 0.8, states: ['whole'], words: 'a weight', note: 'with a ring at the top' },
  key: { ratio: 2.4, states: ['whole'], words: 'a key', note: 'lying, its teeth to the left and down' },
  magnet: { ratio: 1, states: ['off', 'on'], words: 'a magnet', note: 'a horseshoe, its ends down; on shows its pull' },
  lens: { ratio: 0.3, states: ['whole'], open: true, words: 'a lens', note: 'seen from the side' },
  bulb: { ratio: 0.7, states: ['dark', 'lit'], open: true, words: 'a light bulb' },
  meter: { ratio: 1, states: ['low', 'half', 'high'], words: 'a dial with a hand' },
} as const satisfies Pieces;
