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

    async libraryCandidates(takes) {
      // Code recipes live in TypeScript and stored ones in `content.recipes`: the book lists both. One recipe per unit, the first.
      const seen = new Set<string>();
      const recipes = (await recipeBookOf(db).all()).filter((recipe) => {
        if (recipe.status === 'retired' || seen.has(recipe.explanationUnitId)) return false;
        seen.add(recipe.explanationUnitId);
        return true;
      });
      if (recipes.length === 0) return [];
      const listed = JSON.stringify(
        recipes.map((recipe) => ({ key: recipe.key, asset_id: recipe.assetId, unit: recipe.explanationUnitId })),
      );
      const { rows } = await sql<{ key: string }>`select l.key
        from jsonb_to_recordset(${listed}::jsonb) as l(key text, asset_id uuid, unit text)
        join content.assets a on a.id = l.asset_id and a.kind = 'scroll' and a.status = 'admitted'
        join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision
        join content.asset_provenance p on p.asset_id = r.asset_id and p.revision = r.revision
        where r.document_version = 'scroll-document.v3' and p.provenance_version = 'scroll-provenance.v3'
          and r.document->'framing'->>'kind' = 'factual' and r.explanation_unit_id = l.unit
          and ${notUnderReview('r.asset_id', 'r.revision')}
          and not exists (select 1 from content.assets reel
            join content.asset_revisions rr on rr.asset_id = reel.id and rr.revision = reel.revision
            where reel.kind = 'reel' and reel.status = 'admitted' and rr.explanation_unit_id = l.unit
              and rr.document_version = 'reel-document.v1'
              and coalesce((rr.document ->> 'fixture')::boolean, false) = false
              and (rr.document ->> 'durationMs') ~ '^[0-9]{4,7}$'
              and ${notUnderReview('rr.asset_id', 'rr.revision')})
          and (select count(*) from content.cutroom_v2_attempts t
            join content.cutroom_v2_orders o on o.id = t.order_id
            where o.recipe_key = l.key and (t.job_status is not null or t.state = 'refused')) < ${takes}::int
        order by a.created_at, a.id, l.key`.execute(db);
      return rows.map((row) => row.key);
    },

    async fixtureDatabase() {
      const { rows } = await sql<{ name: string }>`select current_database() as name`.execute(db);
      return /^(ks_it_|knowscroll_fixture_)/.test(rows[0]?.name ?? '');
    },
  };
}
