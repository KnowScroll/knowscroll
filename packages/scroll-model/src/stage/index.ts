/**
 * The picture of a Scroll: the language it is written in, what it may show, the layout and the words for a screen reader. Drawing it is
 * the work of `@knowscroll/scroll-stage`; checking it is done before a Scroll is stored, by `@knowscroll/scroll-model/admission`.
 */
export {
  isOfYear,
  isThingName,
  lookInYear,
  PERSON_LOOKS,
  THING_NAMES,
  THINGS,
  yearsInWords,
  yearsOf,
  type ThingEntry,
  type ThingName,
  type Years,
} from './catalogue/index.js';
export { castOfPictures, describeStaging } from './describe.js';
export { boundsOf, Drawing, MARKS_OF_THING, type StillMark } from './drawing.js';
export * from './language.js';
export * from './places.js';
export { PATHS_IN_MARK, SKETCH_SHEET, SKETCH_TONES, type SketchTone } from './marks.js';
export { SKETCH_LIMITS, SketchDrawing, type Course, type SketchMark, type SketchName } from './sketch.js';
export type {
  Bay,
  Between,
  Camera,
  MapFrame,
  MapSpot,
  MapState,
  MapTraveller,
  MapWay,
  Picture,
  PlacedThing,
  PlacedWords,
  SceneFrame,
  SketchFrame,
  SketchMarkFrame,
  StageFrame,
  Support,
} from './layout/frame.js';
export { cameraFurther, LAND, MIDDLE_OF_MAP } from './layout/map-camera.js';
export { MIDDLE, READING_HEIGHT, STAGE_WIDTH, THINGS_HEIGHT, fitLetters, wordWidth } from './layout/measure.js';
export { pictureAt, prepareStaging, type PreparedStaging } from './layout/picture.js';
export { pastTheSides } from './layout/sketch.js';
export { spotAlong } from './layout/way.js';
export { coastOf, ISLAND, isDry } from './layout/coast.js';
