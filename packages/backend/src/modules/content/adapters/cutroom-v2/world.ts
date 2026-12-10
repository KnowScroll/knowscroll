import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import type { CutroomV2World } from '../../application/cutroom-v2/ports.js';
import { ScrollProvenanceV3ClaimsSchema } from '../../domain/cutroom-v2/twin.js';
import { notUnderReview } from '../review-gate-sql.js';
import { recipeBookOf } from '../stored-recipes.js';

/** What the connector reads of this world's shared content: the recipe, the twin Scroll as served now, and the database's name. */
export function postgresCutroomV2World(db: Kysely<Database>): CutroomV2World {
  return {
    async recipeOf(key) {
      const recipe = await recipeBookOf(db).get(key);
      return recipe === undefined
        ? undefined
        : {
            assetId: recipe.assetId,
            explanationUnitId: recipe.explanationUnitId,
            topicId: recipe.topicId,
            facetId: recipe.facetId,
            supportingFacetId: recipe.supportingFacetId,
          };
    },

    async twinOf(assetId) {
      const { rows } = await sql<{
        revision: number;
        explanation_unit_id: string;
        title: string;
        dek: string;
        provenance: unknown;
      }>`select a.revision, r.explanation_unit_id, r.document->>'title' as title, r.document->>'dek' as dek, p.provenance
        from content.assets a
        join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision
        join content.asset_provenance p on p.asset_id = r.asset_id and p.revision = r.revision
        where a.id = ${assetId}::uuid and a.kind = 'scroll' and a.status = 'admitted'
          and r.document_version = 'scroll-document.v3' and p.provenance_version = 'scroll-provenance.v3'
          and r.document->'framing'->>'kind' = 'factual' and ${notUnderReview('r.asset_id', 'r.revision')}`.execute(db);
      const row = rows[0];
      const claims = ScrollProvenanceV3ClaimsSchema.safeParse(row?.provenance);
      if (row === undefined || !claims.success) return undefined;
      return {
        assetId,
        revision: row.revision,
        explanationUnitId: row.explanation_unit_id,
        title: row.title,
        dek: row.dek,
        claims: claims.data.claims,
      };
    },

    async fixtureDatabase() {
      const { rows } = await sql<{ name: string }>`select current_database() as name`.execute(db);
      return /^(ks_it_|knowscroll_fixture_)/.test(rows[0]?.name ?? '');
    },
  };
}
