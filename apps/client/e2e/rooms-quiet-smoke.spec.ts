import { AxeBuilder } from './axe';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { closesItsPages } from './closes-its-pages';
import { id } from './encounter-fixture';
import { room, roomFixture } from './rooms-fixture';
import { QuietWorld, quietRoutes, type Who } from './rooms-quiet-fixture';

/**
 * The quiet room (v3 R-7) in the production export over labelled HTTP fixtures, for two people who share one room. Ravi is alone in a
 * room nobody has written in for three hours: the room says so, offers nothing else and lets him leave a question and ask a resident
 * to answer it now. Lena, in another browser, finds the question waiting and answers it; when Ravi comes back the room tells him a
 * person answered. The fixture keeps the server's rules: a resident's answer leaves the question open. Axe covers names, roles and contrast at 390 and 1440. With
 * `KS_ROOM_SHOTS` set to a folder, each step also saves a screenshot there (never inside the repository).
 */
const shotsFolder = process.env['KS_ROOM_SHOTS'];
async function shoot(page: Page, name: string) {
  if (shotsFolder === undefined) return;
  mkdirSync(shotsFolder, { recursive: true });
  await page.screenshot({ path: join(shotsFolder, `${name}.png`) });
}

async function seriousViolations(page: Page, within?: string) {
  const builder = new AxeBuilder({ page });
  if (within !== undefined) builder.include(within);
  const results = await builder
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes.slice(0, 4).map((node) => `${node.target.join(' ')}  ${node.html.slice(0, 100)}`),
    }));
}

const VIEWPORTS = [
  { name: 'phone', size: { width: 390, height: 844 } },
  { name: 'desktop', size: { width: 1440, height: 900 } },
  // The smallest phone the reader supports.
  { name: 'small', size: { width: 320, height: 568 } },
] as const;
const scope = { accountId: id(1), privacyEpoch: 1 };

closesItsPages();

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** One person's tab in the quiet room, over the shared world. */
async function openRoom(page: Page, world: QuietWorld, who: Who, size: { width: number; height: number }) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { address } = await roomFixture(page, size, {
    others: 0,
    lastMessageMinutesAgo: 180,
    noticeSeen: true,
    questions: () => world.questionsFor(who),
  });
  await quietRoutes(page, world, who, scope);
  await page.goto(address);
  return address;
}

for (const { name, size } of VIEWPORTS) {
  test(`${name}: alone in a quiet room, Ravi leaves a question, and Lena's answer tells him`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const world = new QuietWorld();
    const address = await openRoom(page, world, 'ravi', size);

    // The room says it is quiet, and offers only a way to leave a question: no warm-up, no replay.
    await expect(page.locator('body')).toContainText(/Quiet right now · last person wrote 3 h ago/i);
    await expect(page.getByTestId('quiet-questions')).toContainText('Leave a question');
    await expect(page.getByTestId('quiet-offer')).toHaveCount(0);
    await expect(page.getByTestId('now-replay')).toHaveCount(0);
    await shoot(page, `${name}-1-quiet`);
    expect(await seriousViolations(page)).toEqual([]);

    // Leave a question: the shelf says honestly that none waits, the sheet asks nothing without the tap.
    await page.getByTestId('quiet-questions').click();
    await expect(page.getByTestId('questions-sheet')).toHaveCSS('opacity', '1');
    await expect(page.getByTestId('questions-count')).toHaveText('NO QUESTION IS WAITING');
    await shoot(page, `${name}-2-shelf-empty`);
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByTestId('question-compose').click();
    await expect(page.getByTestId('question-submit')).toBeDisabled();
    await page.getByTestId('question-text').fill('How do astronomers know how far away a star is?');
    await expect(page.getByRole('switch', { name: 'Ask Nova to answer now' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Tell me when a person answers' })).toBeChecked();
    // The whole row is the switch: its words toggle it, not only the track.
    await page.getByText('Ask Nova to answer now').click();
    await expect(page.getByRole('switch', { name: 'Ask Nova to answer now' })).not.toBeChecked();
    await page.getByText(/people in the room can answer either way/).click();
    await expect(page.getByRole('switch', { name: 'Ask Nova to answer now' })).toBeChecked();
    await page.getByText('Tell me when a person answers').click();
    await expect(page.getByRole('switch', { name: 'Tell me when a person answers' })).not.toBeChecked();
    await page.getByText(/A resident’s answer never counts/).click();
    await expect(page.getByRole('switch', { name: 'Tell me when a person answers' })).toBeChecked();
    await shoot(page, `${name}-3-leave-question`);
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByTestId('question-submit').click();
    await expect(page.getByTestId('question-left')).toContainText(
      'A resident is writing an answer now; it will say it is AI.',
    );
    await expect(page.getByTestId('question-left')).toContainText('open for people');
    await shoot(page, `${name}-4-question-left`);
    expect(await seriousViolations(page)).toEqual([]);
    const left = world.calls.find((call) => call.path.endsWith('/questions/leave'))!;
    expect(left.body).toMatchObject({
      text: 'How do astronomers know how far away a star is?',
      askNow: true,
      notify: true,
    });
    await page.getByRole('button', { name: 'Back to the room' }).click();

    // Lena, in another browser, finds the question waiting, and answers it as a person.
    const other = await browser.newContext();
    const lena = await other.newPage();
    await openRoom(lena, world, 'lena', size);
    await expect(lena.getByTestId('quiet-questions')).toContainText('1 question waiting');
    await lena.getByTestId('quiet-questions').click();
    await expect(lena.getByTestId('questions-count')).toHaveText('1 QUESTION WAITING');
    await expect(lena.getByText('Asked by Ravi')).toBeVisible();
    await shoot(lena, `${name}-5-shelf-lena`);
    await lena.getByRole('link', { name: /How do astronomers know how far away a star is\?, open for people/ }).click();
    await expect(lena).toHaveURL(new RegExp(`/rooms/${room.roomId}/t/${id(951)}`));
    // The resident's answer is there, labelled AI; a person's is still to come.
    await expect(lena.getByTestId('room-messages').getByText('AI · Explainer')).toBeVisible();
    await lena
      .getByLabel('Message Space room')
      .or(lena.getByRole('textbox').first())
      .fill('Parallax again, but from space: the Gaia satellite measured it for over a billion stars.');
    // The room stays mounted under the discussion, so two composers exist; the one with words is the one to send.
    await lena.locator('[data-testid="send-message"]:not([disabled])').click();
    await expect(lena.getByText(/Gaia satellite/)).toBeVisible();

    // Ravi comes back: the room tells him a person answered, who and how long it took, and it goes once he has seen it.
    await page.goto(address);
    await expect(page.getByTestId('question-reply-line')).toHaveText('Lena answered your question · 2 days later');
    await expect(page.getByTestId('quiet-questions')).toContainText('Leave a question');
    await shoot(page, `${name}-6-answered`);
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByTestId('question-reply-dismiss').click();
    await expect(page.getByTestId('question-reply-line')).toHaveCount(0);
    expect(world.question?.noticed).toBe(true);
    await page.reload();
    await expect(page.getByTestId('quiet-questions')).toBeVisible();
    await expect(page.getByTestId('question-reply-line')).toHaveCount(0);
    await other.close();
  });
}
