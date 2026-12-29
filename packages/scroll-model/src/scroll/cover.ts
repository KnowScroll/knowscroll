import { STAGE_LANGUAGE_VERSION, type Stage, type Staging } from '../stage/language.js';
import type { SketchDrawing } from '../stage/sketch.js';
import type { Paragraph, Scroll } from './document.js';

/**
 * The first picture of a Scroll with nothing that comes after it. A feed sends many covers, and a cover has no use for the rest.
 */
export function coverOf({ staging }: Pick<Scroll, 'staging'>): Staging {
  const [first] = staging.stages;
  if (first === undefined) return staging;
  const stage = withFirstBeat(first);
  const used = new Set(
    stage.kind === 'scene'
      ? Object.values(stage.things).flatMap((thing) => ('drawn' in thing ? [thing.drawn] : []))
      : [],
  );
  return {
    language: STAGE_LANGUAGE_VERSION,
    thread: staging.thread,
    stages: [stage],
    drawings: staging.drawings.filter((drawing) => used.has(drawing.id)),
  };
}

/** Only the marks that are there at first, where they lie at first. */
const firstPictureOf = ({ marks, names }: SketchDrawing): SketchDrawing => ({
  marks: marks.flatMap((mark) => (Array.isArray(mark.courses[0]) ? [{ ...mark, courses: [mark.courses[0]] }] : [])),
  names: names.slice(0, 1),
});

/** Spelled out for each kind because a spread of the union would lose which beats belong to which stage. */
function withFirstBeat(stage: Stage): Stage {
  switch (stage.kind) {
    case 'scene':
      return { ...stage, beats: stage.beats.slice(0, 1) };
    case 'map':
      return { ...stage, beats: stage.beats.slice(0, 1) };
    case 'bench':
      return { ...stage, beats: stage.beats.slice(0, 1) };
    case 'sketch':
      return { ...stage, beats: stage.beats.slice(0, 1), drawing: firstPictureOf(stage.drawing) };
  }
}

export const paragraphOf = (scroll: Pick<Scroll, 'paragraphs'>, id: string): Paragraph | undefined =>
  scroll.paragraphs.find((paragraph) => paragraph.id === id);
