import { isOfYear, lookInYear, type SceneFrame, yearsOf } from '@knowscroll/scroll-model/stage';

/** What a scene tells about its time. */
export type When = Pick<SceneFrame, 'year' | 'ofToday'>;

const OF_TODAY = ['modern-man', 'modern-woman', 'modern-shopper', 'modern-man', 'modern-woman'] as const;

/** Whether a figure was to be met in that year, by the same table that holds the things of a story to their time. */
export const fits = (look: string, year: number): boolean => isOfYear(yearsOf('person', look), year);

/**
 * The people nobody in the story names, dressed for its year: each in the clothes of that time, and whoever has none for it stays
 * away. A scene that gives no time keeps the cast it was asked for.
 */
export function castOfYear(cast: readonly string[], { year, ofToday }: When): readonly string[] {
  if (ofToday || (year !== undefined && year > 1950)) return OF_TODAY;
  if (year === undefined) return cast;
  return cast.map((look) => lookInYear('person', look, year) ?? look).filter((look) => fits(look, year));
}
