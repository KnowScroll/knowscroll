/**
 * What a recipe told the writers of the document v3 before they began: the kind of essay, its sections and its pictures. A recipe says none
 * of it since D-526, because a story's own steps decide its form, so {@link OLD_PLANS} is empty in the product and a writer of that form
 * refuses every recipe. The tests of those writers fill it. The file goes with the writers.
 */

/** The common wrong idea a Scroll teaches against. A label counts only once a person has `reviewed` it against its source. */
export type PlanMisconception =
  | {
      readonly kind: 'myth';
      readonly claim: string;
      readonly source: { readonly label: string; readonly reviewed: boolean };
    }
  | { readonly kind: 'none' };

/** The kinds of picture a plan may name: scroll-model's `ORIGINAL_PICTURE_KINDS`, which a test keeps in step. */
export const PICTURE_KIND_IDS = ['statement', 'flow', 'cycle', 'grid', 'chart', 'plan'] as const;
export type PictureKindId = (typeof PICTURE_KIND_IDS)[number];

/** The kinds of essay a document v3 is: scroll-model's `SCROLL_SHAPES`, which a test keeps in step. */
export const SCROLL_SHAPE_IDS = ['argument', 'mechanism', 'story'] as const;

export interface ScrollV3Plan {
  readonly shape: (typeof SCROLL_SHAPE_IDS)[number];
  /** One short line per section, in reading order: two or three. */
  readonly sections: readonly string[];
  /** One to three pictures, each a kind and what it is there to show. Without them the writer picks the kinds. */
  readonly pictures?: readonly { readonly kind: PictureKindId; readonly purpose: string }[];
  readonly misconception: PlanMisconception;
}

/** The plans by recipe key. Only a test adds one. */
export const OLD_PLANS = new Map<string, ScrollV3Plan>();

/** Why a writer of the document v3 may not write a recipe, or `undefined`: it has no plan, or a person has not reviewed the plan's source (D-129). */
export function oldPlanRefusalOf(key: string): 'recipe_plan_not_v3' | 'misconception_source_unreviewed' | undefined {
  const misconception = OLD_PLANS.get(key)?.misconception;
  if (misconception === undefined) return 'recipe_plan_not_v3';
  return misconception.kind === 'myth' && !misconception.source.reviewed
    ? 'misconception_source_unreviewed'
    : undefined;
}
