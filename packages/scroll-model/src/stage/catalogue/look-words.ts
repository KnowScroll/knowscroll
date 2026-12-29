import type { ThingName } from './index.js';
import { PERSON_LOOKS, type PersonLook } from './living.js';

/** Figures whose look is not a word anybody says. */
export const FIGURE_WORDS: Partial<Record<PersonLook, string>> = {
  'man-1700s': 'a man in a three-cornered hat',
  'woman-1700s': 'a woman in a linen cap and a wide skirt',
  'lady-1800s': 'a lady in a bonnet and a wide skirt',
  'soldier-1700s': 'a soldier in a three-cornered hat',
  'soldier-1800s': 'a soldier in a low flat cap',
  'villager-woman': 'a village woman',
  'soldier-1900s': 'a soldier in a steel helmet',
  'modern-soldier': 'a soldier of today',
  traveller: 'a wanderer with a bundle on a stick',
};

/** A state whose name does not say what is seen. */
export const STATE_WORDS: Partial<Record<ThingName, Readonly<Record<string, string>>>> = {
  person: { carrying: 'bent under a big sack', bringing: 'bringing a box and papers' },
  table: { laid: 'laid for a meal' },
  board: { refusing: 'arms crossed, saying no', agreeing: 'hands raised, saying yes' },
  rope: {
    taut: 'stretched between two posts',
    broken: 'parted between two posts',
    hanging: 'hanging from above with a hook',
    fraying: 'hanging from above, its strands parting',
    cut: 'cut through, the hook fallen',
  },
};

/** More than one of a kind of figure, where an `s` at the end would not say it. */
const PLURALS: Partial<Record<PersonLook, string>> = {
  man: 'men',
  woman: 'women',
  gentleman: 'gentlemen',
  lady: 'ladies',
  'lady-1800s': 'ladies in bonnets and wide skirts',
  'old-man': 'old men',
  'old-woman': 'old women',
  roman: 'Roman soldiers',
  'roman-citizen': 'men of Rome',
  youth: 'young people',
  'modern-man': 'men of today',
  'modern-woman': 'women of today',
  robed: 'men in long robes',
  'man-1700s': 'men in three-cornered hats',
  'woman-1700s': 'women in linen caps and wide skirts',
  'soldier-1700s': 'soldiers in three-cornered hats',
  'soldier-1800s': 'soldiers in low flat caps',
  'villager-woman': 'village women',
  'foot-soldier': 'foot soldiers',
  'soldier-1900s': 'soldiers in steel helmets',
  'modern-soldier': 'soldiers of today',
};

const groupsOfOneKind = Object.fromEntries(
  PERSON_LOOKS.map((look) => [look, `a group of ${PLURALS[look] ?? `${look}s`}`]),
);

/**
 * What a thing is called in the look it has: somebody who hears the picture has to know whether it is a pocket watch or an alarm clock.
 * Figures are named by their look alone ("a keeper"), so they are not in this list.
 */
