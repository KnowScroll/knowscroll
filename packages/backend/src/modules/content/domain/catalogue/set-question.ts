import type { ReleaseChange } from './release.js';
import { isCatalogueQuestion } from './question.js';
import type { CatalogueSnapshot } from './snapshot.js';

/** What `content catalogue set-question` decides for one node. Codes only: a refusal never carries the text it refused. */
export type SetQuestionDecision =
  /** A release of this one change sets or changes the question; its label, meaning, look and place stay as they are. */
  | { readonly kind: 'change'; readonly change: ReleaseChange }
  /** The node already has exactly this question. */
  | { readonly kind: 'unchanged' }
  | {
      readonly kind: 'refused';
      readonly code: 'node_missing' | 'question_on_facet' | 'node_retired' | 'question_shape';
    };

/**
 * Decides how to set or change one node's question (#976, D-490). Pure. A facet never has a question and a retired node is not changed;
 * a text that is not one short question is refused here, before a release is planned (the release checks it again). The node's label,
 * meaning, silhouette and haze are carried over unchanged, so only the question is new in the revision it makes.
 */
export function decideSetQuestion(snapshot: CatalogueSnapshot, nodeId: string, question: string): SetQuestionDecision {
  const concept = snapshot.concept(nodeId);
  // `concept` finds systems and topics only; a node `has` knows but `concept` does not is a facet.
  if (concept === undefined)
    return { kind: 'refused', code: snapshot.has(nodeId) ? 'question_on_facet' : 'node_missing' };
  if (concept.retired) return { kind: 'refused', code: 'node_retired' };
  if (!isCatalogueQuestion(question)) return { kind: 'refused', code: 'question_shape' };
  if (concept.question === question) return { kind: 'unchanged' };
  return {
    kind: 'change',
    change: {
      kind: 'revise',
      draft: {
        id: concept.id,
        kind: concept.kind,
        parentId: concept.parent,
        label: concept.label,
        meaning: concept.meaning,
        question,
        sceneFamily: concept.sceneFamily,
        haze: concept.haze,
        sameMeaningAs: [],
      },
    },
  };
}
