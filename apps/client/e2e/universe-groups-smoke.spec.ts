import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { landed, openVoyage, shot, VOYAGE_READS } from './voyage-fixture';

/**
 * The supercluster and cluster stops of the Universe's new look on trial (#871): for an account whose stars have groups the
 * ladder reads Universe, Supercluster, Cluster, Star, Planet, Ground, and the app opens at the supercluster of the star
 * the person was last at (the newest star, with no last place). The groups are a CI fixture (`GROUP_FIXTURE`): "CI
 * supercluster A" holds "CI cluster A1" (CI system 0) and "CI cluster A2" (CI system 2); "CI supercluster B" holds "CI
 * cluster B1" (CI system 3), the newest star, so the app opens at B. Every stop is reached by its named button, a key, the
 * rail or Back, and the specs wait on what the screen reports (the rail's current stop, the header), never inside a flight.
 */

const stageOf = (page: Page) => page.getByTestId('voyage-stage');
const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
const current = (page: Page) => rail(page).locator('[aria-current="true"]');
const stopButton = (page: Page, name: string) => rail(page).getByRole('button', { name: `Go to ${name}`, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const groupButton = (page: Page, name: string, level: 'supercluster' | 'cluster') =>
  page.getByRole('button', { name: `${name}, a ${level}`, exact: true });
const hereButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `You are here: ${name}`, exact: true });
const star = (page: Page, n: number) =>
  page.getByRole('button', { name: `CI system ${String(n)}, a star`, exact: true });
const backTo = (page: Page, name: string) => page.getByRole('button', { name: `Back to ${name}`, exact: true });

/** Opens the Universe with the trial on and the groups read answered; waits for the home supercluster's header. */
async function open(page: Page, size: { width: number; height: number }, groups = true): Promise<string[]> {
  const paths: string[] = [];
  await openVoyage(page, paths, { size, groups });
  if (groups) await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
  else await expect(star(page, 0)).toBeVisible({ timeout: 60_000 });
  await landed(page);
  return paths;
}

const onStage = (page: Page): Promise<void> => stageOf(page).focus();
async function press(page: Page, key: string): Promise<void> {
  await onStage(page);
  await page.keyboard.press(key);
}

async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('No box');
  return box;
}

/**
 * One step in by the key, once the screen says there is somewhere to go: a step in goes to what is named on screen (the
 * cluster nearest the middle, the star nearest it), and a frame after landing may not have told where those are yet, which a
 * slow software renderer makes long. The wait is on the button that names the place, never on a moment inside a flight.
 */
async function stepIn(page: Page, named: Locator): Promise<void> {
  await expect(named).toBeVisible();
  await press(page, '+');
}

/** Where a stop is: the rail's current stop, once the flight there has landed. */
async function at(page: Page, stop: string): Promise<void> {
  await expect(current(page)).toHaveAttribute('aria-label', `Go to ${stop}`, { timeout: 30_000 });
  await landed(page);
}

