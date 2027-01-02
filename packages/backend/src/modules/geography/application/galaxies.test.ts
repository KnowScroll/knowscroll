import { describe, expect, it } from 'vitest';
import { fixtureSnapshot } from '../../content/public.js';
import { requiredChanges } from '../domain/formation.js';
import { GALAXY_RULE_VERSION } from '../domain/galaxy.js';
import { NOW, World, planetReadings } from '../adapters/world.fixture.js';
import { applyProposal, commitEvaluation } from './apply.js';
import { evaluationOf, prepareGeography } from './context.js';
import { promoteSubjects } from './galaxies.js';

/**
 * The galaxy promotion at the Cartographer's apply (#975, D-492), over the in-memory world: authored readings of a fixture
 * catalogue, the real prepare and apply code, no model. The rule itself is in `domain/galaxy.test.ts`.
 */
const SYSTEM = 'astro';
const topicIds = (count: number) => Array.from({ length: count }, (_, at) => `${SYSTEM}.t${at + 1}`);
const concepts = (count: number) => [
  { id: SYSTEM, parent: null },
  ...topicIds(count).map((id) => ({ id, parent: SYSTEM, facets: [`${id}.one`, `${id}.two`, `${id}.three`] })),
];
/** Six servable topics in release 1: by the rule, a galaxy needs 5 planets. */
const six = () => fixtureSnapshot(concepts(6), 1);

/** Runs the rules, over every dirty topic, until none is: as the Cartographer's apply runs them, with no model. */
async function runRules(world: World): Promise<void> {
  const ports = world.ports();
  for (let runs = 0; runs < 60 && world.eligibleDirty().length > 0; runs += 1) {
    const prepared = await prepareGeography(ports, world.cap(), { kind: 'dirty' });
    if (prepared.kind === 'unavailable') throw new Error(`CI refusal ${prepared.reason}`);
    const { context } = prepared;
    const rules = requiredChanges(context.facts);
    if (rules.operations.length) {
      const applied = await applyProposal(ports, world.cap(), undefined, context, rules, () => Promise.resolve());
      if (applied.kind === 'refused') throw new Error(`CI apply refused ${applied.reason}`);
    } else
      await commitEvaluation(ports, world.cap().personal, context.facts, evaluationOf(context), { clearDirty: true });
  }
}
const planets = (world: World) => [...world.objects.values()].filter((place) => place.kind === 'planet');
const readTopics = async (world: World, ids: readonly string[]) => {
  for (const id of ids) world.read(...planetReadings(world.catalogue, id));
  await runRules(world);
};

