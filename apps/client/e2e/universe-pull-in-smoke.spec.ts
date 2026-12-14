import { expect, test, type Page } from '@playwright/test';
import { landed, openVoyage, shot } from './voyage-fixture';

/**
 * A ship dragged to a place above a star is drawn into it (#1014): a supercluster at the web, a cluster at a supercluster
 * (a star in a cluster or a galaxy, and a planet at a star, were always so). The groups are the CI fixture's (`GROUP_FIXTURE`):
 * "CI supercluster A" holds "CI cluster A1" and "CI cluster A2", "CI supercluster B" holds "CI cluster B1", and the app opens at B.
 *
 * With reduced motion, which is how these run: the ship snaps under the hand with no spring and a ship let go inside a place's
 * fall ring goes there at once, so the result does not depend on how many frames a slow software renderer draws. The ship's
 * spring, its capture while held and its depth are the unit tests'. Every place still has its named button, which the other
 * specs (`universe-groups-smoke.spec.ts`) press.
 */

const PHONE = { width: 390, height: 844 };
const stageOf = (page: Page) => page.getByTestId('voyage-stage');
const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const groupButton = (page: Page, name: string, level: 'supercluster' | 'cluster') =>
  page.getByRole('button', { name: `${name}, a ${level}`, exact: true });

/** Opens the Universe with groups, in reduced motion; waits for the home supercluster's header. */
async function open(page: Page): Promise<void> {
  await openVoyage(page, [], { size: PHONE, groups: true, calm: true });
  await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
  await landed(page);
}

/** Where the ship stands before anything has moved it: the middle of the stage, 0.675 of the way down (`SHIP_LAYOUT`). */
async function parkedShip(page: Page): Promise<{ x: number; y: number }> {
  const stage = (await stageOf(page).boundingBox())!;
  return { x: stage.x + stage.width / 2, y: stage.y + stage.height * 0.675 };
}

/** Takes the ship where it parks, carries it to `to` in a few steps and lets go. */
async function dragShip(page: Page, to: { x: number; y: number }): Promise<void> {
  const home = await parkedShip(page);
  await page.mouse.move(home.x, home.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

const centreOf = async (page: Page, name: string, level: 'supercluster' | 'cluster') => {
  const box = (await groupButton(page, name, level).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test.describe('a ship let go over a group', () => {
  test('at a supercluster, over a cluster, flies to the cluster; far from every cluster it stays', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page);
    await expect(groupButton(page, 'CI cluster B1', 'cluster')).toBeVisible();
    // Empty sky in the bottom corner, far outside the cluster's reach: nothing happens, and the ship is left where it was put.
    await dragShip(page, { x: PHONE.width - 40, y: PHONE.height - 190 });
    await expect(page.getByRole('button', { name: 'Recentre the ship', exact: true })).toBeVisible();
    await expect(heading(page, 'CI supercluster B')).toBeVisible();
    await expect(page.getByTestId('voyage-flight')).toHaveCount(0);
    await page.getByRole('button', { name: 'Recentre the ship', exact: true }).click();

    // Over the cluster: it goes there, as a tap on the cluster's button does.
    const cluster = await centreOf(page, 'CI cluster B1', 'cluster');
    await dragShip(page, cluster);
    await expect(heading(page, 'CI cluster B1')).toBeVisible({ timeout: 30_000 });
    await landed(page);
    await expect(page.getByTestId('universe-group-line')).toHaveText('A cluster');
    await shot(page, 'pull-in-1-cluster');
  });

  test('at the web, over a supercluster, flies to the supercluster', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page);
    await rail(page).getByRole('button', { name: 'Go to Universe', exact: true }).click();
    await expect(rail(page).locator('[aria-current="true"]')).toHaveAttribute('aria-label', 'Go to Universe', {
      timeout: 30_000,
    });
    await landed(page);
    const other = groupButton(page, 'CI supercluster A', 'supercluster');
    await expect(other).toBeVisible();
    await dragShip(page, await centreOf(page, 'CI supercluster A', 'supercluster'));
    await expect(heading(page, 'CI supercluster A')).toBeVisible({ timeout: 30_000 });
    await landed(page);
    await shot(page, 'pull-in-2-supercluster');
  });
});
