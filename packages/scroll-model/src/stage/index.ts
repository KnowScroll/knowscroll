/**
 * The picture of a Scroll: the language it is written in, what it may show, the layout and the words for a screen reader. Drawing it is
 * the work of `@knowscroll/scroll-stage`; checking it is done before a Scroll is stored, by `@knowscroll/scroll-model/admission`.
 */
export { isThingName, PERSON_LOOKS, THING_NAMES, THINGS, type ThingEntry, type ThingName } from './catalogue/index.js';
export { describeStaging } from './describe.js';
export { boundsOf, Drawing, Stroke, TONES, type Point, type Tone } from './drawing.js';
export * from './language.js';
export { PIECE_NAMES, PIECES, type PieceEntry, type PieceName } from './pieces/index.js';
export * from './places.js';
export {
  SKETCH_LIMITS,
  SKETCH_SHEET,
  SKETCH_TONES,
  SketchDrawing,
  type Course,
  type SketchMark,
  type SketchName,
  type SketchTone,
} from './sketch.js';
export type {
  BenchFrame,
  BenchPartFrame,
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
  SketchFrame,
  SketchMarkFrame,
  StageFrame,
  Support,
} from './layout/frame.js';
export { fitBench } from './layout/fit-bench.js';
export { LAND, MIDDLE_OF_MAP } from './layout/map-camera.js';
export { MIDDLE, READING_HEIGHT, STAGE_WIDTH, fitLetters, wordWidth } from './layout/measure.js';
export { pictureAt, prepareStaging, type PreparedStaging } from './layout/picture.js';
