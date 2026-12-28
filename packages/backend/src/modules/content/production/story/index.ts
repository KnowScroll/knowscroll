/** How a Scroll is made from its research: find the story, write it, prove it, stage it, and draw what the library lacks. Pure: no model is called here. */
export { faultLines, readJsonReply, type StepRequest, type StepResult } from './step.js';
export {
  askForStory,
  askToMendStory,
  readStory,
  STORY_PLAN_VERSION,
  type StoryFound,
  type StoryPlan,
  type StoryPlanInput,
} from './story-plan.js';
export {
  askForWords,
  askToMendWords,
  readMendedWords,
  readWords,
  STORY_WRITER_VERSION,
  wordsOfParagraph,
  type StoryWriterInput,
  type WrittenStory,
} from './story-writer.js';
export {
  askForPictures,
  askToMendPictures,
  readMendedPictures,
  readPictures,
  STAGE_WRITER_VERSION,
  type StageWriterInput,
  type WantedThing,
  type WrittenStaging,
} from './stage-writer.js';
export { askForThing, askToMendThing, readThing, THING_MAKER_VERSION, type ThingToMake } from './thing-maker.js';
export {
  askForFacts,
  askToMendFacts,
  FACT_CHECK_VERSION,
  factFaults,
  readFacts,
  sentencesOf,
  withoutWrong,
  type FactCheckInput,
  type StorySentence,
  type Unproven,
} from './fact-check.js';
export { askForEdit, STORY_EDITOR_VERSION, type StoryEditorInput } from './story-editor.js';
export { isWhole, paragraphOfFault, wordFaults, type WordFaults } from './word-faults.js';
export {
  paragraphsOf,
  stageStory,
  tellStory,
  type Ask,
  type NoStory,
  type StoryResearch,
  type ToldStory,
  type Unfinished,
} from './make-story.js';
