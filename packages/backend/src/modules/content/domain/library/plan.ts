/**
 * Shapes of the library plan: the topic systems, planets and facets KnowScroll holds Scrolls for, and
 * the explanation recipes the generator runs. The plan is code-owned data. The shared concept
 * catalogue (`content-concepts.v1`) is derived from it, so a topic or facet exists only here.
 */

/**
 * The silhouette family the Scene projection draws a system, star or planet with (D-026). It is a
 * cosmetic convention, not classification. Once an object has been drawn its family never changes,
 * so edit these for new systems and planets only.
 */
export const SCENE_FAMILY_NAMES = ['terraced.v1', 'ridged.v1', 'archipelago.v1'] as const;
export type SceneFamilyName = (typeof SCENE_FAMILY_NAMES)[number];

/**
 * The colour of the haze around a system's orange sun in the New Universe (D-077). Scenes keeps its
 * own list of the six and a test keeps the two in step.
 */
export const HAZE_FAMILY_NAMES = ['teal', 'cobalt', 'coral', 'amber', 'pink', 'violet'] as const;
export type HazeFamilyName = (typeof HAZE_FAMILY_NAMES)[number];

/**
 * Earlier wordings of a node's meaning that the current wording only rephrases (D-419). `content catalogue sync` reads it as the
 * author's declaration that certificates decided against the earlier wording stay valid; leave it out when the meaning
 * changes, and they do not. Code checks only that each text was a wording of the node; a person judges that nothing changed.
 */
export interface SameMeaning {
  readonly sameMeaningAs?: readonly string[];
}

/** A kind of angle on a topic (mechanism, example, limitation...), written as a topic-specific id. */
export interface LibraryFacet extends SameMeaning {
  readonly id: string;
  readonly meaning: string;
}

/**
 * The question of a system or a topic (#976, D-490): one sentence ending in "?", shown by a galaxy's black hole. The owner approves
 * the text. `content catalogue sync` stores it (a changed question is a new revision); a node whose plan names none keeps the question
 * the catalogue already has (an operator's `content catalogue set-question`, or a grown topic's), so a missing line is never a decision.
 */
export interface Questioned {
  readonly question?: string;
}

/** A planet: an explored subtopic. Needs at least three recipes over at least two facets to form. */
export interface LibraryTopic extends SameMeaning, Questioned {
  readonly id: string;
  readonly meaning: string;
  /** Overrides the system's family for this planet. Its regions inherit it. */
  readonly sceneFamily?: SceneFamilyName;
  readonly facets: readonly LibraryFacet[];
}

/** A broad domain: the container for related planets and their organising star. */
export interface LibrarySystem extends SameMeaning, Questioned {
  readonly id: string;
  readonly meaning: string;
  /**
   * The family of the system and its star, and the default for its planets. A new system may leave it out: it is then
   * assigned from its id, and repeats are allowed (D-419).
   */
  readonly sceneFamily?: SceneFamilyName;
  /**
   * The haze family of this system. Assigned once with the system's look and never changed, so edit it for new systems only
   * (D-102). A new system may leave it out: it is then assigned from its id, and repeats are allowed once the six are used (D-419).
   */
  readonly haze?: HazeFamilyName;
  readonly topics: readonly LibraryTopic[];
}

/**
 * One explanation unit the generator can write as a Scroll. The record key in the system file is the
 * stable operator key. It says what a Scroll is about and nothing of its form (D-526). Identity (`assetId`, `explanationUnitId`) never changes once a Scroll exists.
 */
export interface LibraryRecipe<Topic extends string = string, Facet extends string = string> {
  /** Stable explanation identity. Shared with a Reel only for the original three recipes. */
  readonly explanationUnitId: string;
  /** Stable asset UUID of the Scroll this recipe produces. */
  readonly assetId: string;
  readonly systemId: string;
  /** The planet this explanation counts toward. */
  readonly topicId: Topic;
  /** The angle this explanation teaches. */
  readonly facetId: Facet;
  /** A second angle the brief explicitly asks the closing section to cover. */
  readonly supportingFacetId?: Facet;
  /** Angle, what to explain and what to avoid. */
  readonly brief: string;
  /** One to three allowlisted public pages the writer may draw on. */
  readonly pages: readonly string[];
  /** Cutroom script name of the matching approved Reel, for the original three recipes only. */
  readonly script?: string;
}

/**
 * The recipes of one system file. The topic and facet ids a recipe may name are typed from the
 * system's own plan, so a misspelt id fails to compile. That a facet belongs to the recipe's topic
 * is checked by the library tests.
 */
export type SystemRecipes<S extends LibrarySystem> = Record<
  string,
  LibraryRecipe<S['topics'][number]['id'], S['topics'][number]['facets'][number]['id']>
>;
