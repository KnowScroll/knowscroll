import type { LibraryRecipe } from './plan.js';

/**
 * Recipes that live in the database (`content.recipes`) rather than in the code-owned library plan (#674, D-412).
 *
 * A generated recipe becomes a story like a recipe of the code, and is held for an operator's read before anyone is served it (D-138). Its key
 * always starts with `gen-`. That one reserved prefix is how every place that only holds a key (a job payload, a production run row) tells a
 * generated recipe from a code recipe without a lookup. A library test keeps every code key off the prefix.
 */
export const GENERATED_RECIPE_PREFIX = 'gen-';
export type GeneratedRecipeKey = `gen-${string}`;

/** The key shape SQL checks (migration 0045) with the reserved prefix, at most 64 characters. */
const GENERATED_KEY = /^gen-[a-z0-9]+(?:-[a-z0-9]+)*$/u;
export const MAX_RECIPE_KEY_LENGTH = 64;

export const isGeneratedRecipeKey = (key: string): key is GeneratedRecipeKey =>
  key.length <= MAX_RECIPE_KEY_LENGTH && GENERATED_KEY.test(key);

/** Where a stored recipe came from: the code plan (an import, a later slice) or a model's proposal that code accepted. */
export const RECIPE_ORIGINS = ['code', 'proposal'] as const;
export type RecipeOrigin = (typeof RECIPE_ORIGINS)[number];

/**
 * Where a stored recipe stands. `checked`: accepted by the draft checks, nothing sent yet. `queued`: a production job exists.
 * `produced`: a Scroll was stored for it (held, served or rejected: the review gate and the job's own state say which).
 * `retired`: never chosen again.
 */
export const RECIPE_STATUSES = ['checked', 'queued', 'produced', 'retired'] as const;
export type RecipeStatus = (typeof RECIPE_STATUSES)[number];

/**
 * One recipe as the `RecipeBook` hands it out: the library's facts plus its key, where it came from and, for a stored
 * recipe, where it stands. A code recipe has no status: it is always usable.
 */
export type BookRecipe = LibraryRecipe & {
  readonly key: string;
  readonly origin: RecipeOrigin;
  /** A short human name. A code recipe's is made from its key. */
  readonly title: string;
  readonly status?: RecipeStatus;
};

/** The words of a key as a title: `industrial-causes` is "Industrial causes". */
export function titleOfKey(key: string): string {
  const words = key.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const SLUG_MAX = 40;

/** Lower-case letters and digits joined by single hyphens, cut at a hyphen so that no word is split. */
function slugOf(text: string): string {
  const slug = text
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '');
  if (slug.length <= SLUG_MAX) return slug;
  const cut = slug.slice(0, SLUG_MAX);
  const boundary = cut.lastIndexOf('-');
  return (boundary > 8 ? cut.slice(0, boundary) : cut).replaceAll(/-+$/gu, '');
}

/**
 * The key of a proposed recipe, derived by code from the facts that make it the same recipe: the planet, the facet and the
 * title. The same draft always gets the same key, so a repeated proposal meets the unique key instead of making a second
 * recipe. `sha256Hex` is injected because domain code does no hashing of its own.
 */
export function generatedKeyOf(
  draft: { readonly topicId: string; readonly facetId: string; readonly title: string },
  sha256Hex: (text: string) => string,
): GeneratedRecipeKey {
  const identity = `${draft.topicId}\n${draft.facetId}\n${draft.title.trim().toLowerCase()}`;
  const slug = slugOf(draft.title);
  return `${GENERATED_RECIPE_PREFIX}${slug === '' ? 'recipe' : slug}-${sha256Hex(identity).slice(0, 8)}`;
}

/** The explanation identity of a generated recipe, derived from its key and never chosen by hand. */
export const generatedUnitIdOf = (key: GeneratedRecipeKey): string => `${key}-v1`;
