/**
 * Web: gets the files of the app anew, after a deploy or after one did not arrive. It waits for the server to answer first, so trying
 * with no connection stays on this screen instead of leaving the app for the browser's own offline page.
 */
export async function loadPageAgain(): Promise<void> {
  try {
    await fetch(window.location.href, { method: 'HEAD', cache: 'no-store' });
  } catch {
    return;
  }
  window.location.reload();
}
