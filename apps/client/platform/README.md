# Platform adapters

Features import extensionless adapter names. Metro selects the `.web.ts` or `.web.tsx` sibling
for web; native uses the base file. Both are live entry points even when ordinary import search
finds only one. Keep their common port and test both behaviors before changing a platform split.

## Follow sign-in and storage

[api.ts](api.ts) chooses same-origin HTTP on web and the configured world origin on native.
[sign-in-link.ts](sign-in-link.ts) and its web sibling parse the link; the auth flow makes the
explicit redemption request. Native session tokens use encrypted platform storage; web uses
HttpOnly server cookies. Link tokens, bearer tokens and media grants must not enter diagnostics.

[scope-storage.ts](scope-storage.ts) supplies native scope storage through
[secure-key-value-store.ts](secure-key-value-store.ts). Web uses local storage. A scope key is
namespaced by account and privacy epoch and is purged when that scope ends. The deletion receipt
lives outside that namespace so progress remains readable after sign-out. Native writes are
ordered but asynchronous: a process killed before persistence can lose the latest change.

[device-preferences-store.ts](device-preferences-store.ts) holds display/playback choices above
the account scope. Those choices survive sign-out and Clear because they belong to the device.
They do not grant recording authority.

## Links that carry a secret

[capability-link.ts](capability-link.ts) holds the rules every capability link shares, for one route and one secret prefix (friend
invitations `ksfi_` on `/friends/invite`, room links `ksri_` on `/rooms/join`): the secret travels only in the fragment, the
browser's fragment is removed with `replaceState` as soon as it is read (valid or not), only the exact route is accepted, and the
native launch URL is read once and dropped (a person pastes a link instead). Nothing here stores a secret.

## Screens on demand (web)

The web export splits its JavaScript by route (`experiments.chunking.mode: "granular"` in `app.json`): the first download holds
what the page being drawn needs, and code two screens share is fetched with whichever is opened first, never with every page.
Expo's default strategy hoisted anything two screens shared into one chunk that every page downloaded. Native builds are one
bundle and are not affected.

- [screen-preload.web.ts](screen-preload.web.ts) fetches the other screens' chunks after the first paint, one file at a time,
  and only downloads them. The first file that does not arrive ends it, so a page older than the last deploy asks for one
  missing name, not all of them. Nothing is fetched ahead for a browser asking to save data, or under `expo start`. A new
  route under `app/` goes into its list (`screen-preload.web.test.ts` fails otherwise).
- [screen-load-boundary.web.tsx](screen-load-boundary.web.tsx) is what a person sees when a screen's code does not arrive
  (offline, or an old page after a deploy): the shared error or offline state with "Try again", which loads the page again
  once the server answers. It is part of every navigator's `screenLayout` (`gatedScreens`,
  [screen-gate.tsx](../features/access/screen-gate.tsx)), so only the missing screen is replaced; a new navigator passes it too. If the root layout's own chunk, or the entry script, does not arrive the page stays blank.

`e2e/first-load-smoke.spec.ts` holds the rule that the first download carries no other screen's code.

## Browser and mounted-view behavior

`after-pending-back`, `document-title`, `opening-ground` and their web siblings adapt browser
history, titles and visibility. [use-mounted-resource.ts](use-mounted-resource.ts) constructs a
route-owned resource in effect setup and disposes it in cleanup; React's development remount
must make a fresh resource. Scope-owned encounter resources have a different lifetime and must
not be disposed merely because their view unmounted.

[endless-motion.tsx](endless-motion.tsx) moves something in a loop that never ends (the dot of "New since you were here", the
motif of a room). Native runs it on the native driver; the web sibling hands it to the browser as its own animation,
because `Animated` on the web is JavaScript at every frame, and lets it rest while it is out of sight, without falling behind.

Run `pnpm --filter @knowscroll/client exec jest --ci --runInBand platform` from the repository
root for the adapter fixtures. Hosted web export/browser checks exercise actual `.web` resolution;
Android emulator checks are in the optional native lane. Neither proves physical-device parity.
