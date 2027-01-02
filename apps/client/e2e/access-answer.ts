import type { Page } from '@playwright/test';
import type { AccountAccess } from '@knowscroll/contracts';

/**
 * What `GET /v1/account/access` says (D-522): everybody has every feature, but for what a spec names. A fixture that answers `/v1/**`
 * itself calls this after its own route, because the route set last is asked first. Calling it again changes the answer.
 */
export async function answerAccess(page: Page, sights: Partial<AccountAccess['features']> = {}): Promise<void> {
  const json: AccountAccess = {
    version: 'account-access.v1',
    admin: false,
    features: { reels: 'on', universe: 'on', talk: 'on', threads: 'on', rooms: 'on', ...sights },
  };
  await page.route('**/v1/account/access', (route) => route.fulfill({ json }));
}
