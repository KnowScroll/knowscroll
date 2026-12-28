import { boundsOf } from '../drawing.js';
import type { BenchStage, Move } from '../language.js';
import type { Faults } from './fault.js';

/** An object that fills less than this much of the sheet, in width or in height, is too small to see on a phone. */
const LEAST_REACH = 62;
/** How far a part may go over the edge of the sheet. */
const OVER_THE_EDGE = 12;

export function checkBench(stage: BenchStage, faults: Faults): void {
  const ids = stage.parts.map((part) => part.id);
  faults.at('parts').need(new Set(ids).size === ids.length, 'two parts have the same id');
  const whole = boundsOf(stage.parts.flatMap((part) => part.strokes));
  const reach = Math.max(whole.right - whole.left, whole.bottom - whole.top);
  faults
    .at('parts')
    .need(
      reach >= LEAST_REACH,
      `the object is small: let it fill the sheet, about 80 of the 100 units, and not ${Math.round(reach)}`,
    );
  stage.beats.forEach((beat, index) => {
    const where = faults.at('beats', index);
    beat.moves?.forEach((move, at) => checkMove(stage, move, where.at('moves', at)));
    if (beat.close !== undefined)
      where.at('close').need(ids.includes(beat.close), `there is no part "${beat.close}"`, ids);
  });
}

function checkMove(stage: BenchStage, move: Move, faults: Faults): void {
  const part = stage.parts.find((candidate) => candidate.id === move.part);
  if (part === undefined) {
    return faults.at('part').add(
      `there is no part "${move.part}"`,
      stage.parts.map((candidate) => candidate.id),
    );
  }
  if (move.do === 'slide') {
    const bounds = boundsOf(part.strokes);
    const inside =
      bounds.left + move.right > -OVER_THE_EDGE &&
      bounds.right + move.right < 100 + OVER_THE_EDGE &&
      bounds.top + move.down > -OVER_THE_EDGE &&
      bounds.bottom + move.down < 100 + OVER_THE_EDGE;
    // A key waits beside the lock before it goes in: whole outside is a place too, but half cut off by the edge is a fault.
    const waits = bounds.left + move.right >= 100 || bounds.right + move.right <= 0 || bounds.bottom + move.down <= 0;
    faults.need(
      inside || waits,
      `"${move.part}" is cut off by the edge of the sheet: right and down are counted from where it was drawn`,
    );
  }
  if (move.do === 'bend') {
    const lines = part.strokes.filter((stroke) => stroke.draw === 'line');
    const line = lines[0];
    if (line === undefined || lines.length > 1)
      return faults.add(`only a part with exactly one line can bend, and "${move.part}" has ${lines.length}`);
    faults
      .at('points')
      .need(
        line.points.length === move.points.length,
        `the line has ${line.points.length} points: give it ${line.points.length} again, not ${move.points.length}`,
      );
  }
}
