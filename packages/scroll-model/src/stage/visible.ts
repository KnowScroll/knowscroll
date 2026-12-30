import type { SceneBeat, SceneStage } from './language.js';

/** The things a beat names, by slot. A `hold` or a `quote` names none: what stood there stays. */
export function slotsOf(beat: SceneBeat): Readonly<Record<string, string>> {
  switch (beat.shot) {
    case 'alone':
    case 'many':
    case 'close':
    case 'in-hand':
      return { main: beat.main };
    case 'meet':
      return { left: beat.left, right: beat.right };
    case 'approach':
      return { main: beat.main, from: beat.from };
    case 'beside':
      return { main: beat.main, small: beat.small };
    case 'wide':
    case 'line-up':
      return Object.fromEntries(beat.things.map((id, index) => [`things.${index}`, id]));
    case 'share':
    case 'quote':
    case 'hold':
      return {};
  }
}

/** The ids in the picture of each beat, with what a `hold` keeps. */
export function visibleIn(stage: SceneStage): readonly ReadonlySet<string>[] {
  let shown: ReadonlySet<string> = new Set();
  return stage.beats.map((beat) => {
    if (beat.shot !== 'hold' && beat.shot !== 'quote') shown = new Set(Object.values(slotsOf(beat)));
    return shown;
  });
}
