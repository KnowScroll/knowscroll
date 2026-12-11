import { expect } from 'vitest';
import { defineLab } from './lab.js';
import {
  focusedDeepReader,
  galaxyReader,
  linkReaderExoplanets,
  linkReaderScrolls,
  sideBySideNeighbour,
  topicSwitcher,
} from './personas.js';

/**
 * The readers who go deep, so places form: a reader who follows links to three Scrolls of one planet (a planet must
 * form), one who finishes a topic and returns to it (the Planner then asks Supply for more of it), an explicit topic switcher who opens a region of their map, and a focused deep reader beside a neighbour who
 * likes and saves (their rows must never change each other's). The galaxy reader reads every Scroll of Machine learning, which has four
 * topics in release 1, so the subject becomes their galaxy at the third planet (D-489); its outcome is stated.
 */
defineLab({
  group: 'formation',
  solo: [linkReaderScrolls, linkReaderExoplanets, topicSwitcher, galaxyReader],
  sideBySide: [focusedDeepReader, sideBySideNeighbour],
  outcomes: (results) => {
    const reader = results.find((result) => result.run.spec.id === 'galaxy-reader')!;
    const last = reader.run.formation.at(-1)!.galaxies;
    // Every Scroll of the subject was read and qualified, so all four of its planets formed and the subject became a galaxy, once.
    expect(reader.run.encounters.every((encounter) => encounter.qualification === 'qualified')).toBe(true);
    expect(reader.db.places.filter((key) => key.startsWith('planet:machine-learning.'))).toHaveLength(4);
    expect(last.galaxies).toHaveLength(1);
    const [galaxy] = last.galaxies;
    expect(last.places.find((place) => place.id === galaxy!.systemId)?.conceptId).toBe('machine-learning');
    expect(galaxy).toMatchObject({ planetsRequired: 3, ruleVersion: 'galaxy-rule.v1' });
    expect(galaxy!.planetsAtFormation).toBeGreaterThanOrEqual(3);
    // It was written part way through the session, with Scrolls still to read, so what came after was judged against it.
    const writtenAt = reader.run.formation.findIndex((point) => point.galaxies.galaxies.length > 0);
    expect(writtenAt).toBeGreaterThan(0);
    expect(writtenAt).toBeLessThan(reader.run.formation.length - 1);
    // The subject was shared before the promotion, and a copy drawn from the map as it stood was checked against it after.
    const shared = reader.run.formation.findIndex((point) => point.galaxies.visit.systems.length > 0);
    expect(shared).toBeGreaterThanOrEqual(0);
    expect(shared).toBeLessThanOrEqual(writtenAt);
    expect(
      reader.run.formation.filter(
        (point, at) =>
          at >= writtenAt &&
          point.galaxies.visit.drawnFrom === point.galaxies.geographyRevision &&
          point.galaxies.visit.systems.some((system) => system.planets.length > 0),
      ).length,
    ).toBeGreaterThan(0);
    // The other subject the person read (three Scrolls of one planet) has fewer than four topics: it never becomes a galaxy.
    expect(last.places.some((place) => place.kind === 'system' && place.conceptId !== 'machine-learning')).toBe(true);
  },
});
