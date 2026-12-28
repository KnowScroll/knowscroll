/**
 * The picture of a Scroll: the language it is written in, what it may show, the check, the layout and the words for a screen reader.
 * Drawing it is the work of `@knowscroll/scroll-stage`.
 */
export { isThingName, PERSON_LOOKS, THING_NAMES, THINGS, type ThingEntry, type ThingName } from './catalogue/index.js';
export { checkStaging, shapeFaults, type Checked, type Fault, type StagedParagraph } from './check/index.js';
export { describeStaging } from './describe.js';
export { boundsOf, Drawing, Stroke, TONES, type Point, type Tone } from './drawing.js';
export * from './language.js';
export * from './places.js';
export type {
  BenchFrame,
  Between,
  Camera,
  MapFrame,
  MapSpot,
  MapState,
  MapTraveller,
  Picture,
  PlacedThing,
  PlacedWords,
  SceneFrame,
  StageFrame,
  Support,
} from './layout/frame.js';
export { MIDDLE, READING_HEIGHT, STAGE_WIDTH, fitLetters, wordWidth } from './layout/measure.js';
export { pictureAt, prepareStaging, type PreparedStaging } from './layout/picture.js';
