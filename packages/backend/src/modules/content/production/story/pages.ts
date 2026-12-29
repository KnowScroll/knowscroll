import type { Staging } from '@knowscroll/scroll-model/stage';
import { staysWithPicture, wordsOfParagraph, type WrittenStory } from './story-writer.js';

/**
 * A story is a picture book. Under one picture stand the paragraph that tells what it shows, and at most two more that stay with it.
 * Whoever makes the pictures works on pages; at the end `underEveryParagraph` gives each paragraph its picture.
 */
export interface Page {
  /** The id of its first paragraph. The picture is named by it. */
  readonly id: string;
  /** The words of its first paragraph, which tell what the picture shows. */
  readonly text: string;
  /** What is read while the picture stays. */
  readonly more: readonly { readonly id: string; readonly text: string }[];
  /** What somebody standing there has before their eyes. */
  readonly see: string;
  /** A quotation is a page of its own: its words fill the screen. */
  readonly quote: boolean;
}

/** The ids of the paragraphs, in order. */
export const paragraphIds = ({ paragraphs }: WrittenStory): readonly string[] =>
  paragraphs.map((_, index) => `p${String(index + 1)}`);

export function pagesOf(story: WrittenStory): readonly Page[] {
  const ids = paragraphIds(story);
  return story.paragraphs.reduce<readonly Page[]>((pages, paragraph, index) => {
    const id = ids[index] ?? '';
    const text = wordsOfParagraph(paragraph);
    const quote = 'quote' in paragraph;
    const page = pages.at(-1);
    return page !== undefined && !quote && staysWithPicture(paragraph)
      ? [...pages.slice(0, -1), { ...page, more: [...page.more, { id, text }] }]
      : [...pages, { id, text, more: [], see: paragraph.see, quote }];
  }, []);
}

/** All the words that are read under one picture. */
export const wordsOfPage = ({ text, more }: Page): string => [text, ...more.map((each) => each.text)].join(' ');

/** The pages as every model that works on the pictures reads them. */
export const pageLines = (pages: readonly Page[]): string =>
  pages
    .map(({ id, text, more, see, quote }) =>
      [
        `${id}${quote ? ' (quotation)' : ''}: ${text}`,
        ...(quote ? [] : [`  [picture: ${see}]`]),
        ...more.map((each) => `  under the same picture: ${each.text}`),
      ].join('\n'),
    )
    .join('\n');

type Stage = Staging['stages'][number];

/** A drawing holds a course for every paragraph of its sketch: one that stays lies where it lay on its page. */
function sketchFor(stage: Extract<Stage, { kind: 'sketch' }>, stays: ReadonlyMap<string, readonly string[]>): Stage {
  const pageOf = stage.beats.flatMap((beat, page) => [beat.p, ...(stays.get(beat.p) ?? [])].map(() => page));
  const firstPlace = (page: number): number => pageOf.indexOf(page);
  return {
    ...stage,
    beats: stage.beats.flatMap((beat) => [beat, ...(stays.get(beat.p) ?? []).map((p) => ({ p, shows: beat.shows }))]),
    drawing: {
      marks: stage.drawing.marks.map((mark) => ({
        ...mark,
        courses: pageOf.map((page, place) => {
          const course = mark.courses[page] ?? null;
          if (typeof course === 'number') return firstPlace(course);
          return course === null || firstPlace(page) === place ? course : firstPlace(page);
        }),
      })),
      names: pageOf.map((page) => stage.drawing.names[page] ?? []),
    },
  };
}

function stageFor(stage: Stage, stays: ReadonlyMap<string, readonly string[]>): Stage {
  const after = (p: string): readonly string[] => stays.get(p) ?? [];
  switch (stage.kind) {
    case 'scene':
      return {
        ...stage,
        beats: stage.beats.flatMap((beat) => [beat, ...after(beat.p).map((p) => ({ p, shot: 'hold' as const }))]),
      };
    case 'map':
      return {
        ...stage,
        beats: stage.beats.flatMap((beat) => {
          const { now: _, number: __, ...still } = beat;
          return [beat, ...after(beat.p).map((p) => ({ ...still, p }))];
        }),
      };
    case 'sketch':
      return sketchFor(stage, stays);
  }
}

/** The pictures of the pages as the reader needs them: one for every paragraph, and it stays while the page is read. */
export function underEveryParagraph(staging: Staging, pages: readonly Page[]): Staging {
  const stays = new Map(pages.map(({ id, more }) => [id, more.map((each) => each.id)]));
  return { ...staging, stages: staging.stages.map((stage) => stageFor(stage, stays)) };
}