for (const [label, size] of [
  ['on a phone', { width: 390, height: 844 }],
  ['on a desktop', { width: 1440, height: 900 }],
] as const) {
  test.describe(label, () => {
    test('opens at the supercluster of the newest star, and the rail lists the supercluster in place of First stars', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      const paths = await open(page, size);
      await at(page, 'Supercluster');
      expect(
        await rail(page)
          .getByRole('button')
          .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
      ).toEqual(['Go to Other universes', 'Go to Universe', 'Go to Supercluster']);
      await expect(page.getByTestId('universe-group-line')).toHaveText('A supercluster');
      // A name, never a count of what was read.
      await expect(page.getByText(/\b\d+ (stars?|clusters?)\b/)).toHaveCount(0);
      // Its one cluster is a named button of at least 48 points; no star is named from this far.
      const cluster = groupButton(page, 'CI cluster B1', 'cluster');
      await expect(cluster).toBeVisible();
      const target = await boxOf(cluster);
      expect(target.width).toBeGreaterThanOrEqual(48);
      expect(target.height).toBeGreaterThanOrEqual(48);
      await expect(star(page, 3)).toHaveCount(0);
      await expect(page.getByText('First stars', { exact: true })).toHaveCount(0);
      await shot(page, `groups-1-supercluster-${label.replace(/\W+/g, '-')}`);
      await page.waitForTimeout(600);
      expect(await seriousViolations(page)).toEqual([]);
      // The read is a read, and the screen asked for it.
      expect(paths).toContain('/v1/universe/places/groups/read');
      expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
    });

    test('a cluster’s button enters it, a star’s button enters the star, and Back comes down the way it went', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      await open(page, size);
      await groupButton(page, 'CI cluster B1', 'cluster').click();
      await at(page, 'Cluster');
      await expect(heading(page, 'CI cluster B1')).toBeVisible();
      await expect(page.getByTestId('universe-group-line')).toHaveText('A cluster');
      expect(
        await rail(page)
          .getByRole('button')
          .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
      ).toEqual(['Go to Other universes', 'Go to Universe', 'Go to Supercluster', 'Go to Cluster']);
      // The cluster names its stars as the whole universe did, and its star is a button of at least 48 points.
      await expect(star(page, 3)).toBeVisible();
      const target = await boxOf(star(page, 3));
      expect(target.width).toBeGreaterThanOrEqual(48);
      // And writes its star's name, on a phone too, however small its sun (the owner, 2 December: "Yes, write them"). A name
      // too faint to see is not drawn at all, so before this a phone had no such text.
      await expect(page.getByText('CI system 3', { exact: true })).toBeVisible();
      await shot(page, `groups-2-cluster-${label.replace(/\W+/g, '-')}`);
      await page.waitForTimeout(600);
      expect(await seriousViolations(page)).toEqual([]);

      await star(page, 3).click();
      await at(page, 'Star');
      // Back from the star lands in its cluster, named for it.
      await backTo(page, 'CI cluster B1').click();
      await at(page, 'Cluster');
      await expect(heading(page, 'CI cluster B1')).toBeVisible();
      // Back from a cluster is its supercluster, from the supercluster the web.
      await backTo(page, 'CI supercluster B').click();
      await at(page, 'Supercluster');
      await expect(heading(page, 'CI supercluster B')).toBeVisible();
      await backTo(page, 'Your universe').click();
      await at(page, 'Universe');
      await expect(heading(page, 'Your universe')).toBeVisible();
      // The web is the end of Back: it has no Back pill, so the browser's Back cannot loop between the web and a supercluster.
      await expect(page.getByRole('button', { name: /^Back to / })).toHaveCount(0);
    });

    test('-/+ step the same way, and Escape comes down a stop at a time', async ({ page }) => {
      test.setTimeout(300_000);
      await open(page, size);
      await stepIn(page, groupButton(page, 'CI cluster B1', 'cluster'));
      await at(page, 'Cluster');
      await expect(heading(page, 'CI cluster B1')).toBeVisible();
      await stepIn(page, star(page, 3));
      await at(page, 'Star');
      await press(page, '-');
      await at(page, 'Cluster');
      await press(page, '-');
      await at(page, 'Supercluster');
      await press(page, '-');
      await at(page, 'Universe');
      await expect(heading(page, 'Your universe')).toBeVisible();
      // From the web a step in is the home supercluster, never a kept cluster.
      await press(page, '+');
      await at(page, 'Supercluster');
      await expect(heading(page, 'CI supercluster B')).toBeVisible();
      await stepIn(page, groupButton(page, 'CI cluster B1', 'cluster'));
      await at(page, 'Cluster');
      await press(page, 'Escape');
      await at(page, 'Supercluster');
      await press(page, 'Escape');
      await at(page, 'Universe');
    });

    test('the web names each supercluster, and a name goes to it', async ({ page }) => {
      test.setTimeout(300_000);
      await open(page, size);
      await press(page, '-');
      await at(page, 'Universe');
      // The supercluster you are in is "You are here"; the other is a button of its own, and there is no second button on one spot.
      await expect(hereButton(page, 'CI supercluster B')).toBeVisible();
      await expect(groupButton(page, 'CI supercluster A', 'supercluster')).toBeVisible();
      await expect(groupButton(page, 'CI supercluster B', 'supercluster')).toHaveCount(0);
      await shot(page, `groups-3-web-${label.replace(/\W+/g, '-')}`);
      await page.waitForTimeout(600);
      expect(await seriousViolations(page)).toEqual([]);

      await groupButton(page, 'CI supercluster A', 'supercluster').click();
      await at(page, 'Supercluster');
      await expect(heading(page, 'CI supercluster A')).toBeVisible();
      await expect(groupButton(page, 'CI cluster A1', 'cluster')).toBeVisible();
      await expect(groupButton(page, 'CI cluster A2', 'cluster')).toBeVisible();
      await groupButton(page, 'CI cluster A2', 'cluster').click();
      await at(page, 'Cluster');
      await expect(star(page, 2)).toBeVisible();
      await star(page, 2).click();
      await at(page, 'Star');
      // Out to the web and back in by "You are here": the supercluster of the star the person was last at.
      await press(page, '-');
      await at(page, 'Cluster');
      await press(page, '-');
      await at(page, 'Supercluster');
      await press(page, '-');
      await at(page, 'Universe');
      await expect(hereButton(page, 'CI supercluster A')).toBeVisible();
      await hereButton(page, 'CI supercluster A').click();
      await at(page, 'Supercluster');
      await expect(heading(page, 'CI supercluster A')).toBeVisible();
    });

    test('the browser’s Back comes down a stop at a time and ends at the web: the next one leaves the page, never a supercluster again', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      await open(page, size);
      await groupButton(page, 'CI cluster B1', 'cluster').click();
      await at(page, 'Cluster');
      await page.goBack();
      await at(page, 'Supercluster');
      await expect(heading(page, 'CI supercluster B')).toBeVisible();
      await page.goBack();
      await at(page, 'Universe');
      await expect(heading(page, 'Your universe')).toBeVisible();
      // The web is the end of Back: with a Back that went on from here to a supercluster, the history marker would never come off.
      await page.goBack();
      await expect(page).not.toHaveURL(/universe/);
    });

    test('Escape closes what is open before it climbs a stop, and the camera history it leaves behind does not stand in the way', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      await open(page, size);
      // Search is open over the supercluster: Escape puts it away and the stop stays.
      await onStage(page);
      await page.keyboard.press('/');
      await expect(page.getByRole('searchbox', { name: 'Search your universe' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('searchbox', { name: 'Search your universe' })).toHaveCount(0);
      await expect(heading(page, 'CI supercluster B')).toBeVisible();
      await at(page, 'Supercluster');
      // A star visited and left behind in the session's camera history is not "something open": the next Escape climbs.
      await stepIn(page, groupButton(page, 'CI cluster B1', 'cluster'));
      await at(page, 'Cluster');
      await stepIn(page, star(page, 3));
      await at(page, 'Star');
      await press(page, 'Escape');
      await at(page, 'Cluster');
      await press(page, 'Escape');
      await at(page, 'Supercluster');
      await press(page, 'Escape');
      await at(page, 'Universe');
    });

    test('forming dust is still a button where it is on screen at one of the group stops', async ({ page }) => {
      test.setTimeout(300_000);
      await openVoyage(page, [], { size, groups: true, dust: 1 });
      await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
      await landed(page);
      const dust = page.getByRole('button', { name: 'Dust: something is forming', exact: true });
      const seen: [string, number][] = [];
      const look = async (where: string) => {
        await page.waitForTimeout(600);
        seen.push([where, await dust.count()]);
      };
      await look('supercluster B');
      await groupButton(page, 'CI cluster B1', 'cluster').click();
      await at(page, 'Cluster');
      await look('cluster B1');
      await press(page, '-');
      await at(page, 'Supercluster');
      await press(page, '-');
      await at(page, 'Universe');
      await groupButton(page, 'CI supercluster A', 'supercluster').click();
      await at(page, 'Supercluster');
      await look('supercluster A');
      for (const name of ['CI cluster A1', 'CI cluster A2']) {
        await groupButton(page, name, 'cluster').click();
        await at(page, 'Cluster');
        await look(name);
        await press(page, '-');
        await at(page, 'Supercluster');
      }
      // Where it shows, it is a button of its own: dust belongs to no group, and is never dropped from the ladder.
      expect(
        seen.filter(([, count]) => count > 0).map(([where]) => where),
        JSON.stringify(seen),
      ).not.toEqual([]);
    });

    test('a galaxy: its cluster names it, then its stars, planets and black hole, each a button, and Back comes down', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      const paths: string[] = [];
      // CI system 0 (in CI cluster A1) has become a galaxy: its topics CI planet 2 and CI planet 3 are its stars, and CI region 4
      // is a planet of the first.
      await openVoyage(page, paths, { size, groups: true, galaxy: true });
      await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
      await landed(page);
      await press(page, '-');
      await at(page, 'Universe');
      await groupButton(page, 'CI supercluster A', 'supercluster').click();
      await at(page, 'Supercluster');
      await groupButton(page, 'CI cluster A1', 'cluster').click();
      await at(page, 'Cluster');
      // The galaxy is a star of its cluster until it is entered; its button takes it in.
      await expect(star(page, 0)).toBeVisible();
      await star(page, 0).click();
      await at(page, 'Galaxy');
      await expect(heading(page, 'CI system 0')).toBeVisible();
      await expect(page.getByTestId('universe-galaxy-line')).toHaveText(
        'A galaxy · 2 stars turning round one black hole',
      );
      expect(
        await rail(page)
          .getByRole('button')
          .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
      ).toEqual(['Go to Other universes', 'Go to Universe', 'Go to Supercluster', 'Go to Cluster', 'Go to Galaxy']);
      // Its topics are its stars, and its black hole a button of its own: buttons of at least 48 points, never a raycast.
      const topic = (name: string) => page.getByRole('button', { name: `${name}, a star`, exact: true });
      await expect(topic('CI planet 2')).toBeVisible();
      await expect(topic('CI planet 3')).toBeVisible();
      const hole = page.getByRole('button', { name: 'The heart of CI system 0, a black hole', exact: true });
      await expect(hole).toBeVisible();
      expect((await boxOf(hole)).width).toBeGreaterThanOrEqual(48);
      await shot(page, `galaxy-1-galaxy-${label.replace(/\W+/g, '-')}`);
      expect(await seriousViolations(page)).toEqual([]);

      // The black hole opens its card, and Back comes out of it to the galaxy.
      await expect(hole).toBeInViewport();
      await hole.click();
      await expect(page.getByTestId('galaxy-hole-card')).toBeVisible();
      await expect(page.getByTestId('galaxy-hole-card')).toBeInViewport();
      await expect(heading(page, 'The heart of CI system 0')).toBeVisible();
      await at(page, 'Galaxy');
      await shot(page, `galaxy-2-heart-${label.replace(/\W+/g, '-')}`);
      await backTo(page, 'CI system 0').click();
      await expect(page.getByTestId('galaxy-hole-card')).toHaveCount(0);
      await expect(heading(page, 'CI system 0')).toBeVisible();

      // A star: its planet is a facet, and a star has no ground. The camera is still coming out of the heart when Back is pressed: the
      // star is tapped once it stands on the screen (a button off it would be scrolled to, and the stage with it).
      await expect(topic('CI planet 2')).toBeInViewport();
      await landed(page);
      await topic('CI planet 2').click();
      await at(page, 'Star');
      await expect(heading(page, 'CI planet 2')).toBeVisible();
      await expect(page.getByTestId('universe-galaxy-line')).toHaveText('A star in CI system 0 · 4 planets');
      await expect(stopButton(page, 'Ground')).toHaveCount(0);
      const facet = page.getByRole('button', { name: 'CI region 4, a planet', exact: true });
      await expect(facet).toBeVisible();
      await expect(facet).toBeInViewport();
      await shot(page, `galaxy-3-star-${label.replace(/\W+/g, '-')}`);
      // A planet of a star is a region of its topic: the region's own card opens, and Back comes down the way it went.
      await facet.click();
      await expect(page.getByRole('dialog', { name: 'CI region 4, a region of CI planet 2' })).toBeVisible();
      // Back closes the card first, which leaves the planet (the region's view) and its words; the next Back is the star.
      await backTo(page, 'CI planet 2').click();
      await expect(page.getByRole('dialog', { name: 'CI region 4, a region of CI planet 2' })).toHaveCount(0);
      await at(page, 'Planet');
      await expect(page.getByTestId('universe-galaxy-line')).toHaveText('A planet of CI planet 2');
      await backTo(page, 'CI planet 2').click();
      await at(page, 'Star');
      await backTo(page, 'CI system 0').click();
      await at(page, 'Galaxy');
      await press(page, '-');
      await at(page, 'Cluster');
      // The read is a read: nothing else was asked of the server.
      expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
    });

    test('a star of the cluster that is no galaxy is entered as a star, whatever else is one', async ({ page }) => {
      test.setTimeout(300_000);
      await openVoyage(page, [], { size, groups: true, galaxy: true });
      await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
      await landed(page);
      await groupButton(page, 'CI cluster B1', 'cluster').click();
      await at(page, 'Cluster');
      await star(page, 3).click();
      await at(page, 'Star');
      await expect(page.getByTestId('universe-galaxy-line')).toHaveCount(0);
      expect(
        await rail(page)
          .getByRole('button')
          .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
      ).not.toContain('Go to Galaxy');
    });

    test('the rail goes to the supercluster and the cluster of where you are', async ({ page }) => {
      test.setTimeout(300_000);
      await open(page, size);
      await groupButton(page, 'CI cluster B1', 'cluster').click();
      await at(page, 'Cluster');
      await star(page, 3).click();
      await at(page, 'Star');
      await stopButton(page, 'Cluster').click();
      await at(page, 'Cluster');
      await expect(heading(page, 'CI cluster B1')).toBeVisible();
      await stopButton(page, 'Supercluster').click();
      await at(page, 'Supercluster');
      await expect(heading(page, 'CI supercluster B')).toBeVisible();
      await stopButton(page, 'Universe').click();
      await at(page, 'Universe');
    });
  });
}

test('without groups the ladder is as it was', async ({ page }) => {
  test.setTimeout(300_000);
  const paths = await open(page, { width: 390, height: 844 }, false);
  await at(page, 'First stars');
  expect(
    await rail(page)
      .getByRole('button')
      .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
  ).toEqual(['Go to Other universes', 'Go to Universe', 'Go to First stars']);
  await expect(page.getByTestId('universe-line')).toHaveText('Your first stars');
  await expect(page.getByTestId('universe-group-line')).toHaveCount(0);
  // The empty read was asked for, and answered as the server does for an account with no groups.
  expect(paths).toContain('/v1/universe/places/groups/read');
  expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
  await press(page, '-');
  await at(page, 'Universe');
  await expect(page.getByRole('button', { name: 'You are here: your first stars', exact: true })).toBeVisible();
});
