// The one Scroll of the fixture world: the sample story `homepage.json` with a labelled fixture passage under every paragraph, stored
// by the release tree's own code, as the worker stores a story it has made. Test data, never product content.
import { randomUUID } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SAMPLE = new URL('../../../../packages/scroll-model/fixtures/documents/homepage.json', import.meta.url);
const TOPIC = 'computing.web-requests';

const evidenceOf = (paragraphs) => ({
  claims: paragraphs.map(({ id, text }) => ({
    claimId: `claim-${id}`,
    statement: text,
    quote: `Fixture passage. ${text}`,
    sourceId: 'source-fixture',
    truthState: 'documented',
  })),
  sources: [
    {
      sourceId: 'source-fixture',
      title: 'Fixture page',
      url: 'https://example.org/fixture',
      snapshotSha256: 'a'.repeat(64),
      retrievedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  citations: paragraphs.map(({ id }) => ({ partId: id, claimIds: [`claim-${id}`] })),
  checks: [],
  production: { kind: 'authored-editorial', reference: 'fixture-story' },
});

/** Stores the story in this database. `release` is the folder of the deployed release trees. */
export async function storeStarterStory({ release, databaseUrl }) {
  // The folder is a link into the store, beside which the packages it needs are found.
  const backend = await realpath(join(release, 'api/node_modules/@knowscroll/backend/dist'));
  const built = (path) => import(pathToFileURL(join(backend, `${path}.js`)).href);
  const { createDatabase } = await built('infrastructure/postgres/index');
  const { compileScroll } = await built('modules/content/adapters/compiled-scroll');
  const { makeAdmissionStore } = await built('modules/content/adapters/postgres-store');

  const model = createRequire(join(backend, 'index.js')).resolve('@knowscroll/scroll-model');
  const { Scroll } = await import(pathToFileURL(model).href);

  const { integrity: _seal, ...sample } = Scroll.parse(JSON.parse(await readFile(SAMPLE, 'utf8')));
  const assetId = randomUUID();
  const compiled = compileScroll({ ...sample, assetId, revision: 1 }, evidenceOf(sample.paragraphs));
  if (compiled.kind === 'refused')
    throw new Error(`the starter story is refused: ${JSON.stringify(compiled.issues.slice(0, 5))}`);

  const database = createDatabase(
    { url: databaseUrl, poolMax: 1, applicationName: 'native-fixture', statementTimeoutMs: 30_000 },
    { onIdleClientError: (error) => process.stderr.write(`${error.message}\n`) },
  );
  try {
    const store = makeAdmissionStore(database.db);
    await store.inAdmission((tx) =>
      store.storeRevision(tx, {
        assetId,
        revision: 1,
        provenanceKind: 'authored_editorial',
        compiled,
        createsAsset: true,
      }),
    );
    // Discovery offers only what has a topic.
    await database.db
      .insertInto('content.encounter_topics')
      .values({ asset_id: assetId, asset_revision: 1, topic_id: TOPIC, role: 'primary', weight: 0.8 })
      .execute();
  } finally {
    await database.close();
  }
}
