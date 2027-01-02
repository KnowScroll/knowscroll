import { expect, test, type Page } from '@playwright/test';
import { answerAccess } from './access-answer';
import { signedInAccount } from './account-fixture';

/**
 * Feature control in the exported app (D-522), over authored HTTP fixtures: the navigators ask the gate before a screen opens, and
 * the pages for what is on its way are code of their own. What each part does without its feature is tested in `features/access/`.
 */

const LINE = 'Keep reading. What you read now will be part of it.';

function scripts(page: Page) {
  const code: Promise<string>[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/_expo/')) code.push(response.text().catch(() => ''));
  });
  return { hold: async (text: string) => (await Promise.all(code)).some((script) => script.includes(text)) };
}

/** The person looks at another tab and returns. */
const leaveAndComeBack = (page: Page) =>
  page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

test('a feature on its way has a page at its own address, with its own code, and opens when it is switched on', async ({
  page,
}) => {
  const downloaded = scripts(page);
  await signedInAccount(page);
  await answerAccess(page, { universe: 'coming', talk: 'hidden' });
  await page.goto('/account');
  const tabs = page.getByRole('navigation');
  await expect(tabs.getByRole('link', { name: 'Universe' })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Talk' })).toHaveCount(0);
  expect(await downloaded.hold(LINE)).toBe(false);

  await tabs.getByRole('link', { name: 'Universe' }).click();
  await expect(page.getByRole('heading', { name: 'Your Universe is on its way' })).toBeVisible();
  await expect(page).toHaveURL(/\/universe$/);
  expect(await downloaded.hold(LINE)).toBe(true);

  await answerAccess(page);
  await leaveAndComeBack(page);
  await expect(page.getByText(LINE)).toHaveCount(0);
  await expect(tabs.getByRole('link', { name: 'Talk' })).toBeVisible();
});

test('the secret of a room link stays in the address while rooms are on their way, and goes nowhere', async ({
  page,
}) => {
  const sent: string[] = [];
  page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`));
  await signedInAccount(page);
  await answerAccess(page, { rooms: 'coming' });
  const secret = `ksri_${'a'.repeat(43)}`;
  await page.goto(`/rooms/join#invite=${secret}`);
  await expect(page.getByRole('heading', { name: 'Rooms are on their way' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe(`#invite=${secret}`);
  expect(sent.filter((request) => request.includes(secret))).toEqual([]);
});
