import { checkStaging, saysNumber, saysWords } from '@knowscroll/scroll-model/admission';
import type { Course, SceneBeat, Staging } from '@knowscroll/scroll-model/stage';
import type { Page } from './pages.js';
import { withHolds } from './stage-fit.js';

/** The pictures of a story whose words have changed since: pages went, ids moved up, a number is not said any more. */
type Stage = Staging['stages'][number];
type Scene = Extract<Stage, { kind: 'scene' }>;
type Sketch = Extract<Stage, { kind: 'sketch' }>;

/** A page that holds the picture of one that goes is the first to show it now. */
function withoutHeld(stage: Scene, gone: ReadonlySet<string>): readonly SceneBeat[] {
  let shown: SceneBeat | null = null;
  return stage.beats.map((beat) => {
    if (beat.shot === 'quote') return beat;
    if (beat.shot !== 'hold') {
      shown = beat;
      return beat;
    }
    if (shown === null || gone.has(beat.p) || !gone.has(shown.p)) return beat;
    const { number: _number, label: _label, now: _now, light: _light, weather: _weather, ...picture } = shown;
    const { shot: _shot, ...own } = beat;
    shown = { ...picture, ...own };
    return shown;
  });
}

/** What changed in a picture that goes has still happened when the next one is seen. */
function sceneWithout(stage: Scene, gone: ReadonlySet<string>): Scene {
  let passed: Pick<SceneBeat, 'now' | 'light' | 'weather'> = {};
  const beats = withoutHeld(stage, gone).flatMap((beat): SceneBeat[] => {
    const { now, light = passed.light, weather = passed.weather } = beat;
    const all = { ...passed.now, ...now };
    const changed = {
      ...(Object.keys(all).length === 0 ? {} : { now: all }),
      ...(light === undefined ? {} : { light }),
      ...(weather === undefined ? {} : { weather }),
    };
    passed = gone.has(beat.p) ? changed : {};
    return gone.has(beat.p) ? [] : [{ ...beat, ...changed }];
  });
  return { ...stage, beats };
}

/** A course that says "as in the third picture" says so of a place that may have moved up, or of a picture that is gone. */
function sketchWithout(stage: Sketch, gone: ReadonlySet<string>): Sketch {
  const left = stage.beats.flatMap(({ p }, index) => (gone.has(p) ? [] : [index]));
  const coursesOf = (courses: readonly Course[]): Course[] => {
    const lies = (index: number): number => {
      const course = courses[index];
      return typeof course === 'number' ? lies(course) : index;
    };
    const firstWith = new Map<number, number>();
    return left.map((index, place): Course => {
      const at = lies(index);
      const course = courses[at] ?? null;
      const before = firstWith.get(at);
      if (course === null || before !== undefined) return before ?? null;
      firstWith.set(at, place);
      return course;
    });
  };
  // A mark that is in none of the pictures that are left has nothing to draw.
  const marks = stage.drawing.marks
    .map((mark) => ({ ...mark, courses: coursesOf(mark.courses) }))
    .filter(({ courses }) => courses.some((course) => course !== null));
  return {
    ...stage,
    thread: stage.thread && marks.some(({ tone }) => tone === 'thread'),
    beats: stage.beats.filter(({ p }) => !gone.has(p)),
    drawing: {
      marks,
      names: left.map((index) => stage.drawing.names[index] ?? []),
    },
  };
}

function stageWithout(stage: Stage, gone: ReadonlySet<string>): Stage {
  switch (stage.kind) {
    case 'scene':
      return sceneWithout(stage, gone);
    case 'map':
      return { ...stage, beats: stage.beats.filter(({ p }) => !gone.has(p)) };
    case 'sketch':
      return sketchWithout(stage, gone);
  }
}

/** The words of a picture are words of the text: a number or a name that the text has lost goes from the picture too. */
function wordsLeft(
  { number, label }: Pick<SceneBeat, 'number' | 'label'>,
  page: Page | undefined,
  whole: string,
): Pick<SceneBeat, 'number' | 'label'> {
  const text = page?.text ?? '';
  return {
    ...(number !== undefined && saysNumber(text, number) && saysWords(text, number) ? { number } : {}),
    ...(label !== undefined && saysWords(whole, label.text) ? { label } : {}),
  };
}

function inWordsOf(stage: Stage, pages: ReadonlyMap<string, Page>, whole: string): Stage {
  switch (stage.kind) {
    case 'scene':
      // Two pictures that only a page between them, a number or a name told apart are one that stays.
      return withHolds({
        ...stage,
        beats: stage.beats.map(({ number, label, ...beat }) => ({
          ...beat,
          ...wordsLeft({ number, label }, pages.get(beat.p), whole),
        })),
      });
    case 'map':
      return {
        ...stage,
        beats: stage.beats.map(({ number, label, ...beat }) => ({
          ...beat,
          ...wordsLeft({ number, label }, pages.get(beat.p), whole),
        })),
      };
    case 'sketch':
      return {
        ...stage,
        beats: stage.beats.map(({ number, ...beat }) => ({
          ...beat,
          ...wordsLeft({ number }, pages.get(beat.p), whole),
        })),
        drawing: {
          ...stage.drawing,
          names: stage.drawing.names.map((names) => names.filter(({ text }) => saysWords(whole, text))),
        },
      };
  }
}

function renamed(stage: Stage, idOf: (p: string) => string): Stage {
  switch (stage.kind) {
    case 'scene':
      return { ...stage, beats: stage.beats.map((beat) => ({ ...beat, p: idOf(beat.p) })) };
    case 'map':
      return { ...stage, beats: stage.beats.map((beat) => ({ ...beat, p: idOf(beat.p) })) };
    case 'sketch':
      return { ...stage, beats: stage.beats.map((beat) => ({ ...beat, p: idOf(beat.p) })) };
  }
}

/**
 * The pictures for the story as it is told now. `left` names the pages that are left by the ids they had; they are the `pages` of now, in
 * the same order. Null when the pictures that are left do not make a story any more: the yellow thing is gone from the end, say.
 */
export function followWords(
  staging: Staging,
  left: readonly string[],
  now: { readonly title: string; readonly pages: readonly Page[] },
): Staging | null {
  const { title, pages } = now;
  const ids = new Map(left.map((id, index) => [id, pages[index]?.id ?? id]));
  const gone = new Set(staging.stages.flatMap(({ beats }) => beats.map(({ p }) => p)).filter((p) => !ids.has(p)));
  const whole = [title, ...pages.map(({ text }) => text)].join('\n');
  const byId = new Map(pages.map((page) => [page.id, page]));
  const stages = staging.stages
    .map((stage) => stageWithout(stage, gone))
    .filter(({ beats }) => beats.length > 0)
    .map((stage) =>
      inWordsOf(
        renamed(stage, (p) => ids.get(p) ?? p),
        byId,
        whole,
      ),
    );
  const shown = new Set(
    stages.flatMap((stage) =>
      stage.kind === 'scene'
        ? Object.values(stage.things).flatMap((each) => ('drawn' in each ? [each.drawn] : []))
        : [],
    ),
  );
  const drawings = staging.drawings.filter(({ id }) => shown.has(id));
  const checked = checkStaging({ ...staging, stages, drawings }, whole, pages);
  return checked.ok ? checked.staging : null;
}
