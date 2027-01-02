# @knowscroll/client

## Follow a screen

Standalone Scroll readers expose Back in every state. Back pops the existing
navigation entry, preserving the originating room tab, Feed position or conversation; a direct link
without an app history returns to Explore. Explore keeps its Your Universe control, and thread readers
keep their explicit Back to thread action. Browser/system Back follows the same stack.

Start at [app/_layout.tsx](app/_layout.tsx): it loads fonts, applies device preferences and mounts
the account-scope provider. Expo Router chooses a file under `app/`; that file delegates to
`features/`. Shared state and request recovery live in
[client-core](../../packages/client-core/README.md); visual components live in
[ui](../../packages/ui/README.md). `platform/` supplies web and native implementations. Keep both
file variants when tracing callers: Metro chooses them by platform, not by an explicit import.

For a complete example, follow the [Account deletion journey](../../packages/backend/src/modules/identity/README.md#account-deletion-d-043).
The app keeps a receipt outside the signed-in scope, while ending that scope clears private screen
resources. A progress read after sign-out is therefore expected, not an authentication fallback.

Use the commands below for development and focused component checks. Current visuals come from
[the design index](../../docs/v2/README.md); the archived screen matrix is historical context.
Runtime observations in later sections refer to their recorded checks, not a new verification by
this documentation change.

One Expo (SDK 58) application for Android, iOS and the web, with Expo Router. It loads the
bundled fonts from `packages/design-tokens/fonts/` (variable weight ranges via expo-font) and
draws everything from `@knowscroll/design-tokens` and `@knowscroll/ui`.

For the code around a screen, use the [platform adapter guide](platform/README.md),
[provider lifetime guide](providers/README.md) and [Expo plugin guide](plugins/README.md).
The [browser smoke guide](e2e/README.md) and [Android emulator guide](maestro/README.md)
explain what their fixtures prove and how their entry points are invoked.

## Routes (coverage matrix, `docs/archive/discovery-2026-10-19/design-screens.md`)

| Route                                          | File                                          | Shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Page title (web)                                      |
| ---------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `/`                                            | `app/index.tsx`                               | Redirects to `/explore`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | —                                                     |
| `/explore` | `app/(tabs)/explore.tsx` | Signed in: the current encounter as E01 (a full-bleed Reel) or E02 (a Scroll), with its one action set, format switch, ⋯ menu, share sheet, request sheet, continuation (edge tabs on a Reel, the end-of-article card on a Scroll), E08 ending and the plain states between (opening, waiting, offline, a path that changed, a saved place that needs a choice). Signed out: the first-arrival hint and the existing email sign-in route. | Explore |
| `/universe`                                    | `app/(tabs)/universe.tsx`                     | U01 to U08 and D02: empty, dust, the map of systems, a system, a planet with its regions, the region card, orbit dial, search, Simple drawing, Lately, formation; `?focus=last` flies to the ship's place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Universe                                              |
| `/conversations`                               | `app/(tabs)/conversations.tsx`                | C01 Talk: the person's conversations, newest first, drawn on the dark sky in Dark and on paper in Light (D-154, D-400), with the last message, unread dot and a muted mark; one + for everything that begins here (D-506); "No chats yet" with Message a friend when there are none; signed out shows the empty state                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Talk                                                  |
| `/conversations/<id>`                          | `app/conversations/[conversationId].tsx`      | C02 one conversation (`?m=<membership>&r=<revision>` from the inbox, the share sheet or the landing; without them it is found through the inbox): messages and Reel/Scroll cards by day, live over the Talk hint, a composer, mute, leave and block in the menu, "Deleted account" when the other account is gone                                                                                                                                                                                                                                                                                                                                                                               | the friend's name                                     |
| `/conversations/new?to=<person>` | `app/conversations/new.tsx` | Writing to a friend before there is a chat (D-506): their face and name, one quiet line and the box. The first message makes the chat, which takes this page's place; an open chat with them is opened instead | the friend's name |
| `/conversations/search` | `app/conversations/search.tsx` | Searching Talk on a phone or a tablet (D-511): chats, threads and rooms by name, messages by their words; `?in=<chat or thread>` searches one. What is typed is never in the address. On a desktop it opens the search in Talk's column and goes to Talk | Search Talk |
| `/friends`                                     | `app/friends/index.tsx`                       | Real profile, exact handle lookup, bounded Friends/requests/blocked rosters, current pair actions and revocable invite links (#377); availability words only while their lease holds, and a Visit button (#241) | Friends                                               |
| `/rooms/join`                                  | `app/rooms/join.tsx`                          | The page a private room's link opens (V6_P11), `/rooms/join#invite=ksri_…`: "<maker> invited you", "Private room", the name, up to three faces and who is inside, Join and Not now, and the friend-request line. The secret is taken from the fragment and removed from the address at once, even when wrong; it never enters router state or storage; signed out, it is discarded and the person is asked to paste the link after signing in; on a phone the launch link is dropped and the person pastes it. Join lands in the room's # general; a real link that did not work says "This link has expired", "This link was turned off" or "This room is full", and any other link "This link doesn't work" with no reason | Room link |
| `/friends/invite`                              | `app/friends/invite.tsx`                      | Fragment-only invitation entry; pure Check, then explicit Request; signed-out links are discarded before sign-in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Friend invitation                                     |
| `/visit/[handle]` | `app/visit/[handle].tsx` | U06: a friend's shared systems and planets, drawn with the Universe renderer under a visitor bar; one answer for every refusal; nothing kept after leaving (#241) | Visiting a friend |
| `/saved` | `app/(tabs)/saved.tsx` | S01/S02 Keep: filters, one card per kept item (tile, format, title, where you left off), corrected and withdrawn items, a plain empty state, and a detail with Resume and Start from the top. Scoped, bounded paging; a visible Remove with a five-second Undo. | Keep |
| `/account/requests`                            | `app/(tabs)/account/requests.tsx`             | E07 Your requests: the person's own asks with their state (requested, preparing, ready, couldn't prepare, cancelled), Open when ready, Cancel while preparing, "may be out of date" when a refresh fails (#239)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Requests                                              |
| `/account`                                     | `app/(tabs)/account/`                         | P01, the account stack, reached from the avatar on every tab (D-006 c): signed in, the identity card (name, handle, address, Edit: the Friends profile), the person's sessions (coarse device names and last use; Sign out of one asks once; "Sign out of other devices"), the settings that exist and "Sign out" of this device; signed out, "Sign in" and the receipt of an account deletion asked for here; API unreachable, "Try again". Back names where it goes ("Back to Keep")                                                                                                                                                                                                                                                                   | Account                                               |
| `/account/appearance`, `/account/notifications`, `/account/accessibility` | `app/(tabs)/account/*.tsx` | Appearance (Light or Dark for the whole app, Dark by default, D-400), P01 Notifications (the "Ready" notice over an encounter, on or off) and Accessibility & playback (motion, text size, Reels start with sound). Device preferences (D-057): applied at once, kept on this device in `platform/device-preferences-store`, above the account scope, so sign-out and a privacy clear leave them | Appearance · Notifications · Accessibility & playback |
| `/account/matching` | `app/(tabs)/account/matching.tsx` | V6_P01 Matching (Rooms v6, #965): what matching is in four lines, the one switch "Match me with readers" (off stops new invitations, rooms stay), the "Tell me when I'm matched into a new room" switch, and "Claim a profile first" for a person with no public profile | Matching |
| `/account/privacy`                             | `app/(tabs)/account/privacy/index.tsx`        | P02 hub (phones, tablets): recording, History & export, Clear exploration, privacy controls other slices add (`features/privacy/privacy-extensions.ts`), Delete account. D05 (desktops): the settings list and one card per control on this one page                                                                                                                                                                                                                                                                                                                                                                                                                                            | Privacy & history                                     |
| `/account/privacy/shared-links`                | `app/(tabs)/account/privacy/shared-links.tsx` | P02 "Shared links" (phones, tablets): every live link with its title, audience and expiry, and Stop sharing; on desktops it is a card of the Privacy page and the address redirects there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Shared links                                          |
| `/account/privacy/visibility` | `app/(tabs)/account/privacy/visibility.tsx` | P02 / F02 "Sharing & visibility" (phones, tablets): who may visit, which systems visitors see, and whether friends see the person as online; on desktops it is a card of the Privacy page and the address redirects there (#241) | Sharing & visibility |
| `/account/privacy/export`, `/clear`, `/delete` | `app/(tabs)/account/privacy/*.tsx`            | The control of that name on a page of its own (phones, tablets); on desktops they redirect to `/account/privacy`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | History & export · Clear exploration · Delete account |
| `/welcome`                                     | `app/(auth)/welcome.tsx`                      | A01 sign in: "Continue with email", "I have a sign-in link" (S1.3 #226)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Welcome                                               |
| `/signin`                                      | `app/(auth)/signin/index.tsx`                 | The email form (labelled field; invalid · sending · too many links · can't reach)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Sign in                                               |
| `/signin/link`                                 | `app/(auth)/signin/link.tsx`                  | A01 link sent: the address from this session (never the URL), "Resend the link", "Use a different email"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Check your inbox                                      |
| `/redeem`                                      | `app/(auth)/redeem.tsx`                       | Where a link lands (`/redeem#token=…`): the token is read from the fragment and removed from the address bar; one tap POSTs it (opening the link consumes nothing); without a link, a paste field                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Finish signing in · Use your sign-in link             |
| `/recover`                                     | `app/(auth)/recover.tsx`                      | A02: `?reason=link` "This link didn't work" (send a new link); otherwise "You were signed out"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | This link didn't work · You were signed out           |
| `/scroll/<assetId>`                            | `app/scroll/[assetId].tsx`                    | A Scroll opened by its address (D-006 d; `?anchor=<paragraphId>` opens at a paragraph): opens the exposure, reads the document, activates, renders and records what is read (client-core's recorder), and restores the paragraph on return. Signed out: the sign-in prompt; every other state (loading, "isn't available", "needs an app update", offline, error) has a screen. `StoryReader` of `packages/ui` draws it. The ••• sheet holds its rows and "Share this Scroll"; Like, Save, Share and Ask are on the row at the foot (one sheet at a time, never stacked), and a pressed Save is removed through the Keep removal with Undo. The dev evidence panel (`features/diagnostics/evidence-panel.tsx`) appears only when the build sets `EXPO_PUBLIC_KS_DEV_EVIDENCE=1` (D-040); it is never consumer UI | The Scroll's title                                    |
| `/operator` | `app/operator/index.tsx` | The Operator screen (D-044), for an operator account of the world only: six panels over the allowlisted `ops` views (system overview with queue backlog, model outcomes and recent errors; journey search by ID; content production with refused answers and Reel orders; universe change; realtime delivery; privacy and retention). Not linked from any screen. Everyone else, a signed-out visitor included, sees the unknown-page screen, and the server answers them 404. Pieces Tier 0 has no source for show as unavailable. Two links in its header, "Review held Scrolls" and "Reel orders", lead to `/operator/review` and `/operator/reels` | Operator |
| `/operator/access` | `app/operator/access.tsx` | The admin panel of feature control (#1132, D-522): Features (a switch for each part and group, for everybody, and what the others see), People (the groups, who is in them, and what each group sees) and History (what was saved, with Put back). For members of the group Admin only; the unknown-page screen for anyone else. Settings has a row to it that only an admin sees | Who sees what |
| `/operator/review` | `app/operator/review/index.tsx` | The held library Scrolls waiting for a decision (#780), oldest first, with what the checks said in words. Operator only; the unknown-page screen for anyone else | Operator |
| `/operator/reels` | `app/operator/reels/index.tsx` | The Reel orders cutroom-v2 made (#913), newest first: each order with its attempts, verdict, cost, publish and coverage codes, the total cost and a link to each published Reel (`/reel/<assetId>`). Read-only; operator only; the unknown-page screen for anyone else | Operator |
| `/operator/review/[assetId]/[revision]` | `app/operator/review/[assetId]/[revision].tsx` | One held revision as a reader sees it (from its cover to its end) with the passages it cites on request, the checks in words, and Release and Reject (#780). The unknown-page screen for anyone but an operator and for a revision that is not held | Operator |
| `/gallery`                                     | `app/gallery.tsx`                             | Developer component gallery and API health, only when built with `EXPO_PUBLIC_KS_GALLERY=1` (stable marker `testID="ks-component-gallery"`); otherwise "This page isn't here"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Component gallery                                     |
| `/gallery-talk` | `app/gallery-talk.tsx` | Developer Talk gallery with no backend (D-502): every move with a Play button, a chat's message states on both grounds (D-504), the reaction drawings, person colours and mention chips (`motion=reduce` opens it with motion turned down), only when built with `EXPO_PUBLIC_KS_GALLERY=1` (marker `testID="ks-talk-gallery"`); otherwise "This page isn't here" | Talk gallery |
| `/s/<token>`                                   | none (served by the API)                      | H02 share landing. On the web the edge sends `/s/*` to the API, which renders an honest, script-free page (D-008, D-042). The client has no `/s/[token]` screen and no route, group or catch-all may claim `/s` (`features/shell/route-map.test.ts`). A native deep link is not built                                                                                                                                                                                                                                                                                                                                                                                                           | —                                                     |
| anything else                                  | `app/+not-found.tsx`                          | Not found, with "Go to Explore"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Page not found                                        |

Every page title reads "<title> · KnowScroll" (`platform/document-title.web.ts`, set when the
screen gains focus; native screens have none).

Explore by size (D01, V01): below 768 px the encounter fills the screen. From 768 px "This thread" sits beside it
(`features/explore/thread-aside.tsx`, 212 px on tablets, 368 px on desktops): the part before, the open part, the next
part, another angle and the other format, from the exposure context only. From 1024 px a Reel is a card
(`features/explore/reel-frame.tsx`) with Previous subject, the Reel/Scroll switch and ⋯ above, the actions beside and
Next subject with the key hints below; the card and the phone column are one element tree, so a resize never remounts
the player. ↑ ↓ or K J (the Reel before, the next subject), ← → (thread) and Space (play or pause) act while the Reel stage has focus. Not built: the
whole list of a thread's parts, the thread's name and a "Talk" card (none is in the exposure context).

Navigation by size (V01): floating tab bar on phones (icon-only ≤ 360 px), a 76 px rail on
tablets (600–1023 px), an 88 px rail with the K mark and the account avatar on desktops
(≥ 1024 px). The account route belongs to no tab; each tab keeps its own state and Back follows
the person's own history (`backBehavior="history"`).

Every navigation control is a link with its address (`/saved`, `/account`, `/explore`): on the
web a real `<a href>`, so Enter, middle-click and open-in-new-tab work. The bar always comes after
the screen in the document, so reading and Tab order is top bar → content → navigation (V01):
the phone pill floats over the bottom, and on tablets and desktops the rail is drawn over a left
margin the screens leave free (`sceneStyle`), with the desktop avatar last in the rail.

The encounter controller advertises `scroll-document.v4`, `reel-document.v1` and `offer-cover.v3` when
opening discovery or a Saved revisit, and no block types: a Scroll has none to choose from. A Scroll-only capability declaration would correctly make the backend
exclude Reels, even though this controller has a working Reel player.

## Layout of the code

- `app/`: routes only (Expo Router). Tests never live here (every file would become a route).
- `features/`: screens and their tests (`*.test.tsx`, jest-expo + React Native Testing Library;
  `features/shell/navigation.test.tsx` renders the real route tree with `expo-router/testing-library`;
  `features/shell/route-map.test.ts` checks the route files against the route map). A test runs in a `vm` context, where a
  look-up of a global is slow, so `jest.config.mjs` hands the built-ins that number-heavy code uses to every module
  (`sandboxInjectedGlobals`); a test of a picture checks it with one `expect` (`features/universe/voyage/pixel-checks.ts`).
- `platform/`: platform files (`document-title(.web).ts`, `scope-storage(.web).ts`, `session-tokens(.web).ts`) and their web tests
  (`*.web.test.tsx`, the `web` Jest project, jest-expo/web in jsdom).
- `features/shell/`: also `talk-frame.tsx` (the one `main` and, on tablets and desktops, the navigation rail with
  Talk current, around a conversation or a thread, which are not tabs) and `keyboard-map.tsx` (every key the app
  listens to, as a sheet from Account and from the desktop Explore footer; add a row there with any new key).
- Talk by size (D-505, D-506, D-509): below 1024 px a conversation or a thread is one column. The face or the thread's worlds
  stand over the messages with the name under them, and the messages keep the whole screen down to the message box. What else there
  is about the chat is on one card behind the name. From 1024 px a thread has that card beside the messages (388 px), and from
  1280 px Talk's list on the left; a direct conversation has the list beside it, with its row current, and "In this chat" from
  1236 px. The Talk tab itself shows the list beside a pane that says "Pick a conversation". The navigation rail is drawn from
  768 px, also on a thread or a conversation. Presence ("Online") is not drawn: no availability is read here.
- Accessibility: `@axe-core/playwright` runs in the web smoke (`a11y-smoke.spec.ts`) over the main routes at 390, 834 and
  1440 px; serious and critical violations fail it, and every route has one `main`. `keyboard-smoke.spec.ts` tabs
  through screens and requires every stop to draw focus, and walks Explore, a sheet, the Universe, Talk and Privacy
  by keys; `reflow-smoke.spec.ts` checks a 320 px phone, a landscape phone, doubled text and reduced motion. React Native
  Web does not write `accessibilityState` to the DOM and reserves Space for button roles: set `aria-*` and use
  `spaceActivates` on a checkbox, radio or switch.
- `e2e/`: the Playwright web smoke over the static exports (`web-smoke.spec.ts` against `dist/`:
  links, Tab + Enter, modified clicks, page titles, focus order at 834 and 1440, no gallery;
  `gallery-smoke.spec.ts` against `dist-gallery/`: the gallery marker, the sheet's Esc, focus
  return and browser Back, the format switch's arrow keys, pressed-toggle colour) and
  `serve-export.mjs`, a static server with the edge's single-page fallback.
- `features/scroll/`: the Scroll route's screen (`scroll-screen.tsx`), the open → document → activate session
  (`scroll-session.ts`, a pure controller with a hook) and the format this build declares (`capabilities.ts`).
  `scroll-reader-surface.tsx` is the reader wherever a Scroll is opened: Explore, its address and a thread. `features/diagnostics/evidence-panel.tsx` is the dev-only
  evidence view, off unless `EXPO_PUBLIC_KS_DEV_EVIDENCE=1`, and then only where `GET /health` names a world with operator tools.
- **The reader of a Scroll** (D-530, #1125, #1130; status: **implemented**, unit-tested and browser-tested over served fixtures; not runtime-verified on dev). A Scroll has one format, `scroll-document.v4`, and the server is asked for no other (`capabilities.ts`). `ScrollReaderSurface` puts `StoryReader` between the app's sheets: •••, Ask, Share a moment, Share, Report and quick answers, each named by the paragraph id. The row at the foot is Like, Save, Share, Ask and More; Like is Explore's only, and a pressed Save on `/scroll/<id>` is removed through the Keep removal with Undo. Share is Share a moment at a paragraph and the whole Scroll on the cover. The Parts come from the exposure context through `readerContinuations` (D-184): in Explore they are the encounter session's series intents, on `/scroll/<id>` (`use-address-moves.ts`) the admitted target's own address. `placeOfAnchor` finds the paragraph an address names, first in the map of earlier places (`earlierParts`); when it is gone, the cover says so (D-534). Explore draws the cover with `StoryCover` (`explore/cover-feed.tsx`) and opens it with a thin line (`explore/opening-line.tsx`). A screen that wants the whole phone says so with `useTabBarAway` (`shell/tab-bar-away.ts`), and which icons of the phone are seen on it with `useStatusIcons` (`shell/status-icons.ts`): light over a dark picture, dark over a pale one or paper (not seen on a phone yet). The cover is a place of its own: who leaves a Scroll there has read no paragraph, so nothing is kept to come back to. A document in another named format says that the app needs an update. `e2e/reader-story-smoke.spec.ts` proves the cover, the controls, the reading record, the sheets, the end, an address with an anchor, and the Parts.
- `features/operator/`: the Operator screen. It has its own flat grey look on purpose (`operator-theme.ts`), takes its state from client-core's `createOperatorSession`, and shows the unknown-page screen when the server says the account is not an operator.
- `features/operator-review/`: the operator's review of held Scrolls (#780; status: **implemented**, unit-tested and browser-tested over authored HTTP fixtures by `e2e/operator-review-smoke.spec.ts`; not runtime-verified on dev). `/operator/review` lists the held revisions (`review-list-screen.tsx`: title, topic, recipe, held since, and chips that say in words whether coverage is mapped). `/operator/review/<assetId>/<revision>` (`review-scroll-screen.tsx`) draws one as a reader sees it, cover and all, in `StoryReader`, with no reading observer, so nothing is recorded as reading. The checks are in plain words at the top (`review-copy.ts`, `FindingsPanel`), with each picture the making had doubts about, its paragraph and the reason (`picture-findings.ts`, D-526), open beside the Scroll where there is room and folded to chips on a phone. The Sources button shows, under each paragraph, the passages it cites, and the parts no paragraph carries (the title, a picture) at the end (`review-sources.ts`). Release and Reject sit at the end of the Scroll (`DecisionPanel`): each asks for a confirmation in the page, never `window.confirm`, and Reject needs a reason; a decision returns to the list, a refusal by the gate is said in words and the page stays. State is client-core's `reviewListQueryOptions`, `reviewShowQueryOptions`, `releaseReview` and `rejectReview`. The screen follows the person's Light or Dark appearance like the Scroll page (app tokens, not the Operator screen's grey register). It is reached by one link in the Operator screen's header; no reader's screen links to it, and an account that is not an operator, or a revision that is not held, sees the unknown-page screen.
- `features/shell/`: the tab bar / rail adapter and the screen frame (safe areas, header with
  the account avatar, room for the floating tab bar).
- `features/access/`: what each person has (#1132, D-522; status: **implemented**, unit-tested, browser-tested over HTTP fixtures by
  `e2e/features-smoke.spec.ts`): the registry, the gate of every screen, and the pages for a feature that is on its way
  ([guide](features/README.md#what-each-person-has)).
- `features/access-panel/`: the admin panel of feature control (#1132, D-522; status: **implemented**, unit-tested, browser-tested over
  HTTP fixtures by `e2e/account-access-panel.spec.ts`). `access-screen.tsx` is the gate: it asks `useAccountAccess`
  (`providers/account-access.tsx`, the one place that reads `GET /v1/account/access`) and loads the panel's code only for an
  admin, so nobody else downloads it. `access-edit.ts` is the unsaved edit as pure functions, `access-words.ts` every
  sentence, `use-access-edit.ts` the way to the server: each change is counted by the server first (`preview`), Save is one
  button for all of it, and when somebody else saved in between the bar says what, lays the edit over it and waits for
  another press. Back asks in the bar before an unsaved edit is lost; a reload is asked by the browser. `panel-focus.tsx` says where
  the keyboard goes on when the button it was on is gone. The reads are in the folder too (`access-queries.ts`), not in client-core, which everybody loads.
- `platform/api.ts`: the API origin for this build and the typed client (`@knowscroll/client-core`).
- `platform/close-then.ts`: closes a sheet and then opens the screen the person chose, waiting on the web for the sheet's own Back so the navigation is not popped (D-238). Visit a friend's universe, Open thread from Share or Talk (Start a thread and Watch together), and a topic picked in the room menu use it. `e2e/share-open-smoke.spec.ts` checks Share-sheet navigation and Talk's created-thread return at phone and desktop widths, including reload and direct entry. These are labelled HTTP fixtures, not live dev evidence.
- `providers/account-scope.tsx`: the AccountScope provider (#226). It reads the session once
  (nothing renders before), gives the tree the QueryClient of the signed-in scope (one per account
  and privacy epoch) or of the signed-out period, and is keyed by the scope, so sign-out, an account
  switch or a new epoch ends the old scope (socket closed, requests cancelled and fenced, cache
  cleared, storage purged) and remounts the screens. `useAccountScope()` gives screens the state
  and the manager. Its test (`providers/account-scope.test.tsx`) proves that an answer the old
  account asked for, arriving after a switch, never reaches the new scope.
- `platform/session-tokens(.web).ts` (native: the bearer token in `expo-secure-store`; web: none,
  the HttpOnly cookie), `platform/scope-storage(.web).ts` (web: `localStorage`; native: memory),
  `platform/command-id(.web).ts` (UUIDs for command IDs), `platform/sign-in-link(.web).ts` (the
  token of the link that opened the page or app).
  Production native builds refuse plain HTTP; development builds (`__DEV__`) may use it to
  localhost, 127.0.0.1 and the emulator's 10.0.2.2. The root layout imports only
  `@knowscroll/client-core/query-client`, so the first chunk carries no API client, contracts,
  Zod or OpenAPI link (the `_layout` chunk went from 754 KB / 147 KB gzip to 169 KB / 40 KB).
- `theme/fonts.ts`: the expo-font family definitions.
- `plugins/font-scale-config-changes.js`: an Expo config plugin that lets the Android activity
  handle text-size and display-size changes instead of being recreated (recreation left a blank
  screen with two navigation containers on the emulator); the new text size applies when the app
  resumes.

## Commands

| Command                                              | Does                                                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm --filter @knowscroll/contracts build`          | Needed once before bundling: the web and native bundles read `@knowscroll/contracts` from its `dist/` (D-012); tests and type-checking read its sources                                          |
| `pnpm --filter @knowscroll/client build`             | `expo export --platform web` into `dist/` (`web.output: "single"`: a static SPA served by Caddy at the site root, D-008), with its JavaScript split by screen ([platform guide](platform/README.md#screens-on-demand-web)) |
| `pnpm --filter @knowscroll/client build:gallery`     | The same export with the gallery (`EXPO_PUBLIC_KS_GALLERY=1`, and `EXPO_PUBLIC_KS_DEV_EVIDENCE=1` so CI can prove the evidence panel is absent from `dist/`) into `dist-gallery/`, for comparing with `Components.html`; never shipped                                                          |
| `pnpm --filter @knowscroll/client test` / `test:web` | The Jest projects / the Playwright smoke over `dist/` and `dist-gallery/`. Jest runs locally (D-030). Browser journeys run in Actions, where the `client e2e` shards install Chromium; a focused local run of one spec needs both exports built and `playwright install chromium` |
| `npx expo start` / `npx expo run:android`            | Development server / development build. Native builds read `EXPO_PUBLIC_KS_API_ORIGIN` (the world origin; HTTPS, or plain HTTP to `localhost`/`127.0.0.1`/`10.0.2.2` in development builds only) |

The native identifiers are `com.knowscroll.client` (distinct from the v1 `com.knowscroll.mobile`
preview). `android/` and `ios/` are generated by `expo prebuild` and never committed. Native
builds run in the optional hosted [native lane](../../.github/workflows/native.yml), separately from
the seven required checks. That lane exercises Android emulator fixtures; it does not establish iOS
or physical-device acceptance.

Native module host declarations: `expo-clipboard` is declared directly by this app for Friends' deliberate one-time invite copy and so Expo autolinking includes the module used by `packages/ui`'s code-copy control. TypeScript, the UI import, frozen lockfile and Android build remain checked.

`/reel/<assetId>` opens/activates an admitted immutable Reel and draws it as E01: the same full-bleed stage, progress row and rail as Explore, with Save as its only action (the others have no command on this route). Save uses the real command; an absent Scroll sibling is unavailable. Fixture imports carry a "Fixture video" tag. Renewing a media grant reuses the existing exposure and never counts as a new encounter. Browser cookies authenticate video GETs; native source headers come from AccountScope.

The direct Scroll session accepts direct-open exposure lineage. Composer discovery and its
ready/pending/exhausted outcomes belong to `features/encounter/encounter-session.ts`, which Explore
mounts. These are separate entry paths; neither may treat a prepared offer as an activated exposure.

## Encounter navigation

Related: #234.

`features/encounter/encounter-session.ts` owns typed discover/revisit, semantic navigation,
offer activation and current authorized exposure context. Each intent keeps its command IDs
through unknown-outcome retries. Stale intent refreshes current context and requires a fresh
choice; ready offers activate only while Explore is foreground. The session belongs to the
AccountScope, survives tab/component detours and ends when the scope ends.

**Covers in Explore (#745 to #752, D-426 to D-428).** Explore always shows a Scroll the system offers as a cover, with no
switch in the session or in the settings. The moves the system chooses (the first open, a move to a
new subject, more covers) show their Scroll offers as covers, up to three at a time (`CoverHand`, drawn by
`features/explore/cover-feed.tsx` with `StoryCover`) instead of opening the first one. Nothing in a hand is activated,
so nothing is recorded, until Read, a tap on the cover or Enter opens the one shown. ↓ or J, a swipe up, the wheel and the
arrow button turn to the next cover and ↑ or K to the one before; after the last, the next move asks for more (a new
discover), and they join the ones before them. Before the first cover comes the Reel or Scroll that the covers were dealt over
(D-541). A cover whose offer can no longer be opened (more covers were dealt since, or it is past its life) opens by the name
of its Scroll. Back from a Scroll opened from a cover returns to that cover, also when other covers were dealt over the Scroll since; Back from the covers
returns to the entry they were dealt over, and with none (the first thing dealt) it is the browser's. A Reel offer, an offer without a `cover` and a move the
person names (a Part, a related link, the format switch, Keep, a region) open at once. The client declares
`offer-cover.v3` in `capabilities.documentSchemas`, and the server sends a cover only to a client that does: the title, the line
under it, the first picture and how long the Scroll takes. `capabilities.catalogue` says how new the pictures may be, so an open
tab from before a release gets no Scroll that it cannot draw. A stored
`coversInExplore` from the earlier trial switch is read past and gone at the next write of device preferences.
`e2e/encounter-fixture.ts` serves a cover on every Scroll
offer (`covers: { absent: true }` serves none), and `readCover` opens the one shown as a person does;
`e2e/covers-smoke.spec.ts` proves the hand, the moves, Back, touch, a Scroll with no cover, a Reel hand, axe in Light and
Dark and 320 px at the largest text. Android checks are #740.

Presentation is split by what the person sees: `encounter-reel.tsx` (E01: stage, chrome, edge tabs),
`encounter-scroll.tsx` (the opened Scroll with the moves of Explore), `encounter-top-bar.tsx`
(Back, format switch, ⋯), `encounter-actions.tsx` (the one action set), `encounter-sheets.tsx` (⋯,
share and request sheets), `encounter-notices.tsx` (request status and Save/Keep outcomes),
`encounter-ending.tsx` (E08) and `encounter-states.tsx` (opening, waiting, offline and the rest).
They read the session; none of them owns navigation.

Two small additions read what the session already knows. `encounter-origin.ts` and
`encounter-origin-chip.tsx` draw the chip under a Scroll's top bar when it was opened by the format
switch ("From the Reel at 0:31 · Back to Reel", E06): the offer's relation is `format_variant`, the
entry before it is the other format of the same explanation, and the playhead is the one the Reel
was parked at. The chip is Back. "Something different" on an ending calls `session.chooseDirection()`:
when the discovery returns more than one offer the session stops with `state.choices` and
`direction-picker.tsx` ("Somewhere new", E08) lists their titles and formats; nothing is activated, so
nothing is recorded, until `pickDirection(offerId)`; Back, Esc or "Not now" returns to the ending.
With one offer it opens at once.

`encounter-history.ts` retains at most 20 entries in memory, including the same recorder and
monotonic timebase. Park synchronously captures the actual paragraph of the Scroll or SDK playhead,
then pauses and suspends. Local Back restores a retained entry, paused, with no open/navigation/
activation command. The latest server intent is independent of a parked entry. Eviction and
scope end terminate retained handles. Only exact asset/revision private resume records go to
scoped storage; grants, URLs, tokens and the navigation tree never do. A returning surface
remounts for fresh visibility/layout/playback; parent layout setup re-arms its retained recorder
before child passive activity setup, including StrictMode.

`ScrollReaderSurface` and `activated-reel-view.tsx` are shared by the direct routes and
Explore. Supplied activated exposures never direct-open or activate again. Live media grants
are retained only in memory, fenced and cleared with their entry; expiry renews authorization
for the same exposure. Local restoration itself contributes no new H/R bonus. The player's Mute/Unmute choice and full local playback
snapshot remain on that exact retained entry/exposure/revision across parking and Back. Explicit
sound intent is retained even during pending source replacement when position capture is unavailable.
Only the playhead is serialized for a future visit; a new encounter starts paused with default sound,
and disposal clears retained audio intent. Sound controls never create playback or consumption.

Only admitted ready variants/continuations become navigation controls. A Part is a declared
series position (the yellow tab); Related uses a dashed treatment. The local trail says Visited.
Real pending work stays distinct from exhaustion; neither fabricates a future Part or changes
format by itself. Share is Copy link and the system sheet only; snippets, conversations and
friends in the share sheet wait for the social slice. D-040 records what the artboards leave open.

Reel navigation wraps only the actual video stage; on the web a swipe captures the pointer only
once it is recognised, so a plain tap still reaches the play/pause surface. The chrome (switch,
⋯, rail, edge tabs, progress) is a sibling of that responder; article/slider/chart/code pointers
stay with the child. Axis ownership locks until release; native starts inside the 24 px
system-Back edge stay with the platform. Vertical Scroll gestures never navigate, including end
momentum, and a Scroll has no sideways swipe (blocks own horizontal drags). Every move has a named
button; normal keyboard activation works without claiming article reading keys.
A Reel down-swipe or ArrowUp requests a previous subject; it is distinct from local Back.
Android Back, browser Back and the toolbar use the same local path, overlay first. Browser state
holds one transient same-address sentinel rather than an encounter navigation tree.

Saved uses the explicit `saved-page.v1` GET `/v1/saved` contract with a server filter and limit
of twenty. Only the current page payload is retained. Opaque Previous history is bounded to twenty
cursors; Next can continue arbitrarily far, including an empty page with `more`. Only `end` ends a
traversal; there is no library count. The oldest retained back boundary and expired/unavailable
cursors offer Refresh, which clears selection/history and starts a new live traversal. Each admitted
page must echo the actual scope, filter, numeric limit and exact request cursor, and cannot regress
the traversal's personal revision watermark. Withdrawn metadata is not supplied or invented;
a corrected Reel keeps its saved revision and offers a separate updated-version choice, and a Scroll that was
written again opens as it is now, at the place the server gives (D-534). Remove
checks the displayed Saved UUID before minting its exact removal command, rechecks it after the
five-second Undo grace, and retains the same body after an unknown outcome. No optimistic list
removal occurs. Revisit opens the chosen immutable revision, activates, and restores only the
selected authoritative membership's matching private place after another check.

CI fixtures cover typed command retry/fencing, retained history, recorder identity/timebase,
park/capture ordering, action rollback, Saved correction/withdrawal and platform Back/gesture
arbitration. The production-export browser fixture lane exercises actual Explore → navigation →
browser Back and withdrawn Saved removal. These are CI fixture evidence; real dev J1/J5 and
native encounter gestures still require the coordinator's connected runtime acceptance.

The web files of the Reel stage, the path sheet and the cover keys are explicit app entries in `knip.json`: Expo
selects them by platform suffix. They remain fully scanned; production-export browser fixtures
exercise the actual stage and path dialog.

## The made-to-order switch (D-436, #784)

"You asked" (Ask from here) is a Scroll made to order, and it is **switched off in every world** until the owner decides what it becomes. The app has no switch of its own: the
API says whether it is on. `providers/made-to-order.tsx` exports `useMadeToOrderState()`, which reads `GET /v1/account/features` (`{ madeToOrder }`) **the first time a screen that can show a way in asks**, never at app start: the read is a query under the account scope's query client, with one key per scope and a minute's stale time, so every such screen shares one read and an account or epoch change drops it. A screen that has no way in (the Universe, rooms, Keep, Account) makes no such request. The hook answers
`unknown` (not answered yet), `on` or `off`; `useMadeToOrder()` is true only for `on`: a screen draws a way in only then, so nothing appears and then disappears, and a failed read, an old API with no such route, being signed out, and a screen rendered with no account scope or no query client (it never reads) are all `off`. `MadeToOrderContext`'s default, `undefined`, means "ask the API"; a gallery or a test sets the state without the API with `MadeToOrderContext.Provider value="on"` (or `"unknown"`, `"off"`).
*I chose a route of its own over a field of `GET /auth/session`: the session answer belongs to sign-in and is read before any scope exists and again on every refusal, so a new field would reach every sign-in fixture and the account scope itself, while this one is read once, by the screens that need it, and is cheap to remove when the features are decided.*

What `off` takes away, and where (each is a jest case in the file named, and `e2e/made-to-order-off-smoke.spec.ts` at 390 and 1440 with axe):

| Way in | Where it is hidden | Test |
| --- | --- | --- |
| Ask about this (the first row of •••), the A and ? keys, "Make it a full Scroll" under a Quick answer; so also the Ask sheet and the questions a Scroll suggests, which only the sheet shows | `ScrollReaderSurface` passes the reader no `ask` and no `makeScroll` (Explore and `/scroll/<id>`); `ScrollScreen` does not draw its Ask overlay | `scroll-reader-surface.test.tsx` |
| The Ask keys' lines in the keyboard map | `KeyboardMapSheet` filters the rows marked `madeToOrder` (read only while the sheet is open) | `keyboard-map.test.tsx` |
| A question asked from a Scroll in "Your requests" (`/account/requests`, Keep's Requested view) | `RequestsList` leaves out the items the server marks `ask: true` (it asks the API only when the list holds one) | `requests-list.test.tsx` |

Not hidden, because they make nothing to order: Quick answers (and "Ask a follow-up" on one), "Ask" for a Reel (the library request sheet), and a Scroll already made to order that someone has saved or has the address of (the API
still serves it; no list can tell it from any other Scroll). While the switch is `on` everything below works exactly as before.

## Ask from here (D1, D-218, D-230 to D-232; v3 S-7)

Status: **implemented** (web smoke over labelled HTTP fixtures; native by unit tests only), **runtime-verified** on dev (phone width, 2 Nov, dev-check-10: five asks reached Ready, the open sheet updated by itself, "usually about 3 min" showed once measured; the Ready state at 1440 is in Your requests).

In Explore and on `/scroll/<id>` (D-262), "Ask about this" (on the row at the foot, the first row of •••, and the A and ? keys) opens the Ask sheet (`features/requests/ask-sheet.tsx`, drawn by `RequestPanel` when the request session's mode is `ask`); a Reel keeps the E04 sheet below.
The session anchors the question to the paragraph on screen (`openRequest('ask', { stopId })`). The sheet shows the Scroll's own suggested questions (a tap sends one at once; keys 1 to 3 pick one while the box is empty), a box for any question (the counter appears from 240 of 280 characters),
one editable line ("A short Scroll · about …", Change toggles "something new", which sends a free-text ask with no source), and Send. Nothing is asked before typing: no format, no topic.
After Send the card says "Making it now" with the question, "We'll let you know here when it's ready" and "usually about N min" only when the server sent a measured time, "Keep reading" (the request stands) and Cancel.
Ready shows "Open your Scroll"; could-not-prepare shows E07's words with Try again (the same request) and Ask differently.
While recording is paused the sheet says asking is off and sends nothing (the session checks the policy, and the server fences with the recording generation: D-083, D-231). `?` and A open the sheet from the reader, Esc closes it.
Covered by `ask-sheet.test.tsx`, `ask-copy.test.ts`, the ask cases of `request-session.test.ts` and `e2e/ask-smoke.spec.ts` (390 by 844 and 1440 by 900, axe).

## Quick answers, the ••• sheet, Parts and the Reels top bar (v3 S-9, D-244 to D-246)

- **The selection menu** (D-244; status: **implemented**, web smoke-tested; native by unit tests only). Words selected in a paragraph bring a small menu with "Ask", which asks for a Quick answer (below). A phone's own selection menu cannot be extended, so a phone uses the Ask on the row.
- **Quick answer** (D-086, D-253 to D-255; status: **implemented**, web smoke-tested; native by unit tests only; **runtime-verified** on dev, web, 2 Nov, dev-check-9: six answers, each labelled and each within 18 s; the Report sheet was opened and nothing was sent). "Ask" on selected words sends one capped command (`useQuickAnswers`, the scope's `quickAnswerSessionFor`) and a card appears under the paragraph (`QuickAnswerCard` through the reader's `stopFooter`), labelled "Quick answer · not a checked Scroll". It says it is working, then shows the question it answers and the answer, with "Make it a full Scroll" (Ask from here at the paragraph, with the answer's question as the draft; `/scroll/<id>` has the same Ask (D-262), so its card has the button too), "Ask a follow-up" (another Quick answer on the same words), "Report" (the content-error form with the answer's ID, D-255) and Close (the server erases its words). The reader brings a card that appears or grows on screen. When there is no answer it says why in plain words (`quick-answer-copy.ts`): the day or the person's limit is used up, the queue is full, recording is paused (nothing is sent), it failed, or the connection is down. Words inside a card are never offered another Ask. Covered by `e2e/quick-answer-smoke.spec.ts` at 390 by 844 and 1440 by 900 with axe.
- **The ••• sheet of a Scroll** (D-331 to D-333, D-429; status: **implemented**, web smoke-tested; native by unit tests only). `ScrollReaderSurface` draws three rows (`more-rows.ts`, `more-sheet.tsx`): Ask about this, Text version and Report, each with a sub-line and a key (A, T, R). A row that cannot work on the Scroll or screen is left out. Under the list is a button "Share this Scroll" (the whole Scroll, as a link). Covered by `more-rows.test.ts`, `share-stop-sheet.test.tsx`, `friend-picker.test.tsx`, `e2e/scroll-reader-smoke.spec.ts` and `e2e/scroll-keep-smoke.spec.ts`.
- **The Part 2 entry** (D-364 to D-367; status: **implemented**, web smoke-tested; native by unit tests only; **runtime-verified** on dev, web, 2 Nov, fidelity-v3). A step forward is noted per account scope (`part-left.ts`) and said once per entry (`part-arrival.ts`). `partArrival` says "Part 2 · your place in Part 1 is kept" for a step forward in the trail; `/scroll/<id>` gets the same from a note the step forward keeps in memory and the opening Scroll takes once (`use-address-moves.ts`, nothing in the address). `readerContinuations` also names the Part before (`previous`). The "Next topic · as a Scroll" card with Undo, which a new topic used to land with, is gone (D-428, #755): a new subject arrives as a cover, and a Scroll offered with no cover opens at once with no note. Covered by `continuation-moves.test.ts`, `e2e/reader-story-smoke.spec.ts` and `e2e/reader-back-smoke.spec.ts`.
- **The Reels top bar** (D-246; status: **implemented**, web smoke-tested; **runtime-verified** on dev, web, 1 Nov, journeys-v3 and dev-check-4). A Reel's bar has Your Universe at the left and Next topic at the right, as the Scroll reader's bar does; the desktop Reel card has Your Universe before Previous subject. Covered by `e2e/encounter-top-bar-smoke.spec.ts` (390, 320 and 1440 px).

## Private Ask and format requests

Related: #239.

Ask opens a local E04 overlay over the exact parked encounter. The same host owns the path menu
and request composer. The composer uses a bounded bottom sheet with a grab, rounded top corners
and a visible backdrop; wider screens center the same sheet. A desktop Ask-anchor position is
not implemented. Exclusive format/context choices expose radio groups. Close, Esc and Back dismiss it first and preserve paused position and sound.
In Explore a missing sibling is offered in the format switch as something to ask for (it opens this request sheet), and the menu
offers explicit Request Reel or Request Scroll actions. Existing ready siblings keep the normal navigation path. On a Scroll's or a
Reel's own address a missing twin reads "unavailable" at every width and cannot be pressed (D-269): there is no request flow
there, and Reel supply is closed until the owner approves spend.

`features/requests/request-session.ts` owns one memory-only draft/request per AccountScope. It sends
real `supply.create/read/cancel/retry` HTTP commands with the existing encounter capabilities. Private text
is bounded to 500 characters and is sent as a free-text ask: the server matches it to an exact
catalogue topic or closes it as unsupported. Three explicit catalogue suggestions send their selected
canonical intent, without interpreting private prose or claiming inventory. About-this/variant submissions freeze the exact exposure, immutable
asset revision and latest authorised matching session revision; changed sources require a new choice.

A deliberate send/cancel gets a fresh command ID. Unknown transport outcomes freeze the entire
command for exact retry; read refreshes never submit work. Immutable acceptance is separate from
current availability, fenced by scope/epoch/request revision. Polling runs twelve five-second reads, then at most fifty reads
12 seconds apart (about ten minutes, D-285), while the request panel is foreground; it stops on terminal/close/scope end, and can be refreshed
explicitly. Reopening reads current status. Ready never interrupts playback: Open rechecks status,
then uses the existing exact-revision return/open/activation flow. Cancel affects only the caller's
waiter according to server authority; closing is not cancellation. Try again after "Couldn't prepare" is
`supply.retry{requestId}`: the same request goes back to preparing (a refusal to retry leaves it closed and says
so), and an unconfirmed retry is sent again with its exact command. Scope end clears all draft,
frozen command, source, receipt, status and timers. CI fixtures cover these boundaries; actual connected web
and native request journeys remain coordinator-owned acceptance work.

`features/requests/requests-list-session.ts` is the memory-only session behind "Your requests"
(`/account/requests`, E07). It reads `supply.list`, keeps the highest request revision it has seen of each
ask, looks again every ten seconds while the list is visible and something is preparing, and keeps the last
list marked out of date when a refresh fails. Cancel is the same command as in the request sheet, and an
unconfirmed cancel is retried with its exact command ID. A closed "Couldn't prepare" row has Retry
(`supply.retry`, the same request, same exact-command rule) and Ask differently. `RequestsList` and `useRequestsList` can be
mounted anywhere; Keep's Requested view is meant to mount them. Closed-request copy lives in
`request-copy.ts`: it says the request is closed and never names models, budgets or machinery.

## Universe

Related: #238.

Each capability is marked **planned**, **implemented** (in source, covered by CI) or **runtime-verified**
(driven in a browser against a local PostgreSQL, API and worker with worlds formed through the real
Geography and Scenes path and the CI fixture model). A mark that names a day and a run folder (`journeys-v3`, `dev-check-N`, `fidelity-v3`, `room-journey`) was seen on dev that day; the folders are on the coordinator's machine, not in the repository, and `docs/v2/design/fidelity-v3.md` records what the screens looked like.

| Capability                                                                                   | Status                           |
| -------------------------------------------------------------------------------------------- | -------------------------------- |
| Overview and Far levels and a system, drawn in 3D (v3 U-2, D-106, D-107)                     | runtime-verified (web); Android: lane; dev (2 Nov, fidelity-v3): Overview seen, Far not (dev has one system) |
| Planet globe (U03), landed map (U04), region card and Open/return, from the world generator (v3 U-4, D-108 to D-110) | runtime-verified (web; dev, 2 Nov, fidelity-v3); native: not driven |
| Land not reached yet: grey outlines on the map only, never named, counted or chosen (D-109)  | runtime-verified (web, accessibility snapshot) |
| Dust cues and their note                                                                     | runtime-verified                 |
| Lately lens | runtime-verified |
| Search over systems, planets, regions and rooms, on the device only: best match, mono path, fly-to, Back restores the camera (v3 U-5, D-112) | runtime-verified (web, fixture stack; dev, 2 Nov, fidelity-v3) |
| Orbit dial: wheel of systems, big planet, dial of planets, filters All / Lately / With rooms / A–Z, system and planet search (replaces List view; v3 U-5, D-112) | runtime-verified (web, fixture stack; dev, 2 Nov, fidelity-v3); native: not driven |
| Simple drawing: the whole tab as two plain lists, by the setting or by itself when 3D fails (v3 U-5, D-111) | runtime-verified (web, fixture stack; dev, 2 Nov, fidelity-v3); native: not driven |
| Camera, lens and ship memory; after-absence framing; `?focus=last`                           | runtime-verified (web)           |
| Frame-rate readout over the 3D views, behind a device switch that is off                      | implemented; browser-tested       |
| New Universe look on trial: one camera, the planet as one world, the ship                    | implemented; browser-tested (software WebGL); not on a phone |
| Formation story (U05), all five beats                                                        | runtime-verified                 |
| Routes between planets: a "Route to ..." chip on a planet, never a line (D-074)               | implemented                      |
| Desktop D02: full-width map, on-demand Browse and Settings, key hints and zoom (D-395, #662) | implemented; verification in the issue PR |
| Native camera persistence through encrypted scope storage                                         | implemented; abrupt-exit writes may be lost |
| Room stations in 3D beside their systems, a "Rooms" section in the list view (D-051)         | runtime-verified (web: target and list; the 3D drawing is the gallery sample; on dev the station was seen on the map, 1 Nov, room-journey) |
| The ship parked at the planet of the last place (unit-tested), "Return to <planet>" (D-080)   | implemented (the chip is runtime-verified, web) |
| A map of thousands of systems: the sky first, one system's planets at a time, the Simple lists capped (D-417)  | implemented (unit-tested with a 3,000-system fixture; not driven in a browser) |
| Sky regions that merge quiet systems (U08)                                                   | planned (no backend or data yet) |

`/universe` follows artboards U01 to U08 and D02. The map fills the screen; the header and chips
float over it.

- **Overview, Far and a system (U01, U08, U02) are 3D** (`space/space-stage.tsx`, D-106, D-107). One scene holds every
  system: an orange sun, haze in the system's family, planets that revolve and no line of any kind. The camera is the
  level: the whole universe nearer (Overview) or farther (Far, past 68 units: a first tap picks a system and shows its
  card, Open enters), or close over one system. A tap flies in (2.4 s; reduced motion jumps); stepping up takes 0.3 s.
  Type, rings, moon, hue and haze are the server's look (`looks` on the manifest read, asked for with
  `scene-look.v1` and `worldmap.v1`); the client never makes its own. A place with no look (a friend's visit, a world
  not backfilled yet) is drawn plainly: a colour set from its palette, teal haze, no rings or moon.
  Positions come from the persisted anchors and the seed; size never from reading.
- **Labels and targets stay views.** `space-overlay.tsx` places a 48 px button and a label (`placeLabels`) at each
  projected point (a target shrinks, never below 24 px, only where bodies crowd each other: D-107); the canvas is hidden from assistive technology. Where 3D cannot run (no WebGL, a lost context, a
  failed frame, low memory) the Simple drawing (`simple/`) shows the same names in the same order and every place still opens.
- **Planet globe (U03) and landed map (U04)** (`planet/`, D-108 to D-110). A planet opens as a globe: every continent in
  full colour under clouds, turning once in 70 s, with the ring and the moon its look gives it, and the names of the
  regions that have formed written on it. A drag turns it (the camera's pan, in reduced motion the only thing that does);
  "Drag to rotate · tap to land" and one "Land on <planet>" button take the person to the map at planet level. The map is
  the same planet flat, with irregular region borders: formed regions in colour with their names in screen space (never
  scaled with the camera), land not reached yet in flat grey under cloud (D-109). Choosing a region drops the camera
  about twice as close, dims the rest and opens a dark-glass card with one encounter. Everything is drawn from
  `scene-core`'s `worldmap.v1` generator (`buildGlobe`, `buildMap`, `chartWorld`) by `use-planet-world.ts`, built after
  the first frame and kept by the session. The look (type, hue, rings, moon, sites) is the server's; a planet without
  one is drawn plainly, regions on sites in the order they were made. A press within 350 ms of the camera moving is
  ignored, so a drag that ends over a region or the globe does not choose or land. Back from an encounter lands on
  the planet's map at planet level, with the region marked "<region> · you were here" and an orange dot
  (`universe-here-marker.ts`: a private marker kept in the account scope's storage, purged with the scope, dropped after
  14 days, cleared when the person chooses that region again). The card offers Open and Close only: there is no read
  yet for more encounters from a region. Open goes through the real encounter engine; the encounter carries a
  "From <region> · <planet>" chip that is Back (`encounterOrigin`).
- **Accessibility of the planet views.** The drawing is hidden from assistive technology. The globe has one control, and a
  formed region on the map is one 48 px target named "Name, a region", in site order; the plain list (Simple drawing) names
  the same regions in the same order. Grey land has no target, no text and no press handler. A friend's planet turns
  but does not land.
- **Routes.** Only the Cartographer's routes (between planets of one system) exist, and they are a "Route to B"
  chip on a planet (D-074). No line is drawn on any screen.
- **Dust (U01 "Emerging").** `POST /v1/universe/emerging/read` gives opaque cues. They are drawn as toon nebulae
  (one large at the centre when nothing else exists, small ones past the systems), never labelled, never a
  destination; a tap explains them in one sentence. U01 "Empty", loading and Offline draw the quiet sky only
  (`space/sky-backdrop.tsx`; the old still stars are its fallback).
- **Lately.** Lately dims quiet places and sorts recent ones first (activity, never existence).
- **Search** (`universe-search.ts`, `universe-search-panel.tsx`, D-112). The field replaces the header over the live
  map. It searches the places already on the device and, for the person's own universe, the rooms of the stations read
  (`/v1/rooms/stations`): systems, planets, regions and rooms, best match first, each with the letters that matched and
  a mono path ("Region · Inference & serving · Machine learning"). A tap, or Enter on the lit row (arrow keys move it),
  flies to the place and Back restores the camera; a room opens its room. It makes no request, keeps no query and never
  offers land that has not formed. `/` opens it from the focused map.
- **The orbit dial** (`dial/`, D-112) replaces the List view on phones and tablets. Touch the system row to open the
  wheel of systems, turn it (drag, or the arrow keys on the focused wheel), let go to choose; the chosen system's
  planet at the top of its dial is shown big as its real globe, and a tap lands on its map. The chosen system is its
  name and a chevron, with no arrow into the system (D-317). Filters All, Lately (not quiet), With rooms and A–Z are plain
  words with counts behind the filter button of the open wheel, and shown while systems are searched; one search for systems
  (wheel open) and one for planets (in this system or everywhere), whose matches are a paper card under "In <system> / Everywhere".
  It is built from the reads the Universe holds (`buildDial`): nothing is fetched or written, and land not reached yet
  is neither listed nor counted. The design's "N uncharted" chip is not drawn (D-109).
- **A map at scale** (D-417, #674 slice 4.3; *implemented, unit-tested with a 3,000-system fixture*). The Universe declares
  `sky: ['scene-sky.v1']`, so its session reads every system as one compact entry first (the label index) and loads a
  system's planets, regions and routes only when that system is wanted (`universe-session.ts` `applyInterest`, which gives
  `core.want` the union of: the systems the drawing reports in detail through `setDetail`, the system the camera is in, the
  one picked on the map, the systems Back would return to, the system of the ship, the systems a formation story is about
  and the system a list or the dial is open on through `keepSystems`). A map of at most 24 systems is read whole in one pass behind
  the sky read (one geography read, one manifest, its chunks: the old reads plus the sky read) and first drawn once its
  planets are in, so today's sizes behave exactly as before; the per-system loads are for larger maps. `universe-places.ts` reads the map as
  the sky's systems (replaced by their own chunk once loaded) plus the loaded places: `places()`, search, the outline, the
  dial and the Simple lists therefore name **every system** and list the planets of the **loaded** ones; a system that is not
  loaded still says how many planets it has (`planetCount`, from the sky) and its row offers "Show planets", which opens it.
  The Simple lists and the desktop outline show the first 60 systems and say "Showing 60 of N systems. Search to find the
  rest."; the dial's wheel only draws the items near its middle, and keeps the planets of the system it rests on loaded.
  Limits, stated honestly: a remembered camera on a planet or region whose system is not loaded when the map first opens
  (a map of more than 24 systems) is not restored, the camera starts on the whole map without a notice, and the ship is
  not parked at that planet until the person visits it again; a system's planets appear a moment after the camera first
  reaches it; the planet search of the dial and the outline find only the loaded systems' planets, while a system is found by
  its name wherever it is. `?focus=last` flies to the last place only when its system is loaded.
- **Renderer level of detail** (D-417; `space/detail-set.ts`, `space/space-anchors.ts`, `space/scene/far-field.ts`,
  `space/scene/build-scene.ts`, `space/space-renderer.ts`, `space/camera-rig.ts`; *implemented and unit-tested; the shaders
  and the draw cost were checked in a standalone Chromium page with real WebGL, not in the app and not on a device*). A map
  of 24 systems or fewer is built whole, exactly as before. A larger map builds full meshes only for the systems in the
  detail set: the focused, picked, scripted and ship systems, then the nearest to the camera target within 60 scene units,
  at most 24, with a 1.25 hysteresis so a system on the edge does not flicker. Every other system is one point of a shared
  `THREE.Points` glow field coloured by its haze. Systems enter the detail set one per frame and leave at once, releasing
  their geometries, materials and textures; a changed definition rebuilds only the systems that changed. `anchors()` returns
  at most 160 anchors, on screen (and a margin), nearest the centre first, so the labels and tap targets over the canvas stay
  bounded however many systems exist. The renderer reports its detail set to `session.setDetail`, and the stage tells the
  session how far the whole-universe view may zoom (`universeZoomMax`): the nearest approach of 24 scene units is reachable
  for any extent, while a map that fits today keeps its limit of 2.5. Differences to know: far points have no ground haze
  plane and read a little more saturated than full suns, which shows only at scale; the stations of systems out of detail are
  not drawn; a planet is painted on entering the detail set (about 300 ms in Jest), so the first frames of a system may show
  its sun before its planets.
- **Simple drawing** (`simple/`, D-111). The whole tab as the two lists of `simple-views-finalized.html`. It is on by
  the setting ("Simple view" on the dial, "Simple drawing" in desktop Settings; remembered on the device with the
  camera) and by itself when WebGL is missing, the context is lost, a frame fails, the system warns of low memory or
  the browser says it has 1 GB or less. Turning the switch off tries 3D again. Its rows are plain: no boxes, no chevrons,
  a thin line between them, and a green switch. At 1024 px and up Settings holds the switch and Return to map; fallback keeps the complete list visible without opening Browse.
- **Frame-rate readout** (`frame-rate/`). "Show the Universe frame rate" in Settings → Accessibility, off by
  default and kept on the device, puts one line over your own Universe: frames per second while the 3D loop draws, the
  share of frames on time (at most 51 ms after the last: one missed refresh at the 33 ms cap), the longest gap and the
  median CPU time of a draw, over the last two seconds. It reads the loop's own frame stamps (`SpaceView`'s
  `onFrameTime`), changes nothing about how a frame is drawn, and says "No 3D frames" while the loop rests or a planet's
  SVG view is up. Under it, one line for each of the last four flights of the new look, timed from the ask (a tap, a
  key, a pinch let go) to the landing, marked "again" for a place already visited, with any shader programs linked on
  the way (`voyage/flight-legs.ts`). Last, a "touch:" line says what the fingers did last on the new look: the ship
  held and what it is pulled to, where it was let go and what that did, a pinch's spread and whether it moved a stop
  (`onGesture` in `voyage-inputs.ts`). A frame drawn outside the loop (stamp 0) makes no gap. It exists to measure
  the Universe on a real phone and goes when that work ends.
- **New Universe look on trial** (`voyage/`). "Try the new Universe" in Settings → Accessibility, off by default and
  kept on the device, swaps the map of your own Universe, and of a friend's you visit, for the Round 7.3 look:
  - **One camera along a ladder of stops** (`ladder.ts`): the whole universe, a star, a planet, its ground. The stored
    camera is unchanged (`focusId`, `landed`, `frame`); the stop follows from it, and `frame` holds how far you turned
    what is in front of you. Tap a name and the camera flies there (`flight.ts`, pure): distance changes
    exponentially, falls in faster as it nears (`gravity`), and climbs to the shared star between two of its planets.
    A flight out eases back the way it came in. A pinch follows the fingers (`pinch-gesture.ts`): the camera comes
    nearer or goes farther as they spread or close, turning toward the place under them; past a step of 1.4 it moves
    one stop and the flight leaves from where the pinch left the camera, quicker; short of it the camera eases back.
    Fingers are followed by id (`stage-touches.ts`): one lifting pauses the pinch, one landing again carries it on
    from where it was, and the pinch decides when the last finger lifts. Fingers that come down during a flight hurry
    it to its stop, then the camera eases to where they have taken it. A pinch out from a star keeps it alone; the
    other stars come in with the flight it asks for.
    A long pinch crosses several stops one after another, the first at ×1.4 and each after it at a further ×4, and a
    trackpad's scroll is followed by the camera and moves a stop each time it has turned that far (`wheel-steps.ts`); a
    mouse notch and `+`/`-` move one stop; the Back pill and Escape climb one stop, the ground to its globe first
    (`climbOneStop`). The level rail at the right edge (`rail-stops.ts`, `level-rail.tsx`) has a dot for each stop you
    can reach from where you are, the current one yellow and named, each a button "Go to …" that flies there. For your own
    Universe whose stars have groups (#871, `voyage/groups/`) the ladder reads Other universes, Universe, Supercluster,
    Cluster, Star, Planet, Ground and opens at your supercluster; see `features/universe/README.md`. On the web the stage takes every touch (`touch-action: none`), so a pinch never zooms the page.
    While the camera flies one line says where it is going ("Going to X · tap to skip", read out once; it fades as the ship arrives), and a tap
    anywhere skips to the end of the flight. The skip's tap target stays mounted between flights, letting touches
    through and hidden from assistive technology: a browser sends the rest of a touch to the element it began on, so a
    target removed on landing would cut off every touch that began mid-flight. Reduced motion cuts instead of flying.
  - **The play at a star** (Wave 4, #879, `voyage/play/`; your own Universe only): a finger on a star's sun drags it and
    its planets trail on springs, gliding home when let go; a finger on a planet pulls it on a rubber band that snaps
    back; a finger held still on empty sky, then moved, stirs the dust motes instead of turning the view; a press on a
    station flies the ship to its side before the room opens. Keys on a desktop: I J K L, P and T. Nothing is stored
    or sent and nothing moves for good; see `features/universe/README.md`, "The play at a star".
  - **The bent sky** (`sky-lens.ts`, `sky-bend.ts`, `sky-pass.ts`): the background bends round the masses in front of
    it and the bodies never do. A solar system bends space as one mass round its planets' orbits, centred on its sun; a
    star alone bends round its glow; a planet bends space only when it is alone at its own planet stop; nothing bends on
    a planet's ground. The sky is on its own three.js layer; the trial's driver draws it alone into a render target,
    draws that to the screen in one full-screen pass bent round up to six lenses (stretching the sky into arcs outside
    a group and zooming it evenly inside, nothing mirrored; faint far smudges in the deep field give it arcs to draw), then draws the bodies and the ship over it unbent. The bend
    moves as the masses and the view move and eases in and out. Groups that overlap on screen bend as one mass round
    them all, so no part of the sky is bent twice. A faint deep field of 40,000 stars, in the trial look
    only, gives it something to show. The shipping map's stars and its single pass are untouched.
  - **The planet as one world** (`globe.ts`, `world-texture.ts`): a sphere wearing the `worldmap.v1` globe band,
    painted into a pixel array a few milliseconds per frame, Mercator in latitude so continents keep their shape. Grey
    land not reached yet shows from orbit too, outlined as one shape, never named, counted or tappable. The sea is the
    prototype's: a lit ball from orbit, a deep flat gradient on the ground; a halo of air rings the globe; clouds lie
    over the sea and the grey land, never over formed land, and gone on the ground. The ground is the same sphere from nearer, through a longer lens (24°, eased
    in as the camera falls) so the land is seen nearly from above: no cross-fade. Near a planet its sun and the haze
    under it fade away, and a ringed planet's rings and moon come back gradually as the camera leaves. A friend's
    planets wear every continent in colour and name nothing: a visit shares no regions. On the ground a third texture,
    a patch of the band round the place you land, is painted from the same loops at about 1.5 texels per point with
    the prototype's coast widths in points (a white shelf at 0.2, 22 wide; foam 7; ink 2; borders 1.8); it comes in as
    the camera nears the ground and is not painted under reduced motion, where the ground keeps the whole-band texture.
    On the ground, opened land and land not reached are told apart by colour, coast and weather, never by a count
    (D-109): land not reached is one flat grey (the prototype's ground grey, or a lighter or darker one where a planet's
    own sea or land would swallow it), inked darker, with a shaded coast where opened land has the pale shelf and foam;
    the ground has no weather, so a white cloud is never taken for opened land. The patch paints all of this; the
    whole-band texture, which shows where the patch does not reach, carries a mask of land not reached and keeps its
    weather (the clouds) in a layer of its own, which the globe's shader uses on the ground to give that land the same
    grey and take the weather off, and leaves in place from orbit.
    A region's name, the point the camera comes down over and where the ship stands are one point well inside its land
    near its middle (`region-centre.ts`, the prototype's `rg.c`), not the generator's label, which is often on the shore.
  - **The ship** (`ship-motion.ts` pure, `ship-layer.ts`): parks low in the sky (hovering gently, still under reduced
    motion), round the globe, or on the region you came down over, never on a button; drag it and the view leans.
    Stars and planets pull it (`ship-gravity.ts`, pure): each bends where the held ship is going toward it, a star from
    farther (170 pt plus its size on screen) and harder than a planet (150 pt), fading to nothing at the edge with no
    jolt, all together never more than 0.62 of the way, so the finger always wins; a ship dragged past one curves
    toward it. Let go within 70 pt (plus the body's size) and it goes there; a little farther out (125 pt from a star,
    110 from a planet) it is drawn in, seen to fall for about half a second, then goes; reduced motion goes at once.
    The same rule holds at every level (#1014): a galaxy in a cluster, a star in a galaxy, and, above the stars, a
    cluster at a supercluster and a supercluster at the web (`groups/group-pull.ts`: 70 pt and 125 pt from the group's
    edge, its size counted at most 36 pt), which fly as their named buttons do and say "Going to X" as the ship starts to
    fall in. Flown, the ship has a depth (`ship-depth.ts`): smaller, dimmer and shorter far up the screen, larger toward
    you, and the camera moves along its view up to 5 per cent with it; none under reduced motion. A ship flown by the keys is pulled and taken as a dragged one is, at every level.
    Regions and rooms keep the prototype's pull (0.45 within 64 pt, caught within 70, never drawn in). Where letting
    go would go is the place the finger is nearest (a body's edge, not its middle), so a room beside its star is still
    the room. A fall ends where it is when a flight, a pinch or a turn takes the view, and a body past the edge of
    the ship's room is reached at that edge. While held, the place it would go to
    glows, faint at the edge of a pull and full where letting go would go there. A ship carried nearer a body and held
    inside its fall ring is taken from the hand after a moment (a quarter of a second near the body, longer toward the
    ring's edge; never under reduced motion, where letting go near it goes at once), drawn in and flown to, as if let
    go; the rest of that touch leaves it be. One picked up already inside a ring, beside its star, may be carried away. The springs step at most 1/120 s, so
    the ship moves the same at any frame rate, and it is told where places are as each frame is projected
    (`SpaceView`'s `onAnchors`), not after React shows them. A finger that moves less than 6 pt is a tap (it calls the
    ship home), and a second finger lets go of the ship and pinches. W A S D fly the ship from the keyboard (22 pt a
    press; the arrows turn the view): it is held while they are pressed, so places pull it, and let go 0.7 s after the
    last, as a lifted finger lets it go. Hidden during a flight and a pinch.
    **On the ground the ship is always landed** (`ship-ground.ts`, `ground-home.ts`, pure): upright on the land, flame
    off, with a soft shadow under it (a radial gradient drawn under the ship in the same layer, never a line or a ring).
    It stands on the region the camera came down over while that point is inside the ship's room on screen; once the
    view turns away it stays landed at its spot near the bottom of the screen and the land moves under it, and it
    goes back to its region only when the region has slid under it. Take it and it lifts off over 0.2 s (flame on,
    a rise of a third of its size, a little larger, the shadow smaller, fainter and drifting away from the light); let
    go and it settles over 0.3 s, the shadow returning, where it was let go (a tap sends it home; letting go over a
    place or within its pull goes there, as at every other stop). Under reduced motion there is no tween: still when
    landed, drawn lifted while held. The "X · you are here" pill names the **opened region under the ship's fins**,
    found by ray from the camera to the globe and a point-in-loops test (`ground-hit.ts`, handed to the controller
    through the frame's `regionAt`); over the sea or over land not reached it shows nothing, and only regions the
    planet names count (never closed land, never anything that counts it, D-109). It rides its region's point while the
    ship is over it, hangs under the ship elsewhere, and is not shown while the ship is held, lifting, settling or
    flying (the controller's `onStands`).
  - **Names** are placed so that none covers another, the header or the chips (`placeLabels`); a name with no free spot
    is left out until you come closer, and its button keeps it for a screen reader. Stations say what is live. Below
    the whole universe only the star you are at is named, and no name sits on its sun; from the whole universe rooms
    keep their buttons but not their written names. Names on a planet's land are ink with a cream halo; on the
    ground only they are heavier and larger (Bricolage 800 at 16 px, a second copy under the name for a stronger halo, a
    box 24 high and 9 px a letter wide so no name is cut: `GROUND_LABEL`, `groundLabelWidth` in `scene-parts.tsx`).
  - **Return to X** shows at any stop when the ship is parked somewhere other than the place in view, except at the
    star of the parked planet: pressing Back from a planet lands on its star, which must not at once offer the planet
    you just left (`returnOffered`, `voyage/return-chip.ts`). It still shows at the whole universe, and at another star
    or planet. The old look offers it at the whole universe only.
  - **Chips and names, finished in the new look only.** The List view chip and the Lately chip (while off) take a dark
    glass fill (`rgba(10,20,28,0.55)`, `SpaceChip`'s `glass`) so they read over pale land; with Lately on, the written
    names of quiet stars and planets dim to 0.7 (`calmNames`, `voyage/calm-names.ts`), as the old look's labels do;
    names on land are not dimmed. One planet whose world cannot be drawn shows as its plain list here too
    (`onRefused` reaches `VoyageStage`), as in the old look.
  - It drives the map's own scene through `SpaceView` with a camera driver (`voyage-driver.ts`, `SpaceCameraDriver`
    in `space-renderer.ts`); without the switch nothing of it runs and the animated steps down play as before. The
    driver is made of parts: where places stand (`voyage-chains.ts`, pure), which way the camera looks
    (`voyage-view.ts`), the planet as one world (`planet-close-up.ts`) and the ship; `voyage-control.ts` is what the
    stage and the driver say to each other. The per-stop facts are one table (`STOPS` in `ladder.ts`).
  - **No stall from a rebuilt scene.** A flight never rebuilds the scene (the voyage's layout leaves out the last
    place, which only parks the old map's rocket). When a scene must be rebuilt (a place formed, Lately), the renderer
    takes the new scene's shader programs while the old one still holds them, so none is linked again mid-flight; the
    globe's program is compiled ahead. The browser spec checks that no flight frees a program.
  - **Search from every stop, and the sky's answer** (`universe-header.tsx`, `voyage/search-sky.tsx`). Beside Back, at a
    star, a planet and its ground, sits a small dark-glass search circle ("Search your universe", 48 px, where the prototype
    draws 44), which opens the same search card as the magnifier at the whole universe; `/` works everywhere as
    before, Escape closes the card wherever the focus is (typed in the field it is handled there, since a text field
    keeps the key from the screen's own listener), and choosing a result flies there. While search is open the stage, not the screen, dims the
    sky, so the matched stars can shine through it. With nothing typed the dim is flat (as the old map's). With a query,
    every system that holds a match (a system itself, a planet's or region's system, a room's system) keeps its light
    under a soft yellow glow and a thin ring (`voyage-search-lit-<id>`), and the rest of the sky drops to about 28 %;
    a query that matches no system dims the whole sky. Only systems are lit, and only those the stop draws (from a
    star, its own). The card reports the lit systems through `onLit` (`systemsOfResults`); the sky is drawn by SVG
    over the canvas, takes no touch and is hidden from assistive technology (the results list is how a person
    chooses), and never animates, so reduced motion needs no change. With the switch off the old dim and the old
    header are unchanged; on a desktop Browse still carries search and no sky answer is drawn.
  - **Landmark pennants** (`landmark-points.ts`, `Pennants` in `voyage-stage.tsx`): what you earned on a planet stands
    on its globe as the old globe's pennant (`LandmarkMark`, gold or cream), on the same spots (`landmarkSpots`, the
    first earned first), where the globe faces the camera, a little larger on the ground. Not a place: no button, no
    target for the ship, hidden from a screen reader (the collection lists them). None on a friend's planet.
  - **Room stations** (`station-look.ts` pure, `station-layer.tsx`, `StationLayer` in `voyage-stage.tsx`): a room's
    station is the prototype's picture (`STATION_SVG`: cream hub, dark visor with three yellow lights, blue panels, a ring
    and an antenna, tilted 14 degrees) drawn flat over the canvas at its anchor, under the buttons, with a soft warm glow
    1.5 widths across. The scene's own three.js station is not drawn in this look (`BuiltSpace.showStations(false)`, which
    the camera driver calls on every scene it is attached to; the group stays so its anchor, name and button do not
    change). It is as wide as its anchor's radius on screen times 2.6, between 18 and 150 points (the prototype's
    `clamp(46 * s, 18, 150)`): about 62 points at a star, as at the prototype's room stop, and smaller from the whole
    universe. The station still sits beside its one system and its 48 point button, named "Name, a room", opens the room.
    It stands in open space off that system, clear of its planets' orbits and of every sun on screen by 12 points, and a
    forming dust cloud stands clear of the suns and stations the same way (`stand-apart.ts`, `stand-apart-scene.ts`):
    each frame the driver slides them in the camera's plane from where the shared model placed them.
    The room's own face stays: its accent colours the ring (a near-black accent is lifted so it can be seen). A station
    with a `sky` (a member's, D-174) shows the prototype's seven lights round it, lit as many as the room has, once it is
    34 points wide or more (they fade in to 70); an outsider's station shows none, and no count or score. A live
    station's antenna light is red and swells (steady under reduced motion), a calm one (Lately) is dimmer with no
    blinking. Motion is the prototype's: the antenna light blinks while `sin(2.6 t + phase)` is over 0.2 and the
    station hovers 1.5 points on `sin(1.1 t + phase)`; under reduced motion the light is steady on and the station does
    not hover. These run as three looping `Animated` clocks for the whole layer (blink, hover, pulse; native-driven on
    a phone, and only started when a station on screen needs them), read through keyframes sampled per station, so a
    screenful of stations costs three animations and no render; the layer is not rebuilt by a timer. The layer takes no
    touch and is hidden from assistive technology. Not drawn: the prototype's turning and twinkling of the seven lights,
    the room's emblem (too small to read on the hub). With the switch off the old map draws its own stations as before.
  - **Sizes** (`features/universe/README.md`, "Sizes"). The product's own breakpoints decide, so a tablet takes the phone
    layout and a desktop (1024 px and over) its own: the ship parks lower and leans from further down, the key hints
    name the new keys in a column bottom right (arrows turn, `+`/`-` one stop, `/` search, Esc back up, drag your ship to fly), the zoom buttons
    are not drawn (they changed a scale the new look never reads), the planet's caption stands under the globe, and
    the frame-rate readout stands under the header instead of over it. On the smallest phone (320 x 568) the caption
    still meets the globe: a known gap. With the switch off every size is as before.
  - **What we have in common** on a friend's Universe (`features/visit/`, behind the switch only): a chip at the whole-universe
    stop dims the friend's systems whose names you do not have to 25 % and rings the ones you do in yellow. Names are
    compared on the device, folded as search folds them (`systemsInCommon`); your own names come from the Universe session
    already in memory, or one sky read of the kind the tab makes. It is off on arrival, shows no count, and is not shown when
    your own universe is empty. A friend's map in the new look is pinned to the Light values, as your own Universe is.
  - **The crossing to a friend** (`features/visit/`, `features/universe/crossing/`, behind the switch only). When
    `/visit/<handle>` first mounts, whatever started the visit, the film plays full screen over the visit's loading
    (7.5 s the first time for that friend on this device and account, 3.6 s after) while the visit read runs behind it. A
    tap or Esc skips to the end; under reduced motion it is a 0.26 s dark cut. It names the friend and, only if the read
    and your own names were back by film time 0.47, the names you have in common; if the visit says "not shared" or is
    offline before film time 0.3 the film is stopped and the screens for those are shown. Leave plays the film home
    (3.8 s) and lands on your Universe. A screen reader hears one polite line ("Going to ...'s universe", "Going home").
    With the switch off there is no film and Leave goes back as before.
  - **Beyond your universe** (`voyage/outer/`, behind the switch only, your own Universe only). One more stop above the
    whole universe: a pinch that closes the fingers, a wheel notch out or `-` flies the camera out to 3.3 times its
    distance, and your friends' universes stand round yours as bubbles with their names (5 to 10 on screen, the rest
    reached by panning the field with a drag, the arrows or the ship's lean) among seven unnamed decorative ones, which
    are no button, no count and not in the accessibility tree. The header says "Beyond your universe" and "14 friends";
    each friend on screen is a button "Ravi’s universe" that opens a small card ("Another universe", the name, Visit), and
    Visit opens `/visit/<handle>` (the film is the visit's own); the one chip, "All friends (14)", opens a list of every
    friend, whose rows go straight to the visit. A pinch spreading, a wheel notch in, `+`, the Back pill
    "Your universe", Escape or the browser's Back come back (the list closes first); the stop is never kept: it is
    dropped when the tab blurs, so Leave on a visit lands on your own universe. The roster is the Friends list's own
    paged read, started when the flight out starts and dropped on leaving; "14 friends" is the order the roster gives
    (oldest profile first, the owner's leaning A). With the switch off, and on a friend's Universe, none of it exists
    and `-` and the wheel do what they did. Covered by `e2e/universe-outer-smoke.spec.ts` (390 x 844 and 1440 x 900,
    the wheel, `-`, a pinch by CDP, the three ways back, a visit through the card, the list, the accessibility scan).
  - **Maps of the planet** (`voyage/maps/`, `features/universe/README.md`, "The maps of a planet"; behind the switch only).
    At the ground of your own planet a chip "Map of <planet>", the `M` key and a tap on bare ground open map 1, the
    whole planet as a flat drawing of the ground's own world with its formed regions named and the list of them under
    it. A region's row opens that region's own map (map 2: its land, its next Scroll or Reel and its other format with
    Open, "you were here"); so does a region's name on the ground, which no longer opens the old region card in this
    look, and so does a tap on an opened region's land (on the ground and at the planet stop, and on map 1 with a
    44 point target for every region and the nearest winning within 24 points of its edge): only the sea and land not
    reached count as bare ground. Land not reached yet is one grey shape with no name, count or press, and neither map says anything about what
    is closed or how much is left. Back, Escape, the header's Back chip, hardware Back and the browser's Back each go
    one step: map 2, map 1, the ground it was opened from. Looking at map 1 sends nothing; map 2 does the card's one
    preview read. The stage under a map stays mounted but is unreachable. `e2e/universe-maps-smoke.spec.ts`.
  - Not yet: the camera's fall into a friend's Universe after the film (the map simply appears under the flash), the
    white of the way home fading over your own Universe, the prototype's desktop board in full (its rail and search card at the left, the camera held at the middle of the
    screen), moving the ship by keyboard.
  - `e2e/universe-voyage-smoke.spec.ts` flies universe → star → planet → ground and back, checks grey land is never
    read out and browsing sends no write; pinches with two fingers, and with fingers that come down mid-flight; checks
    Escape, Light against Dark and the plain-lists fallbacks (no WebGL, low memory, a lost context); a flight's line and
    its skip; the search circle at a star, a planet and its ground, and the rings the sky draws for what is typed; the desktop's key hints and the absent zoom buttons; the readout clear of every control at 1440 x 900, 820 x 1180 and 320 x 568, and the planet's caption clear of the globe's targets and the notice at 820 x 1180; and reports the frames of each stop and each flight. `e2e/visit-smoke.spec.ts` visits a friend's Universe in the new look, with the in-common chip (its absence with the switch off), and checks Light against Dark.
  - Tracked on #806.
- **Desktop D02** (`universe-panel.tsx`, D-395). From 1024 px the map uses the full available width.
  Browse opens a modal over it: search, selected-place details, Resume and Orbit when available, and the complete
  systems, planets and rooms outline. Settings holds Lately and Simple drawing using the same account-scoped device
  memory as before. Opening or closing either surface changes no camera frame, geography, selection or consumption
  evidence. Escape and browser Back close the surface before dismissing a picked place or stepping up; closing
  returns focus to its trigger. `/` from the map opens Browse's search field. The map stays mounted at the same size.
  The automatic WebGL fallback and manual Simple drawing keep their full accessible lists without Browse being open.
  Phone navigation retains the orbit dial. Visits expose no private regions, activity, collection or rooms.
- **A region's two formats** (`universe-cards.tsx` `RegionCard`, #709, D-404, D-405). The card shows the format the
  person leans to in the topic first, and when the same explanation also exists in the other format it adds "Watch as a
  Reel" or "Read as a Scroll" on its own row, under a full-width Open. Either opens exactly the asset shown.
- **A system's Reels and Scrolls** (`system-finds-sheet.tsx`, `readSystemFinds` in client-core, #697, D-403). A system
  can form before its first planet, and a region's card was the only way in, so a system with no planet had nothing to open.
  "Watch or read" opens a sheet of the system's Reels and Scrolls from three places: the chip in a system's view, the
  orbit dial and the Simple list (also the desktop Browse panel). Each row opens in its own reader by address, and Back
  returns to the system. A format with nothing in it says "No Reels in <system> yet." A system no longer on the map says
  so, with no link. Opening the sheet reads the list once and records nothing. A friend's universe has none.
- **The collection** (`collection/`, `universe-collection-reader.ts`, v3 S-4, D-214 to D-216; *implemented, runtime-verified on the fixture
  stack in `e2e/universe-collection-smoke.spec.ts`, and on dev, 2 Nov, fidelity-v3: the waiting card and the list sheet*). The person's own session reads their landmarks, this
  week's Orbit, the next Part to resume and the topic of each planet (`readCollection` in client-core) when the tab comes to
  the front and when the map's geography changes. A landmark stands on the planet of its Scroll's topic as a small pennant
  (gold or cream) painted on the globe and the landed map at places `landmarkSpots` picks; with no such planet on the map it
  waits ("Gold finish · waits for its planet"). The map carries no chips of the collection (the Universe set draws none): the
  newest landmark is a paper card over the bottom of the map ("New landmark" for a week after it was earned, "Latest landmark"
  after, D-363; its name, "from <planet> · gold finish", "See it"). "See it" flies to the planet the landmark stands on, or,
  for one that waits, opens the sheet that lists every one with its finish and where it stands and says why a waiting one has no
  place yet (D-401). Its close button, or See it, folds the card to its pill for that landmark on this device
  (`collection/landmark-seen.ts`, account-scoped storage); a newer landmark opens it again (D-402). The card is one line where a full card would reach the picture (D-319): on a globe, where it sits under
  Back above the globe so it clears the planet's name and hint, on a landed map, and on a screen under 760 px tall, where a
  full card would reach the sun. The one line wraps to a second where its words do not fit, so a name is never cut, and on a phone under about 600 px tall a globe's name and hint are set smaller and stand above the chips, never on them (D-392; `e2e/universe-collection-smoke.spec.ts` at 320 x 568). With only the week to say the card has no button. The Orbit is one quiet line of
  text inside the card ("Orbit · 1 of 3 days this week"; never a ring on the map, D-087) and the yellow chip ("Resume Part 2
  of 3") beside it opens the next Part by its address. With no landmark yet the card speaks of the next Part, or of the week.
  On desktop Browse carries the same as a paper list and the map carries no collection card, and so does the Simple drawing, so the
  landmarks are readable without the drawing. The markers
  do not move, so reduced motion changes nothing about them. A friend's universe is never given a collection. Cloud thinning
  and an Orbit ring were not built (D-088, D-087).
- **Return.** The camera, lens and ship's place persist per device in the account scope's storage
  (purged on logout, account switch and privacy reset). The ship is parked on the planet of the last place
  (hidden under Lately). After three days away the camera starts framed on everything and a "Return to <planet>" chip
  flies back. `/universe?focus=last`
  flies there.
- **Formation (U05).** Plays once per committed transition (the server decides): dust, gathering,
  protostar, star and orbit (new systems only), planet. Reduced motion shows the last frame.
- **Never evidence.** Looking, panning, searching and choosing a pin create no observation, exposure
  or command. Only the Reel or Scroll that Open starts is an encounter.

Accessibility: every place is a 48 px button named "Name, a planet" (", hypothetical" when it is); keyboard on the web pans with
arrows (on a globe they turn it), zooms with + and - (or the wheel), Home refits, "/" searches; focus rings use the dark-surface
token; reduced motion stops drift and plays the formation as one still.

### Space renderer (v3 U-0 gate, U-2 in use; D-073, D-100, D-106, D-107)

`features/universe/space/` draws the space views with three.js. The Universe tab uses it for the Overview, Far, a
system and the Empty, loading and Offline sky; a planet's globe and map are SVG (D-108). It is also reached through the
developer gallery page `/gallery-space` (builds made with `EXPO_PUBLIC_KS_GALLERY=1`; `?scene=universe` draws the
tab's own layout of a labelled sample universe, for the frame numbers; `?scene=maps` draws the two maps of a planet over
labelled sample data, see `features/universe/README.md`).

| Capability | Status |
| --- | --- |
| One three.js scene (orange sun with haze, painted planets that revolve, no lines, nebula dust, stars) | runtime-verified (web, browser) |
| Systems, stations, dust and quiet (Lately) places from the real Universe data, as buttons over the canvas | runtime-verified (web, browser; `e2e/universe-space-smoke.spec.ts`) |
| The parked ship, and the grey drawing of quiet places under Lately | implemented (unit-tested; the gallery's sample universe draws the ship) |
| Camera rig: Overview, Far and System as distances of one camera; pan, zoom, fly in (2.4 s) and out (0.3 s) | runtime-verified (web); unit-tested maths (`camera-rig.ts`) |
| Web canvas host: a DOM canvas, WebGL 2 context made by three.js | runtime-verified (web, browser) |
| Native canvas host: `expo-gl` `GLView`, `gl.endFrameEXP()` each frame | runtime-verified (Android emulator lane; no phone or iOS yet) |
| 30 fps cap (a frame at most every 33 ms), time step clamped to 0.1 s, pixel ratio capped at 1.5 | runtime-verified (web: 33.3 ms mean on the real tab; Android emulator) |
| Loop stops when the route is unfocused, the app is not active or the tab is hidden | runtime-verified (web); native: implemented (unit tests, not driven on a device) |
| Loop stops when the canvas is scrolled off screen | runtime-verified (web only; native does not report it, see D-100) |
| Reduced motion: one frame, no loop, a fly is a jump | runtime-verified (web, Android emulator) |
| No WebGL, context creation failure, context loss or a failed frame: the Simple drawing, the whole tab as two plain lists (D-111; the developer gallery keeps the dark `SpaceSimpleLists`) | runtime-verified (web; on the emulator a failed context creation showed the lists) |
| A new native surface after resume replaces the renderer and loop; unmount releases them | implemented (unit tests, not driven on a device) |
| Low memory: `AppState` `memoryWarning` shows the Simple drawing; a browser with `deviceMemory` of 1 GB or less opens as the lists (D-111) | implemented (unit tests; the warning is raised by iOS, not known on Android; no device-memory reading on native) |
| Labels and tap targets are RN views at projected points; no raycasting | runtime-verified (web, Android emulator) |
| The first open and the three steps down (below) | runtime-verified (web, browser, software GL; `e2e/universe-animations-smoke.spec.ts`) |
| A friend's own look, derived on the visitor's device from public ids | implemented (unit-tested; `e2e` draws it only through the plain fixture) |
| Landmark markers, constellations | planned (later slices) |

How it fits together. A platform canvas host (`space-canvas.web.tsx`, `space-canvas.tsx`) hands `SpaceView` a
`SpaceSurface`. `SpaceView` loads `space-renderer.ts` (three.js) on first use, builds the scene from a
`SpaceDefinition` and runs one loop (`render-loop.ts` over the pure clock in `frame-clock.ts`). A scene is a pure
function of the time `t`, so one frame is a valid picture. `space-model.ts` lays the projected places out as a
definition and `camera-rig.ts` aims the camera; both are pure. When the definition changes (Lately, a new place,
the ship) the scene is rebuilt in place and the camera, glow and any fly in flight are kept. Textures are plain pixel
arrays (`texture-data.ts`), because Hermes has no canvas. Tests stand in for the GPU with `fake-space-gpu.ts`. The web
smokes are `e2e/space-gallery.spec.ts` and `e2e/universe-space-smoke.spec.ts`; the emulator flows are
`maestro/space.yaml` and `maestro/universe.yaml`.

Files (`features/universe/`): `universe-session.ts` (state, history, memory, dust), `universe-layout.ts`
(pure placement of labels and the outline), `space/` (the 3D views, above), `planet/` (the SVG globe and landed
map, drawn from `scene-core`'s world generator), `universe-bodies.tsx` (the formation story's star and planet),
`universe-places.ts` (the map as the sky and the loaded places), `universe-surface.tsx` (phone and desktop layout),
`universe-panel.tsx` (D02 panel), `universe-lists.ts` (the lists the panel, the Simple view and the dial share), `simple/`, `dial/`,
`universe-header.tsx`, `universe-cards.tsx`, `universe-search.ts`, `universe-search-panel.tsx`,
`formation-presentation.tsx`, `animation/` (the animations, below). Choices are in D-039, D-108 to D-110, D-114 to D-116.

### The first open and the three steps down (v3 U-6; D-114 to D-116)

Four animations, each a pure function of one time value `t` (`animation/player.ts` advances it by the time between
`requestAnimationFrame` stamps, clamped to 0.1 s a frame and accepted at most every 33 ms): the first open (21.2 s),
entering a system by ship (5.3 s), entering a planet (4.0 s; the ringed version when it has rings or a moon) and
entering a world (3.2 s). Only single steps are animated (down: these four; up: a cross-fade): every single step up is a 0.3 s cross-fade (D-093, D-116) and a long
jump goes straight to its destination. None plays under reduced motion, with Simple drawing or on the desktop layout.

| Capability | Status |
| --- | --- |
| `animation/` pure timelines (`enter-system.ts`, `enter-planet.ts`, `enter-world.ts`, `first-open-timeline.ts`) and the player | implemented (unit-tested: each starts and ends on the screens it joins; the planet lands within a pixel of the globe at three stage sizes) |
| The 3D scene follows a script (`space-script.ts`, `script-director.ts`): camera, rocket, parked ship, close-up glow, ring and moon hand-over | runtime-verified (web, software GL) |
| The planet view's own globe laid over the 3D planet; the live map opened from the globe by a clipped circle | runtime-verified (web) |
| The session's gate: taps ignored while one plays, Back/Up/Escape jump it to its end frame | implemented (unit and component tests) |
| The first open: claimed once per account (`claimFirstOpen`) only once its WebGL context exists, remembered on the device, Skip, Escape and hardware Back (while the tab is in front) end it; the real screen is never rebuilt at the handover; an account with places gets a 0.3 s cross-fade at 19.6 s (D-115) | runtime-verified (web); native not driven on a device |
| The cap holds while they play (frames at least 32 ms apart, drawing buffer at most 1.5 pixels per pixel) | runtime-verified (web) |

How it fits together. `UniverseSurface` calls `useUniverseAnimation`, which notices a step down while rendering (so the first
frame is already the animation's first frame), starts the player in a layout effect and closes the session's gate
(`withTransitionGate`). `UniverseStage` draws the step: the 3D stage with the renderer's script (a system, a planet), the planet
view's globe laid over the planet by the projection the renderer reports each frame (`GlobeLayer`), or the globe and the live map
in a clipped circle (`WorldLayers`). The screen being left stays on screen, fading, while the destination's chrome rises
(`step-chrome.ts`, `ChromeSlot`); values move through `Animated.Value`s written from the clock, so a frame re-renders nothing.
The first open (`animation/first-open.tsx`, `space/first-open-renderer.ts`) is its own three.js scene on the same canvas host and
loop, drawn before the real screen is mounted. A friend's universe gets the same steps down (system, planet) and a look derived
on the visitor's device (`features/visit/visitor-scene.ts`).

Not as designed: the first open's star is the approved sun (no painted convection cells) and the asteroids share one painted rock; the
planet view's stars come from the 3D sky until the hand-over; the overview's names vanish at the start instead of fading; the
destination header rises as one piece; the empty state rises as one piece.

## Mounted Keep lifecycle

Related: #234, #246, #344.

The selected inline detail reads the real scope-object KeepPlaceSession. Resume checks current
membership/ref/place before canonical return admission and again before mounting. Changed or
unavailable state blocks restoration with explicit top/return choices. Updated revisions inherit
no membership or position. Detail and restoration alone create no consumption observations.

An actual saved Explore surface warms its exact membership on mount. Save captures its actual
local position synchronously; after acknowledgement and a fresh membership read, a still-current
surface supplies its actual position to the strict server CAS. Every history park, overlay, tab
background, Back and trail restore captures actual measured Reel playhead or the
Scroll's paragraph before pause. Incoming resume values alone are never uploaded. Reel restoration remains paused. Scope end purges and fences late replies.

A parked write may finish after its surface leaves. At most twenty retiring Explore writes, twenty retiring direct-surface writes, twenty visible
card reads and current/detail work share a sixty-four-lease app budget; the core separately caps one hundred entries
and four reads. Unknown writes retain the identical command/body; CAS conflicts need explicit
resolution. Returning to that target adopts its retained pending state, without resending it.
An immutable ACK requires a new read. There is no new persistence, socket, polling or observation.
If the first exact membership read hasn't completed before departure, no old capture is guessed
onto a newly discovered membership. A Save whose surface leaves before its acknowledgement keeps
its actual local resume capture; automatic server capture requires a live actual surface. These
races remain unconfirmed rather than claiming that a place was saved.

All client Unsave paths now use the exact membership Remove endpoint. One removal per scope is
prepared by a real Keep read, offers a five-second grace period, then rechecks the same UUID/ref
before dispatch. Undo only cancels that unsent grace period. It closes synchronously before the
request and never restores a removed membership. An unknown response exposes explicit same-body
Retry, blocks replacement commands and offers no Undo. Late receipts never delete list cache
items: current list/context reads decide present status, so replacement memberships survive ABA.
A scope switch cancels the grace timer and synchronously erases the pending private selection.

Direct Reel and Scroll share an actual-surface controller for focus/background/unmount capture,
post-Save fresh reads and explicit unknown/conflict UI. A direct Scroll now offers real Save with
stable same-body retry. Actual SDK/renderer geometry is required; incoming local values alone never
upload. Direct Reel keeps only its private playhead for a future paused visit. Keep cards display
current scoped server places on the current twenty-item page, with at most four simultaneous
readers. Saved cards, selected detail and restore bind the displayed Saved UUID plus immutable ref.
A replacement membership for the same asset cannot supply its place or authorize Remove/restore;
Refresh lets the person choose it explicitly. Explore and direct Reel Remove pass the authoritative
UUID currently displayed. Initial stale A→B preparation mints no removal command, while a previously
unknown A command retains its exact original body for explicit retry. Starting at the top changes
position choice and never bypasses the selected membership check. Keep now draws S01/S02 (D-040); the Requested filter and a real thumbnail await their data. Source/component/protocol fixtures in Actions establish
client behavior only. Root owns real disposable-account endpoint/decoded media/device journeys
and deployment acceptance; this source makes no runtime or final privacy acceptance claim.

### Full-bleed Reel (#234, #359)

The Reel fills the screen (E01); on tablets and desktops it is a column of at most 480 px beside the
rail. The player measures nothing for its height: the stage is the column. Chrome offsets come from
`useEncounterMetrics` (below the status bar, above the tab bar or rail); short screens use the
compact rail. The measured `ReelPage` stays around the stage on native so visibility fencing is
unchanged.

Native Reel page scrolling also fences visibility: the actual video stage is measured against
its current page viewport. Scroll/layout invalidation synchronously pauses playback; only a
current mounted-stage measurement with at least half the stage visible can re-enable the existing
active fence. Monotonic callbacks, route/background and scope-end cleanup prevent late geometry
from reviving an old encounter. Returning to view does not restore play intent. Web retains its
IntersectionObserver, anchored to the video stage. Native geometry tests use labelled callbacks;
real native visibility and status pixels remain a separate hosted runtime gate.

Hosted browser cases measure actual 320×568 to 1440×900 rectangles, reachable hit targets, text
enlargement and unchanged video/lineage across resize, over labelled HTTP/media fixtures (no
decoded playback claim).

## Friends

Related: #377.

Talk links to the real Friends interface outside the tab group. Mounted ephemeral client-core sessions
use current reads, bounded explicit paging, same-body unknown retries and one-time invite delivery.
Presence, visitor visibility and contacts upload are not implied. See
[`features/friends/README.md`](features/friends/README.md) for lifecycle, fragment and evidence boundaries.

## Talk and sharing (D-042)

Related: #242.

- `features/conversations/`: C01 (`conversations-screen.tsx`, `use-talk-inbox.ts`) and C02: `conversation-screen.tsx`
  finds the conversation to open, `thread-view.tsx` is the open chat: `chat-header.tsx` (the face and name over the
  chat, Back with how many other chats wait, D-505), `name-card.tsx` (the card behind them) and `message-list.tsx` (messages by day, in `chat-scroll.tsx`; `use-follow-end.ts` follows the end only for a reader who is there, counted from the content's own height, because a glide draws it further down),
  with `use-conversation-thread.ts`, `message-views.tsx` and `composer.tsx`. `name-card-parts.tsx` has what the card and the
  desktop panel share; `use-can-visit.ts` asks whether the friend shares their universe and keeps only yes or no. The + opens
  `PlusMenu`, then `share-into-chat-sheet.tsx` (from `features/saved/use-kept.ts`, which a room's share reads too) or
  `start-thread-sheet.tsx`; `thread-roots.ts` says what was shared here, `work-pick.tsx` draws picking one and `thread-form.tsx` is
  the last step. What begins in Talk itself is behind its + (`start-something.tsx`, D-506): `friend-list.tsx` picks a friend,
  `new-chat-screen.tsx` is writing to one before there is a chat (`createChatStart` in client-core), and `start-from-talk-sheet.tsx`
  starts a thread from something kept (`kept-works.tsx`). `chat-page.tsx` is the frame of both chat pages; on a desktop
  the list in it can be put away (`list-beside.tsx`, D-514). The logic is
  `createConversationThread` in client-core: first a snapshot, then catch-up reads from a cursor. A message the
  person sends shows at once, says "Sending…" only if it takes long, and "Waiting to send" without a connection; it then goes
  once by itself, and after that it is "Didn't send." with Try again and Remove (D-504). A retry reuses the same command ID. The
  draft is kept in the account scope's storage.
- `features/talk-search/` (D-511): `search-screen.tsx` is the page, `search-column.tsx` the same in Talk's column (`column-search.ts` keeps that
  search in memory, beside the pages), and both show `search-results.tsx`. `use-start-search.ts` picks one of the two. A result leaves its message
  for the page it opens (`found-message.tsx`, never in the address), `use-open-found.ts` reads it into the chat, and `use-found-in-list.tsx` puts it
  in the middle, lights it and offers the way back. While a chat stands there, `useStandsBack` keeps what is new from counting as read.
- Talk's messages, with replies and reactions (D-145 to D-149, Talk v-3 D-504; *implemented, runtime-verified on the fixture stack*): the
  conversation and a thread's messages stand on Talk's ground (`TalkThemeProvider`, `sky` by default; `TalkGround` is drawn once by `features/shell/talk-frame.tsx`, by the Talk list's frame and by a room's `RoomGround`, and the messages, lists and headers over it paint none, D-503),
  a capsule per day, bubbles in runs and the time under each run. `chat-message.tsx` is one message of any chat (the bubble,
  its quote, its reaction chips, holding it in `use-hold.ts`, the swipe in `use-swipe-reply.ts`, the menu, the right click, the keys
  R and E, ⋯ on the web), `talk-message.tsx` gives it a message of Talk and `features/rooms/room-message.tsx` one of a room; `chat-column.tsx` is the part that dims under its menu on a desktop; `use-message-jump.ts` scrolls to a quote's original and lights it; `reactor-sheet.tsx` is "who
  reacted". The message box (`composer.tsx`) holds the "Replying to" chip, and `use-reply.ts` puts the cursor in the box and knows when that message was removed. A shared card (`work-card.tsx`) has "Read together" or "Watch together", which
  opens the same sheet as Start a thread and creates a thread for the same two people (D-149, D-505). The thread's messages
  (`features/threads/thread-messages.tsx`) use the same message.
  Not drawn yet: the Talk list in the new look, the party and places (T-D).
- `features/emoji/` (D-515, #1057; *implemented, browser-tested over labelled fixtures*): the picker (`emoji-picker.tsx`; `picker-rows.ts` places its rows, and only those in view
  are drawn), the list over the box while a code is typed (`emoji-suggestions.tsx`), and the pictures over the message box (`box-emoji.web.tsx`). `use-message-box.ts` in `features/conversations/`
  turns the message into what stands in the box and back. The big list of names is a late file (`load-emoji-list.ts`). `providers/emoji.tsx` says what is an emoji in every text of the
  app and where its file is: `public/assets/emoji/google-1/`, made by `scripts/emoji/fetch-moving.mjs`. `reaction-emoji.tsx` is the same picker for a reaction, behind the + of a held
  message (D-516, #1059), and `conversations/reactor-sheet.tsx` has "Add yours".
- SEEN and Light (v3 T-C, D-150, D-151; *implemented, runtime-verified on the fixture stack; seen on dev, 2 Nov, fidelity-v3: SEEN under the last bubble*): under the
  person's own latest message `message-list.tsx` draws "13:15 · Sent", or "13:15 · Seen" once client-core's
  `peerReadThrough` (from the snapshot and every catch-up page, present only while both people share) reaches it
  (`deliveryWord`). It shows in direct conversations only, never in a thread. While the friend writes, `FriendTypingRow`
  (`chat-scroll.tsx`) draws three dots after the last message (D-507): `use-friend-typing.ts` reads the scope's
  `friendTyping`, and a message of theirs that arrives in the open chat ends the signs before it. A sign from before the chat opened does not count. `thread-view.tsx` says `scope.noteWriting` as the person
  writes; the server decides whether the friend is told. The
  switches for both are rows under "In direct chats" in Account, Privacy, Sharing & visibility
  (`features/visibility/visibility-panel.tsx`: "Seen" and "Show when I'm typing"; turn one off and you don't see theirs). Light in Appearance is Talk's Daylight (D-503), a device preference
  for the whole app (`appearance`, Account → Appearance, #666, D-400), read once at the root and given to
  `TalkThemeProvider` by `PreferredAppearance` (`providers/device-preferences.tsx`), so no Talk component knows the setting.
  `e2e/talk-seen-smoke.spec.ts` runs both people over labelled HTTP fixtures that keep the server's mutual rule.
- `features/sharing/`: `share-sheet-body.tsx` is what a sheet container renders for H01: it needs only the exact
  asset revision, the title and a close callback. It reads the account scope and the API origin itself, and wraps
  `share-sheet-content.tsx`, which switches between `share-menu.tsx` (Send to a conversation, Copy link, Share
  elsewhere, Stop sharing this link) and `send-to-friend.tsx` (`friend-picker.tsx`, a note, Send, Retry). The container, the encounter's sheet, owns the header, pauses playback while the sheet is
  open, restores it in `onClose` and keeps the sheet out of Back history (D-006 k). After "Open chat" the body
  closes the sheet, then navigates through `platform/after-pending-back`: on the web the encounter removes its
  history marker with an asynchronous Back, and an address pushed before it lands would be popped again.
  `shared-links-section.tsx` is the P02 card and `shared-links-screen.tsx` its page, mounted through
  `features/privacy/privacy-extensions.ts`.
- A hint on the `inbox` scope invalidates the Talk queries (`TALK_QUERY_KEY`); a missed hint is recovered by the
  30 second poll, focus and reconnect. The Talk tab shows an unread dot.
- Not built: a new-message button, starting a conversation from a
  friend's row, Report and a native `/s` deep link.

## Pause and Resume personal recording

Related: #381.

Privacy & history now mounts recording controls independently of Clear. The AccountScope's policy
session fails collection closed while checking, offline, backgrounded or awaiting an ambiguous
choice. Global AppState and browser focus/storage signals reread current authority; toggles retain
the same scope and privacy epoch. Browser storage signals are disposable hints, never authority.
The native platform UUID source is installed before policy requests. Native scoped storage is
encrypted platform storage (see "Native storage" below), durable a moment after each write.

Discovery/revisit/navigation, region Open, offer/direct activation, explicit actions and Keep Remove
capture their original known recording generation once. Transport retries preserve the entire body,
including generation. Direct open and saved-place writes keep their existing protocols. Necessary
actions remain usable under a known paused policy. Unknown policy cannot invent a generation.

A recorder uses the actual accepted activation command UUID as its server session ID and requires
matching current on policy plus original eligible producer/activation generation. Pause and unknown
status discard buffered intervals and reset visibility/playback baselines. Resume cannot revive old
offers, ACKs or retained recorders; open a fresh encounter to obtain a supported eligible activation.
The versioned outbox preserves immutable original-generation batches, validates correlated terminal
ACKs, and counts/discloses old v1 batch loss rather than guessing provenance. Intake is not growth.

Authored protocol/component/browser fixtures cover these fences, unknown retries, paused Save and
fresh activation. The suites run locally and in Actions (D-030). Actual API/database evidence qualification,
connected web/native/device journeys and final source composition/deployment remain Root-owned
acceptance requirements. This source does not close full privacy, export or account deletion.

## Native storage (D-045)

Related: #249.

On Android and iOS the account scope's storage is `createSecureKeyValueStore` over `expo-secure-store`
(`platform/secure-key-value-store.ts`, wired in `platform/scope-storage.ts`; _implemented, emulator-verified in
the native lane's journey_). The session token and the sign-in verifier use the same secure store
(`session-tokens.ts`, `sign-in-binding.ts`).

- The store is synchronous, like `localStorage`: memory is the working copy and changes reach the platform through one
  ordered queue. A change is durable a moment after the call. A failing backend (locked device, lost key) loses
  persistence only: after a failed index read or write it stops writing values (the persisted index is never overwritten blind) and retries the index later.
- It is bounded (256 keys, 1 MiB; the oldest written go first), so callers treat it as a cache that can miss.
- Scope keys are purged when the scope ends (sign-out, account switch, Clear, account deletion). Mounting a scope also
  removes what a killed run left under another account or epoch. The deletion receipt id is outside any scope.
- The `expo-secure-store` config plugin keeps the data out of Android backups.
- Test builds: `EXPO_PUBLIC_KS_TEST_API=1` (the native lane's test API, `docs/v2/engineering/native-lane.md`) lets the
  client use plain HTTP to localhost and makes the Android manifest allow cleartext. Never set it for a build that ships.

## Content threads and snippets (#243, D-046)

Routes: `/threads/<id>` (C04, `?m=<membership>&r=<revision>` from Talk or the share sheet), `/threads/<id>/snippet/<messageId>`
(the snippet viewer) and `/threads/<id>/read/<assetId>` (a Scroll read inside the thread). Talk (`/conversations`) lists
direct conversations and threads together; a thread row shows its people, the last message and an invitation badge.

- Talk fidelity (v3, #497, D-326 to D-330; status: **implemented** (web smoke over labelled fixtures; native by unit tests only), **runtime-verified** on dev, web, 2 Nov, fidelity-v3: the T3 rows). The Talk list
  (`conversations-screen.tsx`) has THREADS, PEOPLE and ROOMS. It is the first column beside a conversation from 1024 px and beside a thread from
  1280 px (`conversations/talk-inbox-pane.tsx`, `talk-columns.ts`), unless the person put it away on this device (D-514). A conversation has the "In this chat"
  panel from 1236 px, while its chat keeps 400 px (`chat-rail.tsx`, `shared-here.ts`, D-505). A part is painted as a world from its Scroll's ID (`threads/part-world.tsx`) in the
  header, the thread card and Talk's list. `NewSinceDivider` (`message-views.tsx`) draws "New since you were here" over what came after the
  person's own stored read position. Covered by `talk-smoke.spec.ts` and `thread-party-smoke.spec.ts` (390 and 1440, axe).
- `features/threads/thread-screen.tsx` is C04 (D-509): it loads the thread and shows the invitation, what went wrong, or
  `thread-view.tsx`, the open thread. `world-cluster.tsx` draws the worlds of the header from `threadStanding` (client-core), and
  `world.tsx` one of them: ring, check, faces, or a plain disc for a part that is gone. `next-part-button.tsx` is the round button.
  `thread-card.tsx` is the card behind the name and the panel of a desktop, one content from `thread-card-parts.tsx`; a row of it opens
  that part's own sheet (`part-sheet.tsx`). `thread-plus.tsx` is the thread's +: the call before a part, and a moment.
  `thread-player.tsx` plays a Reel under the header at once when Watch was pressed, over `use-thread-player.ts` (which part plays, and its
  controls). It folds to one bar (`player-bar.tsx`, `use-player-fold.ts`) and plays on; a sheet over it makes it wait. `live-line.tsx`
  says for three seconds that a friend moved on, while `world-cluster.tsx` carries their face to the next world; it is kept nowhere.
  `part-end.tsx` is the card at the end of a Scroll read in a thread: finished or not, and the next part; a Reel as the next part is asked
  for with `watch-next.ts` and plays in the thread underneath. `thread-messages.tsx` has the day capsules and a time under each run (another
  author, five minutes or a new day starts one). Which part is selected is kept in the account scope's storage on this device only.
  `ThreadHeader` (`thread-chrome.tsx`), `episode-navigator.tsx` and `thread-encounter.tsx` are what a room's own thread page still uses.
- **Where everybody is (v3 T-D, D-065, D-152, D-153, D-509).** The worlds carry the faces of the members who share a place, a row of
  the card says it in words, and the people have "On Part 2 · Sat 24 Oct" or their handle. "Hide where I am" is off by default.
  `use-thread-places.ts` reads the places (first read, hints, focus, a 20 s poll). The thread's own player is the only thing
  that tells the thread where this person is: `on` when a Reel was opened with Watch (`ThreadPlayer`), and the
  Scroll reader tells `on` once the Scroll has opened (`StartedPart`; pressing Read tells nothing, D-235), `finished` when a Reel plays to its last second (`ReelEncounter.onFinished`) and when the
  Scroll reader's "I've finished this part" is pressed (the address carries the part as `p`). The automatic ones send
  nothing while recording is paused or not known (D-153); the button is a deliberate share and still sends. Opening the thread, its
  card or a part's sheet, folding the player and the snippet viewer tell nothing. Single-item threads have none of it. No clock time is
  drawn: a place carries a day. Covered by `world-cluster.test.tsx`, `thread-card.test.tsx` and `e2e/thread-party-smoke.spec.ts` (two people in two browser
  contexts; axe at 390 × 844 and 1440 × 900). _Implemented; the places **runtime-verified** on dev (1 Nov, journeys-v3 and dev-check-3), the screens of D-509 not yet._
- `reel-encounter.tsx` plays a Reel inside a thread. Only an explicit Watch opens and activates an exposure and mounts the ordinary
  `ReelPlayer`: the thread's player mounts it after Watch was pressed and it plays at once (`startNow`), with the buttons of `own` drawn by
  that player; a room's thread page shows the poster with its own Watch. The full-screen `snippet-viewer.tsx` does the same for a
  moment ("Watch from here") and always has a Back to thread button that returns to the same message.
- `share-moment-sheet.tsx` (H03 for a Reel) picks a range in whole seconds with steps and "Here". `use-snippet-send.ts` sends one snippet once.
- `share-stop-sheet.tsx` is Share a moment for a Scroll (V3 G5, D-292, D-293): Share offers it for the paragraph being read (D-429), and the sheet shows its words. In a thread it sends into that thread; in Explore or on `/scroll/<id>` it first lists the person's joined threads whose series holds this Scroll (the only ones the server accepts a snippet for; each of the 20 newest is read once), and says so when none does. It sends the exact revision and a passage anchor with a hash and no words, and an optional message. A call, a stop over one passage and the end of the Scroll are not offered, and Share in the dock shares the whole Scroll instead (`whyNoMoment` says why in the sheet H opens). The viewer opens a shared moment in the same reader, at its stop. _Implemented; not runtime-verified on dev._
- `snippet-card.tsx` shows a moment as its range with Play, a passage as its quote with Read in context. It marks a corrected source "Updated" and a withdrawn one with a
  quiet note and nothing to open.
- `thread-scroll-reader.tsx` and `scroll-open.tsx` read a Scroll in the thread, in the same `ScrollReaderSurface` as `/scroll/<id>`,
  with the card of `part-end.tsx` ("I've finished this part", then the next part) at its end and a Back to thread control (D-234); Parts and related moves are not offered
  there. _Implemented; covered by `e2e/thread-scroll-smoke.spec.ts`, which also checks that it reports its reading to the recorder exactly as `/scroll/<id>` does, and nothing while recording is paused; not runtime-verified on dev._
- For the screens owned by the Explore, Reel and Scroll work: a Reel screen mounts `ShareSheetBody`, which now offers
  "Explore with friends" (`features/sharing/explore-with-friends.tsx`: pick friends, name, "Create thread · N friends").
  The Reel and Scroll encounter screens can reuse `ShareMomentSheet` through the hooks in
  `features/threads/`. `ReelEncounter` gives the player's parent its height (`stageMaxHeight` is that screen's own prop) and draws the compact controls through `controls={{ tapToToggle: false, controlsRef }}`; if the player's props change, adapt there.
- Not built: keep listening, a thread's own Like and Save (they stay on the full-screen
  encounter), thumbnails on episode cards, native text selection for passages.

## Idea rooms (#245, D-051)

Routes: `/rooms/<id>` (R01 preview of a private room a person is invited to, before joining; for a member, # general under the room's header, Rooms v6) `/rooms/<id>/feed` (the room opened on its Feed channel: what residents found in the library and what they remember, v3 R-8: `features/rooms/feed-screen.tsx`, `feed-post.tsx`, `resident-sheet.tsx`; the Feed is a channel of the room (Rooms v6), a row of the room's list once it holds a post; v3 R-8b adds members' posts beside residents' finds: Hot, New and Top tabs (and the window under Top), the line "Votes come from people only · agents can't vote", a vote on every post (`feed-vote.tsx`: an up arrow and a number, one control of at least 44 px, no list of who), a member's post with their headline, words and one link (a library card or a plain source link, `feed-post.tsx`) and the "Post" sheet (`post-sheet.tsx`: headline, words, a Reel or Scroll from their own Keep list or a source address; it never opens or previews the address); v3 R-8b adds the Feed's row in the room's list (who posted or replied last, "Vega posted a find · 12 min", with a red dot while it is new; it replaces the live strip and the Now strip of D-276), a post's own page header (`post-bar.tsx`: the vote and the source as a plain link) and the orbit ring on every AI label (`orbit-ring.tsx` in `ai-label.tsx`: "Agent ring" for a screen reader; there is no way to draw the label without it); the resident's profile (`resident-sheet.tsx`) says who made it, its interests, since when, when it last spoke and may next post, its recent posts, Mute residents here (the member's AI level for the room), and Report; status: **implemented** (jest, web smoke over labelled fixtures at 390 and 1440 with axe), not yet runtime-verified on dev) `/rooms/<id>/t/<discussionId>` (R02 discussion: a thread as a page of its own, or, for a topic the maker pinned, a channel under the room's header) and `/rooms/<id>/threads` (every thread, with its sorts).
Talk (`/conversations`) lists the person's rooms and invitations under the conversations (D-006 o); a room has no tab.

- `features/rooms/room-screen.tsx`: for an outsider, the dark room header and `PreviewBody` (who is here to help, the labelled
  AI inhabitants, the pinned question, guidelines and Join, or the plain reason the person cannot join); no member, activity
  or online count is drawn there. For a member it is `member-room.tsx` (`MemberRoom`, Rooms v6): the header (`room-header.tsx`: Back to Talk, the room's emblem,
  the title "Space room · 4 here" (a number only from three, D-069) over "# general ▾", which opens the list, and the faces of who has
  the room open, which open the people), then the channel on the room's own ground (`identity/room-ground.tsx`, D-296: the kit's ground and
  ink, cream cards). The channel is General (`GeneralStage`: a Watch together stage while a Reel is on, the AI notice
  (`ai-notice.tsx`) until the member taps "Got it", the "while you were away" card, the answer to a question the member left, an honest
  "Quiet right now · last person wrote 3 h ago" worked out on the device with a way to leave a question, then `OpenDiscussion`), the
  Feed (`feed-screen.tsx`) or a topic the maker pinned. The list (`channel-list.tsx`, rows in `channel-row.tsx`) is one list of
  channels and threads in v5's order, read with `useRoomChannels` from `rooms/channels/read`: a Watch together row (live, or offering a
  Reel), Channels (general, Feed, pinned topics), Threads with "All N", and who lives here. A row has one shape: an icon, a name, one small
  line (`channelLine`), a red dot that reads "new", and a Live tag only on a running Watch together. Showing a channel moves the person's
  read mark (`markRead`) and its dot goes. The people (`people-panel.tsx`, `useRoomMembers`) are "Here now", "Not here now" with a coarse
  last-here and "Living here · written for this room", with the ring mark "resident, AI". The "+" in the message box (`plus-menu.tsx`) offers Share a Reel or Scroll
  and New thread. The room menu (`room-menu.tsx`) holds About and guidelines, AI here (only with residents), Pins, Room sky
  and Leave; Notifications come later. `/rooms/<id>/threads` (`all-threads-screen.tsx`) is every thread with the Hot, New
  and Unanswered sorts (`topics-list.tsx`, "Share into room" in `share-into-room-sheet.tsx`).
  `useRoom` keeps the lease (`setPresence` every 25 s while the room is open and visible, `away` when it closes) and listens for the room's
  hints (`AccountScope.watchRoom`); the room layout (`room-workspace.tsx`) holds the room, its list and its people for the screens in it.
  Phone: the list and the people are sheets; from 1024 px they are the panes beside the channel (below).
- Private rooms (Rooms v6, PR 5a and 5b, D-497 and D-495, V6_P09 to V6_P12): Talk's Rooms section has a "New private room" button (`TalkList`, `conversations-screen.tsx`; the first-visit screen has it too), which opens `new-private-room-sheet.tsx`: a name (1 to 80 characters), a look from five worlds (`look-picker.tsx`, the room's own emblem in each; the looks are `PRIVATE_ROOM_LOOKS` in `client-core`, so every one passes the server's contrast rule), friends to tick (`friend-checklist.tsx`, the person's friends with the people they talk to first, read by `readFriendChoices`) and "Make the room"; the room is made by one command that is kept for a retry (`createNewPrivateRoom`), and the person lands in its # general. The ticks stop at 19 (the default limit of 20 less the maker). After the room is made the sheet says "<name> is ready." and offers "Or send a link" with Copy link (it makes the link and copies it in one step, because the room shows the secret once; "The link works for 7 days"; Copied cannot be pressed again, since a second link would end the one just sent) and "Open the room", which lands in # general (`onMade` is called by that button). A private room's row in Talk says "Private". The room menu is its own for a private room (`room-menu.tsx`, pages in `private-room-pages.tsx`): the maker has Invite friends (with "Anyone in the room can invite"), Members (with Remove and a confirm), Name and look, Pins, Notifications and Leave; another member has Invite friends (only while the maker allows it), Members without Remove, Pins, Notifications and Leave. The Invite friends page also has "Or copy a link" (5b, `LinkSection` in `private-room-pages.tsx`): with none, Copy a link makes and copies it; with one, it says when it ends and offers Copy a new link ("A new link replaces this one") and, for a member, Stop my link; the maker has one control, Stop all links (N) after a confirm, because the maker's stop ends every link of the room. The maker's menu ends with Delete room ("Only you, as its maker"), which asks "Delete <name>? Its messages go for everyone. This can’t be undone." and then goes back to Talk, where the room is gone. The link fragment rules are shared with friend invitations (`platform/capability-link.ts`, `rooms/room-invite-link.ts`). The maker pins and unpins a topic (`pin-rights.ts`; members see pins and cannot pin), and "Leave room" asks first when the person is the last one. A refused invitation is shown in neutral words (the server refuses with one word for every reason). While a room is being made, or its answer is lost, the sheet ignores the scrim, Close, Esc and Back so a retry is for the same room (Cancel is the person's own way out), and it announces the made room once. A private room has no AI notice, no quiet-room prompt, no sky and no "Living here" or ring in the people; General begins with "<maker> made this room · invite only". The "<name> joined" lines of V6_P10 need a join time the server does not send yet, so they are not drawn. Covered by `new-private-room-sheet.test.tsx`, `private-room-menu.test.tsx`, `room-link-screen.test.tsx`, `platform/capability-link.test.ts`, `talk-private-room.test.tsx`, `e2e/rooms-private-smoke.spec.ts` and `e2e/rooms-links-smoke.spec.ts`.
- `features/rooms/discussion-screen.tsx`: the same thread as a friend's. It reuses `EpisodeNavigator`,
  `ThreadEncounter` (given a `readHref`, so a Scroll opens in the ordinary reader), `ShareMomentSheet`, `SnippetCard` and the
  composer. There is no Ask bar: a resident is asked by an @mention or from a message's menu, and what an ask that ended without a reply came to is one line above the composer. `room-messages.tsx` draws the messages like Talk's, in Talk's own list (D-513): a capsule for each day, a person's bubbles in runs under their name in their colour, and a resident's each with its name, its AI label and a bubble with its colour round it (`ResidentHeader`, `AiLabel` with a `colour`). What came in comes up, also here. It also draws the cards (on one paper, `chat-paper.ts`) and the markers for a removed message, a deleted account and a message from someone the reader blocked. A message that names the reader stands on a yellow band over the whole width of the chat. An open discussion reads afresh when the person comes back to it, and when the Friends session announces an accepted block or unblock (`announceBlocksChanged`, a counter in the scope's query cache). `inhabitant-bar.tsx` is the only way an inhabitant speaks: a button to ask each one, with the reason when it
  cannot be asked. A message has the menu of Talk's (`conversations/chat-message.tsx`, which `room-message.tsx` gives a room's message to), and `room-message-rows.tsx` adds "Start a topic from this", "Ask <name> about this" (the resident's name in the room), "Other side",
  "Challenge" and "Useful" (v3 R-3, D-167, D-168; a resident that is busy or resting is named with the reason and its row
  is off), and "Start a thread from this" on a shared card; a resident's answer to an ask says "Asked by Lena ·
  The other side" (`ask-words.ts`, `resident-message.tsx`) and has Challenge and Other side beside it. `start-topic-sheet.tsx` is
  the title and one of four tags; `topic-card.tsx` is the card a topic leaves in General, with the room's own figures;
  `topics-list.tsx` is the forum list (Hot, New, Unanswered, a tag filter, "New topic", replies and who spoke last, Useful on a
  topic only) read with `useRoomTopics`; a topic that began from a message shows it first (`TopicOrigin`). The welcome is in
  the AI notice (`ai-notice.tsx`) and "while you were away" is `away-card.tsx` above General (folded for a Quieter reader);
  `ai-here.tsx` states the room's limits. `room-snippet-sheet.tsx` opens a shared moment ("Watch from here").
- `packages/client-core` holds the state: `createRoom` (preview or member view, join, leave, pause, start, invite, dismiss
  "while you were away"), `readRoomTopics` and `createRoomDiscussion` (messages with sending bubbles, catch-up, asks, pointed
  asks, Useful, pin, hide). Each command keeps its command ID until the
  server answers. A discussion catches up on focus, on reconnect and every 20 seconds.
- Which episode is selected, and whether the player is folded, stay on the device, as in a friend thread.
- Room stations (U01, U02): `useRoomStationsOnMap` reads `rooms.stations` each time the Universe regains focus and passes
  the stations to `UniverseSurface`, which draws a 3D station beside the system it names (angle from the room's ID, just
  outside the outermost orbit; its ring in the room's accent and its emblem as a sprite over the hub, dimmed under Lately, D-170; the Simple views are a final design and draw no emblem), adds a target "Name, a room station" and a "Rooms" section to the list view, and opens the
  room on a tap. A read that fails leaves the map as it was. A visit to a friend's map passes none.
- Residents written for the room (Rooms v6, PR 6, V6_P03, V6_P06, V6_P07): a resident's colour is the swatch name its cast row carries, and `residentColourOf` (`identity/room-emblem.tsx`) is the one place that turns it into a value: the bubble's edge, the AI label over it (`labelColoursOf`: ink words on a light colour, cream on a dark one, and a colour between the two a little darker, so the words always read at 4.5:1), the mark's tile, the mention chip and the @ picker's face all use it. The name itself is in the ground's own ink (D-513). Every resident's ring says "resident, AI" to a screen reader, in a message's head and in the people. The role words ("Explains, with finds from the library", "Pushes back when a claim goes too far", "Tells the story behind it", "Connects it to other things") are `AI_INHABITANT_BLURBS` in the contracts, sent as each resident's `blurb`; the people's "Living here · written for this room" shows them with the footer from V6_P07. A scene's lines are ordinary resident messages (`trigger: 'scene'`); the one that names a person is its last line (`asksAPersonIn`, `client-core/room-residents.ts`), so it stands on the yellow band for that person and its time line reads "Asks a person in" (a welcome's reads "The room opened"). "Quiet for N minutes" stands above a scene's first line and "Residents wait for a person now" under its last, both worked out from the messages alone (`sceneQuietWords`, `residentsWaiting`), and "Residents are resting today" is one line under the header while the room view carries `residentsResting`. Covered by `room-messages.test.tsx`, `people-panel.test.tsx`, `member-room.test.tsx`, `client-core/room-residents.test.ts` and the scene test in `e2e/rooms-smoke.spec.ts`.
- A room's face (v3 R-4, D-170; `features/rooms/identity/`): `RoomBand` draws the kit's ground, its faint motif with one slow loop
  (`band-motion.ts`: opacity and transform only; **reduced motion is a still frame**). What stands on a band reads the kit's ink (`useBandTone`, `BandTag`).
  `ChannelHeader`, the channel list's band and `RoomHeader` (the preview) stand on it with the room's emblem (`RoomEmblem`, SVG from `shapes.ts`, the
  one description of every frame and glyph); the Talk row shows the emblem; the people panel and the @ picker show a resident's mark (`ResidentMark`, a glyph on
  a square-cornered tile, hidden from screen readers). Among the messages its name and AI label say who speaks (D-513). The art is hidden from screen readers. A server that sends no face
  (`identity` absent) keeps the dark band. `emblem-raster.ts` draws the same outlines into pixels for the station on the map (below).
- Make it a Reel (Rooms v6, #966, D-500, V6_P10 and V5_04 board 6; status: **implemented** (unit tests and a web smoke over labelled fixtures in `e2e/rooms-reels-smoke.spec.ts`; native by unit tests only), not yet seen on dev): under a Scroll card of the library `features/rooms/reel-cards.tsx` draws "Make it a Reel" while the server says the room may ask (`reel.state` is `can_ask`), and instead of the button how the ask stands: "In the queue, N ahead of yours" (or "Next in the queue"), "Being made, about 15 to 25 minutes", "Open the Reel" when it is ready, or "Could not make this one" with "It didn't pass its check" (the engine made it today and it did not pass; a failure that used nothing brings the button back). The card the queue posts says "Nothing was used up" or "It didn't pass its check" by whether the engine had run. A refused ask says its limit with the number the server named ("You've asked for 2 Reels today", "This room has asked for 3 today"). The words are a live region, so a screen reader hears the queue move. A world with no Reel maker says "Reels can't be made here yet". A refusal leaves the button and says which limit in words without a number ("You've asked for all your Reels today", "This room has asked for all it can today", "Reels are resting today"). The posted card (`PostedReelCard`) has no author, no reply and no reaction, and reads "<Name> asked for the Reel" only when the server named the person. There is no "Try again" on a failed card and no entry in the + menu: the button belongs under its Scroll, and the screens draw no picker. The screen reads the newest page again while a card is queued or being made, since the queue moves without a new message; the words and the ask outcomes are in `client-core/src/room-reels.ts`, and the ask keeps one command ID until the server answers. Covered by `room-messages.test.tsx`, `client-core/room-reels.test.ts` and `room-discussion.test.ts`.
- The sky (v3 R-5, D-174 to D-176; status: **implemented** (web smoke over labelled fixtures; native by unit tests only), **runtime-verified** on dev, 1 Nov, dev-check-3 and room-journey): the channel list's band draws the sky as seven stars and "n of 7" (never a count of people); the room menu's Room sky row opens it. `SkyContent` (`sky-content.tsx`, `constellation-view.tsx`) draws the seven stars as a fixed arch (lit and unlit), shows a tapped star's act and day, and offers the three-name vote (counts only after you voted, changeable until it closes; the vote names the constellation the sheet showed, so a stale sheet is refused and the sky is read again). `StartTopicSheet` asks for two sides and a close time (6 hours, a day, 3 days or a week) when the tag is Debate, and `DebateCard` (`debate-card.tsx`) shows the sides, the vote (counts after voting or at the close), the close time and the winner. Covered by `sky.test.tsx` and `e2e/rooms-sky-smoke.spec.ts` (two people in two browser contexts at 390 and 1440, axe, reduced motion).
- Watch together (v3 R-10, D-256 to D-258; status: **implemented** (web smoke over labelled fixtures with two and three browsers, including a dropped connection; native by unit tests only), **runtime-verified** on dev, 1 Nov, dev-check-5 and room-journey): `use-watch.ts` reads the room's stage (`rooms/watch/read`) on a hint, on focus and reconnect, on a 20-second poll and when the phase it shows ends, so a lost hint costs seconds. `watch-stage.tsx` draws R3 A2 "Stage first" above General while a session is on, at 42 percent of a phone (260 to 380 px) and in the reading measure on a desktop: a person who has not joined sees what is playing, who shared it, "N watching" only when the view carries it (from three people) and a Join; a person who joined **on this device** (the controller's `joinedHere`, set only when this device's own Join or Start was accepted) sees the Reel, which this device opens as an ordinary encounter (`useReelExposure`, the same open, grant, activation and recorder as any Reel) only after that tap and unmounts when they leave; a second device of the same person, or a room reopened while their place stands, shows Join and opens nothing. The player starts where the server's clock says and is moved to the clock when it drifts more than a second and a half (`syncSeekSeconds`); Pause is the person's own and Play brings them back to the room's place. The line "0:41 / 1:10 · synced for everyone" is the clock's. `watch-sheet.tsx` is "Nothing on stage right now" (R3 A2 "Nothing live") from the Now strip chip "Watch together · Start a Reel": what was last on the stage, the Reels the room's topic rests on and  The band says "LIVE · REEL" and the desktop rail "Reel live". Joining is kept in the room, so while recording is paused the stage and the sheet say so and offer no Join or Start (D-258).
- The quiet room (v3 R-7, D-242 to D-243; status: **implemented** (web smoke over labelled fixtures with two browsers; native by unit tests only), **runtime-verified** on dev, 1 Nov, dev-check-4 and room-journey): a room nobody has written in for a while says so in its honest quiet line, with "n questions waiting" or "Leave a question" beside it, and offers nothing else: the host's warm-up and the replay of a finished Launch were removed with the Launch (Rooms v6). `QuestionsSheet` (`questions-sheet.tsx`) lists the questions that wait for a person and leaves one (a resident answers now only when the asker keeps "Ask Nova to answer now" on; it is off and says why for a member who keeps messages out of what AI reads). `QuestionReplyCard` (`quiet-cards.tsx`) sits above the room when a person answered the member's question ("Lena answered your question · 2 days later", Read it, Got it). A topic card for a question says "Open for people" or "Answered by a person". `e2e/rooms-quiet-smoke.spec.ts` draws it at 390 and 1440 with axe.
- The station's sky (v3 R-5, D-175, D-176): when a station carries `sky` (a member's), `constellation-sprite.ts` draws the constellation in the Universe style as a flat sprite beside the emblem (lit stars filled in the room's accent, unlit ones hollow, thin lines between lit neighbours, no sparkle or halo), a steadier ring once the room has finished one, dimmed under Lately; the overlay label reads "Name · n of 7" and the lists and the desktop panel say "n of 7 stars" and the constellation's name. A station with no `sky` (an outsider's) and a friend's visit are drawn as before. Reduced motion draws the same still.
- D04, V6_D01 (`app/rooms/[roomId]/_layout.tsx`, `room-workspace.tsx`): the layout holds the room for every screen in it (`RoomProvider`:
  the one room controller, the channel list and the people, through `RoomWorkspaceContext`, so a join or leave changes everything at once).
  From 1024 px a member sees three panes: "Your rooms" over the channel list on the left, the channel in the centre and the people panel on the
  right; an outsider sees the preview alone. The navigation rail is not drawn beside rooms (they are outside the tab stack, like Talk's threads).
- Not built: a focused snippet viewer, sharing a Scroll passage back from a room, reports.

## Feedback and report (#250, D-055)

P03 is an overlay with no route of its own (`features/feedback/`, its README). The encounter's ⋯ and a long-press on a Reel
open it as the `feedback` overlay owner (`session.openFeedback`); the conversation, a room's message options and the friend
visit open it in a bottom sheet (`FeedbackSheet`). The state lives in client-core (`feedback-store.ts` per account scope:
the timed Undo of "Not interested" and the reports kept for a connection; `feedback-flow.ts` per sheet: the forms). The
Operator screen shows the newest reports as card 7 (ids and kinds only); no one else reads them.
