import type { ThingName } from '../stage/catalogue/index.js';
import type { PlaceName } from '../stage/places.js';

/** What the maker of a picture should know and the names do not say. They stand apart from the catalogue because a phone has no use for them. */
export const THING_NOTES: Partial<Record<ThingName, string>> = {
  person:
    'soldier and officer wear tall hats, soldier-1800s a low cap, roman-citizen a toga, villager a hood; foot-soldier has a pike; king only for a man who is king already; keeper in oilskins, scientist in a white coat; traveller is a tramp with a bundle, no inventor; carrying is a big sack, bringing a box and papers',
  crowd:
    'people, workers, villagers and ancient-people are a street with women in it, never officials or experts: take board, or 3 to 6 gentlemen (men of any time); whoever fights is soldiers of that time',
  board: 'five with papers: a committee, jury, court, parliament or directors; suits has women too',
  portrait: 'large head and shoulders, never a likeness',
  hand: 'shaking is two hands; it is as large as a whole person, so never beside people',
  house:
    'town is brick; cottage small, thatched, only old countryside; timber has a porch; treasure is a town house at night, a strongbox in its lit window',
  bank: 'vault-open shows the round door and the money',
  chimneys: 'a whole skyline',
  tower: 'stone is round, with battlements',
  lighthouse: 'lit turns the beam',
  lift: 'an elevator or a mine cage; falling is with its cable broken',
  railing: 'bent is where something heavy went into it',
  'neon-sign': 'the sign is the word in its tubes',
  coach: 'loaded carries a strongbox on the roof',
  boat: 'sail is small; steamer has a paddle wheel; galley has oars; barge carries goods; man-of-war is a sailing ship with guns; warship is of iron',
  car: 'old is an open one of the 1920s',
  truck: 'lorry pulls a trailer, box is a van',
  plane: 'old has two wings one above the other, modern is a jet',
  table: 'laid is set for a meal, not for work',
  door: 'open shows light behind it',
  clock: "pocket-watch is also a ship's chronometer",
  lamp: 'oil has a glass chimney, electric stands on a table, street is a lantern on a post',
  paper:
    'page is a deed, a patent, a law, with a seal on it; note is a scrap with a scribble; ticket is to a show, never a vote; chart only for a number that grew',
  flag: 'down is a bare pole',
  jar: 'heart is a small beating heart in liquid',
  rope: 'hanging, fraying and cut come from above with a hook, to hold a lift or a weight; taut and broken are between posts',
  telephone: 'old has a dial, mobile is a smartphone',
  screen:
    'on shows a web page; empty, few, half and full say how many of its small squares are filled; chart rises; broken does not load',
  'ballot-box':
    'for votes only, not tickets; voting is a hand putting a paper in, full is heaped with votes; before 1918 the voters are men',
  gravestone: 'the sign is a name or a year',
  bust: 'a statue of head and shoulders, for somebody famous; never a likeness',
  flare: 'a distress flare or war signal; burning, it hangs high as a bright light',
  'snow-globe': 'a toy under glass with a little house; snowing, it has just been shaken',
  tree: 'a count above 6 is a wood',
  mountain: 'crumbling is ground giving way: turf or rocks fall',
  'water-jet': 'spouting stands three times as high as a grown person',
  'steam-engine': 'mill turns a wheel; pumping lifts water from a mine, its pump at the part wheel',
  'model-engine': 'beam is the pumping engine made small',
};

/** What always stands in the backdrop of a place: a harbour with a town behind it is no lonely landing place. */
export const BACKDROPS: Partial<Record<PlaceName, string>> = {
  road: 'empty hills',
  field: 'a village with a church, far off',
  street: 'rows of brick houses',
  'mill-town': 'mills and smoking chimneys',
  square: 'arcades and a dome',
  desert: 'dunes and flat-topped rocks',
  cliff: 'open sea, no houses',
  beach: 'open sea, no houses',
  harbour: 'a whole town of gabled houses and the masts of tall ships',
  sea: 'nothing but water',
  river: 'trees on the far side',
  room: 'a window, a picture on the wall',
  workshop: 'hand tools and a wheel',
  laboratory: 'flasks and a blackboard',
  hall: 'columns and tall windows: a palace, a parliament, a court or a ball in Europe or America, and nowhere else',
  factory: 'belts and wheels under an iron roof',
  'old-office': 'pigeonholes full of papers, and ledgers: a clerk, a lawyer, a patent office, a bank',
  office: 'office towers',
};