export const LOOK_WORDS: Partial<Record<ThingName, Readonly<Record<string, string>>>> = {
  crowd: {
    people: 'a crowd of townspeople, women with baskets among them',
    women: 'a crowd of women in aprons and long dresses',
    workers: 'a crowd of working people in caps',
    soldiers: 'a crowd of soldiers',
    'soldiers-1800s': 'ranks of soldiers in low flat caps',
    sailors: 'a crowd of sailors',
    gentlemen: 'a group of gentlemen',
    'modern-people': 'a crowd of people of today',
    'ancient-people': 'a crowd of people in robes and tunics',
    'ancient-soldiers': 'ranks of soldiers with tall shields and spears',
    'medieval-soldiers': 'ranks of soldiers with pikes',
    'people-1700s': 'a street crowd, men in three-cornered hats and women in wide skirts',
    villagers: 'a crowd of villagers',
    'soldiers-1900s': 'ranks of soldiers in steel helmets',
    ...groupsOfOneKind,
  },
  board: {
    wigs: 'five men in wigs and three-cornered hats at a long table',
    beards: 'five bearded men in dark coats at a long table',
    suits: 'five men and women in suits at a long table',
  },
  rider: {
    robber: 'a robber on a horse',
    soldier: 'a soldier on a horse',
    'soldier-1800s': 'a soldier in a low flat cap on a horse',
    messenger: 'a messenger on a horse',
    king: 'a king on a horse',
    'ancient-soldier': 'an ancient soldier on a horse',
    knight: 'a knight on a horse',
  },
  snake: { cobra: 'a cobra', grass: 'a grass snake' },
  bird: { gull: 'gulls', crow: 'crows', pigeon: 'pigeons' },
  house: { town: 'a town house', cottage: 'a cottage', modern: 'a modern house', timber: 'a wooden house' },
  palace: { palace: 'a palace', parliament: 'a parliament building', courthouse: 'a courthouse' },
  tower: { stone: 'a stone tower', radio: 'a radio mast', office: 'an office tower' },
  bridge: { stone: 'a stone bridge', iron: 'an iron bridge' },
  wall: { town: 'a town wall', brick: 'a brick wall' },
  town: { old: 'the roofs of an old town', modern: 'the roofs of a modern town' },
  boat: {
    rowing: 'a rowing boat',
    sail: 'a sailing boat',
    steamer: 'a steamer',
    barge: 'a barge with bales, sacks and barrels',
    galley: 'a galley with oars',
    warship: 'an iron warship',
    speedboat: 'a speedboat',
    'man-of-war': 'a sailing ship with guns',
    'square-sail': 'a wooden ship with one square sail',
    'container-ship': 'a container ship',
  },
  train: { steam: 'a steam train', modern: 'a modern train' },
  car: { old: 'an old car', modern: 'a modern car' },
  lift: { cage: 'a lift cage in its shaft', cabin: 'a lift in its shaft' },
  truck: { lorry: 'a lorry', box: 'a box van' },
  plane: { old: 'an old aeroplane', modern: 'a modern aeroplane' },
  'steam-engine': { mill: 'a beam engine with a great wheel', pumping: 'a pumping engine with a great beam' },
  'model-engine': { boiler: 'a small model steam engine', beam: 'a small model of a pumping engine' },
  clock: {
    'alarm-clock': 'an alarm clock',
    'grandfather-clock': 'a tall house clock with a pendulum',
    'pocket-watch': 'a pocket watch',
  },
  lamp: { oil: 'an oil lamp', electric: 'an electric lamp', street: 'a street lamp' },
  paper: { page: 'a page', ticket: 'a ticket', chart: 'a chart', newspaper: 'a newspaper', map: 'a map' },
  pen: { quill: 'a quill', click: 'a click pen' },
  jar: { plain: 'a glass jar', heart: 'a jar with a heart in it', beans: 'a jar of beans' },
  hat: { top: 'a top hat', cap: 'a cap', helmet: 'a helmet', crown: 'a crown' },
  coat: { coat: 'a coat on a hook', oilskin: 'an oilskin on a hook' },
  gun: { cannon: 'a cannon', rifle: 'a rifle' },
  telephone: { old: 'an old telephone', mobile: 'a mobile phone' },
  computer: { laptop: 'a laptop', old: 'an old computer' },
  stove: { camp: 'a camp stove', iron: 'an iron stove' },
  arrow: { bow: 'an arrow from a bow' },
  tree: { bare: 'a bare tree', leafy: 'a leafy tree', pine: 'a pine', palm: 'a palm' },
  mountain: { peak: 'a mountain peak', cliff: 'a cliff', volcano: 'a volcano' },
  'water-jet': { geyser: 'a geyser', fountain: 'a fountain', 'burst-pipe': 'a burst water pipe' },
  planet: {
    rocky: 'a rocky planet',
    gas: 'a gas planet',
    ringed: 'a ringed planet',
    ice: 'an ice planet',
    red: 'a red planet',
  },
  star: { yellow: 'a yellow star', giant: 'a giant star', dwarf: 'a dwarf star' },
  blood: { 'red-cells': 'red blood cells', 'white-cells': 'white blood cells' },
  germ: { virus: 'viruses', bacterium: 'bacteria' },
};