describe('promotion at apply (D-492)', () => {
  it('writes one galaxy when the planets reach N, with the rule and the numbers in force', async () => {
    const world = new World({ snapshot: six() });
    await readTopics(world, topicIds(6).slice(0, 4));
    expect(planets(world)).toHaveLength(4);
    expect(world.galaxies.size).toBe(0);

    await readTopics(world, [topicIds(6)[4]!]);
    expect(planets(world)).toHaveLength(5);
    const [system] = [...world.objects.values()].filter((place) => place.kind === 'system');
    const written = [...world.galaxies.values()];
    expect(Number.isNaN(Date.parse(written[0]!.formedAt))).toBe(false);
    expect(written).toEqual([
      {
        systemObjectId: system!.id,
        formedAt: written[0]!.formedAt,
        revision: world.state.revision,
        ruleVersion: GALAXY_RULE_VERSION,
        planetsRequired: 5,
        planetsAtFormation: 5,
      },
    ]);
  });

  it('writes it once, however many deltas follow', async () => {
    const world = new World({ snapshot: six() });
    await readTopics(world, topicIds(6).slice(0, 5));
    const written = [...world.galaxies.values()];
    expect(written).toHaveLength(1);
    await readTopics(world, [topicIds(6)[5]!]);
    expect(planets(world)).toHaveLength(6);
    expect([...world.galaxies.values()]).toEqual(written);
  });

  it('forms no galaxy for a subject with fewer than 4 servable topics, however much is read', async () => {
    const world = new World({ snapshot: fixtureSnapshot(concepts(3), 1) });
    await readTopics(world, topicIds(3));
    expect(planets(world)).toHaveLength(3);
    expect(world.galaxies.size).toBe(0);
  });

  it('counts a topic still waiting for supply as not servable, so it does not raise N', async () => {
    // Six topics, two of them waiting: four are servable, so N is 3.
    const world = new World({
      snapshot: fixtureSnapshot(concepts(6), 1, { waiting: ['astro.t5', 'astro.t6'] }),
    });
    await readTopics(world, topicIds(6).slice(0, 3));
    expect([...world.galaxies.values()].map((g) => g.planetsRequired)).toEqual([3]);
  });

  it('takes a lowered N at the next structural delta, and counts the planets of a topic a release retired', async () => {
    const world = new World({ snapshot: six() });
    await readTopics(world, topicIds(6).slice(0, 3));
    expect(world.galaxies.size).toBe(0);
    // Release 2 retires a topic the person already formed and sets an override of 3: the three planets already reach it.
    world.release(fixtureSnapshot(concepts(6), 2, { retired: ['astro.t1'] }, { [SYSTEM]: { galaxyPlanets: 3 } }));
    // Nothing is applied yet, so nothing changes yet.
    expect(world.galaxies.size).toBe(0);
    await readTopics(world, [topicIds(6)[3]!]);
    expect(planets(world)).toHaveLength(4);
    expect([...world.galaxies.values()]).toEqual([
      expect.objectContaining({ planetsRequired: 3, planetsAtFormation: 4 }),
    ]);
  });

  it('never promotes on a delta that only sets activity, and promotes at the next one that changes structure', async () => {
    const world = new World({ snapshot: six() });
    await readTopics(world, topicIds(6).slice(0, 4));
    expect(world.galaxies.size).toBe(0);
    // A release lowers the number to 3: the four planets already reach it.
    world.release(fixtureSnapshot(concepts(6), 2, {}, { [SYSTEM]: { galaxyPlanets: 3 } }));
    // Forty days pass with no reading: every place goes quiet. That delta sets activity and nothing else.
    const before = world.state;
    world.now = new Date(Date.parse(world.now) + 40 * 86_400_000).toISOString();
    for (const topic of topicIds(6).slice(0, 4)) world.touch(topic);
    await runRules(world);
    expect(world.state.activityRevision).toBeGreaterThan(before.activityRevision);
    expect(world.state.structureRevision).toBe(before.structureRevision);
    expect(world.galaxies.size).toBe(0);
    // The next delta that changes structure promotes.
    await readTopics(world, [topicIds(6)[4]!]);
    expect(world.state.structureRevision).toBeGreaterThan(before.structureRevision);
    expect([...world.galaxies.values()]).toEqual([
      expect.objectContaining({ planetsRequired: 3, planetsAtFormation: 5 }),
    ]);
  });

  it('never undoes a galaxy when N is raised, set to never or the topics are retired', async () => {
    const world = new World({ snapshot: six() });
    await readTopics(world, topicIds(6).slice(0, 5));
    const written = [...world.galaxies.values()];
    expect(written).toHaveLength(1);
    world.release(
      fixtureSnapshot(concepts(6), 2, { retired: topicIds(6).slice(0, 4) }, { [SYSTEM]: { galaxyPlanets: 0 } }),
    );
    await readTopics(world, [topicIds(6)[5]!]);
    expect([...world.galaxies.values()]).toEqual(written);
  });

  it('honours an override of 2 on a subject of two topics, and an override of never', async () => {
    const small = new World({ snapshot: fixtureSnapshot(concepts(2), 1, {}, { [SYSTEM]: { galaxyPlanets: 2 } }) });
    await readTopics(small, topicIds(2));
    expect([...small.galaxies.values()]).toEqual([expect.objectContaining({ planetsRequired: 2 })]);

    const never = new World({ snapshot: fixtureSnapshot(concepts(6), 1, {}, { [SYSTEM]: { galaxyPlanets: 0 } }) });
    await readTopics(never, topicIds(6));
    expect(never.galaxies.size).toBe(0);
  });

  it('touches no place: the stored places are the same with or without the promotion', async () => {
    const world = new World({ snapshot: six() });
    await readTopics(world, topicIds(6).slice(0, 5));
    const before = JSON.stringify([...world.objects.entries()]);
    const ports = world.ports();
    // A second call has nothing to write and changes nothing.
    expect(await promoteSubjects(ports, world.cap().personal, world.catalogue, { revision: 99, recordedAt: NOW })).toBe(
      0,
    );
    expect(JSON.stringify([...world.objects.entries()])).toBe(before);
  });
});
