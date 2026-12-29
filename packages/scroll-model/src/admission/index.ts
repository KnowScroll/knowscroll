/**
 * `@knowscroll/scroll-model/admission`: the checks of a Scroll and its pictures before they are stored, for the server and the worker
 * only. A phone reads what was checked (`readScroll`) and never needs this code: dependency-cruiser refuses it
 * (`clients-never-import-scroll-admission`).
 */
export { mentionsWebAddress } from '../primitives.js';
export { checkScroll, sealScroll, stagedParagraphs } from '../scroll/check.js';
export { numbersIn, saysNumber, saysWords } from '../stage/check/said.js';
export { misfitsInRow } from '../stage/check/row.js';
export { canStandOn } from '../stage/check/scene.js';
export {
  checkStaging,
  frameFaults,
  shapeFaults,
  type Checked,
  type Fault,
  type StagedParagraph,
} from '../stage/check/index.js';
