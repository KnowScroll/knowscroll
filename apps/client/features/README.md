# Client features

Expo Router files under [`../app`](../app) choose the screen; feature folders implement the
journey. Begin with the route the person opened, then its screen, mounted session/controller
and the matching [client-core](../../../packages/client-core/README.md) operation. UI components
render values and report semantic actions; backend authority remains on the server.

## Find the owner

| Area | Start here | Journey or boundary |
| --- | --- | --- |
| Account | [account-screen.tsx](account/account-screen.tsx) | Identity, device preferences, sessions and the receipt that survives sign-out |
| Sign-in | [redeem-screen.tsx](auth/redeem-screen.tsx) | Explicit link redemption; opening a link alone does not redeem it |
| App navigation | [app-navigation.tsx](shell/app-navigation.tsx) | Tab/rail navigation and current route |
| Explore | [explore-screen.tsx](explore/explore-screen.tsx) | Mount the encounter or first-arrival screen |
| Encounter | [encounter-session.ts](encounter/encounter-session.ts), [guide](encounter/README.md) | Open offers, activate the chosen encounter, navigate and own its recorders |
| Direct Scroll | [scroll-screen.tsx](scroll/scroll-screen.tsx) | Open, activate, parse and render an exact Scroll revision |
| Direct Reel | [reel-screen.tsx](reel/reel-screen.tsx) | Playback grants and scoped player lifetime |
| Keep | [saved-screen.tsx](saved/saved-screen.tsx) | List actual saved items, restore a place and remove with Undo |
| Requests | [requests-screen.tsx](requests/requests-screen.tsx) | Private request receipts and current readiness |
| Universe | [universe-screen.tsx](universe/universe-screen.tsx) | Read geography/scenes, browse and claim formation presentation |
| Friends | [guide](friends/README.md) | Exact handle lookup, invitations, rosters and leased availability |
| Talk | [conversations-screen.tsx](conversations/conversations-screen.tsx) | Talk's list of threads, people and rooms, what begins there, and the direct chats (D-505, D-506) |
| Threads | [thread-screen.tsx](threads/thread-screen.tsx) | Member-only discussion under the worlds of its parts, one card with the parts and the people, coarse shared places and per-person reading (D-509) |
| What if | [branch-screen.tsx](scenarios/branch-screen.tsx) | Open a thread branch; choosing a direction is separate from proposing one. Off in every world (D-436): [the switch](../providers/made-to-order.tsx) decides whether any of it is drawn |
| Rooms | [room-workspace.tsx](rooms/room-workspace.tsx) | The room's layout: one room, its channel list and its people for every screen in it; three panes from 1024 px (D-499) |
| Notices | [banner-host.tsx](notices/banner-host.tsx) | The in-app banner for a message (D-508), a mention (D-494) or a match invitation (D-498) and the reads behind it; the room's Notifications sheet is in `rooms/notify-sheet.tsx` and the row badges in `rooms/room-row.tsx` |
| Sharing | [shared-links-screen.tsx](sharing/shared-links-screen.tsx) | List/revoke the person's links; API serves the public `/s` landing |
| Privacy | [guide](privacy/README.md) | Recording, export, Clear and deletion |
| Visibility | [guide](visibility/README.md) | Choose what friends may see; current server revisions govern writes |
| Friend visit | [guide](visit/README.md) | Read the owner's published copy; drop it on exit or refusal |
| Reports | [guide](feedback/README.md) | Report with one stable command ID; Not interested belongs to Experience |
| Operator | [operator-screen.tsx](operator/operator-screen.tsx) | Authorized diagnostic reads; no consumer scores or internal prompts |
| What each person has | [feature-parts.ts](access/feature-parts.ts) | The registry of feature control, the gate of the screens and the "on its way" pages |
| Who sees what | [access-panel.tsx](access-panel/access-panel.tsx) | The admin panel of feature control; the server decides who opens it and what a save does |
| Galleries | [gallery-screen.tsx](gallery/gallery-screen.tsx) | Authored development examples behind export flags |
| Diagnostics | [folder](diagnostics/) | Development-only evidence inspection; export checks exclude it from production |
| Not found | [not-found-screen.tsx](not-found/not-found-screen.tsx) | Honest missing-page state |

For a complete cross-layer example, follow
[Account deletion](../../../packages/backend/src/modules/identity/README.md#account-deletion-d-043).
The session and scope authorize the start; the saved receipt allows coarse status/retry after
sign-out. Do not use a receipt response to revive account authority.

## What each person has

An admin switches five features for each person (D-522): Reels, the Universe, Talk, threads and rooms. In the app
[feature-parts.ts](access/feature-parts.ts) is the one list of what goes with each: its tab, its addresses, and its parts (a row, a
button, a group of keys, a choice, a repeated read).

- A screen never asks for a feature by name. It asks for its own part: `<Shown part="button:format">`, `useShows()`, or
  `useReadScope('read:chats', scope)` for a read that repeats. `access-rule.test.ts` fails for any other file that asks, and
  lists the few that may, each with its reason.
- Every navigator's `screenLayout` is `gatedScreens(…)` ([screen-gate.tsx](access/screen-gate.tsx)), so a route needs nothing of its
  own. `feature-parts.test.ts` fails for an address that is neither a feature's nor named as everybody's.
- On its way: the page of `access/coming/` stands at the address, the address stays (a link keeps its secret), and the page opens
  into the screen when the feature is switched on. Its code and drawings are downloaded only by somebody who meets it.
  [coming-words.ts](access/coming/coming-words.ts) holds every word. Its way back leads to something the person has.
- Hidden: the address is not there, and somebody who had it open is led to Explore. No settings page and no line of the keyboard list
  names it; `no-trace.test.tsx` reads every one of them with each feature hidden. What stays says what happens to data that is stored
  already: the recording switch (without the name), read receipts, activity status, shared links, Export, Clear and Delete account.
  A permission somebody gave stays as long as it is stored, with the way to end it: who may visit, and a yes to Matching
  (`visibility/`).

- It can go at any moment, also while something is being saved or sent. An effect that reacts to it waits for that and then acts, and a
  choice made with a button that went goes with it (`useIsGone`).

To add a feature: its name in `packages/contracts/src/access.ts`, its routes in `packages/contracts/src/route-features.ts`, its entry in
`feature-parts.ts`, its words in `coming-words.ts`, and `Shown` round the ways in. The compiler asks for each of the first four.

## Change a feature

Use the feature's existing mounted-resource pattern. Disposing a controller and ending an account
scope are different events: route-local resources end on cleanup; deliberately scope-owned state
may survive a route remount but must end with that scope. Late replies must not restore data from
an account or epoch that has ended. Browsing, offers and social activity never stand in for actual
reading. Keep play results out of recording and recommendation.

Keep a change from redrawing more than it changes. The screen of a chat, a thread or a room does not hold the message
box's draft: [draft-composer.tsx](conversations/draft-composer.tsx) does. A query that only keeps a controller fresh is
[`usePoll`](use-poll.ts). Words that count on a clock are read with `useSteadyReading`
([use-steady-clock.ts](rooms/use-steady-clock.ts)), which draws only when they change. `typing-renders`, `poll-renders` and
`rooms/watch-renders` tests count the draws. A controller still publishes each read, so an idle chat is drawn once per
poll; that is what turns "Today" into "Yesterday" there.

Run `pnpm --filter @knowscroll/client exec jest --ci --runInBand features/account` for a focused
component pass, replacing the last directory with the feature you changed. Full component checks
are `pnpm --filter @knowscroll/client test`; browser smoke tests use the built production and
gallery exports in `e2e/`. Native entry points include platform variants, Expo plugins and the
hosted emulator lane; Node or browser fixtures do not prove physical-device behavior.


Room resident messages retain their AI badge and use `conversation_starter` for a grounded opening after a quiet
spell (D-396). The resident controls show identity, availability and Ask actions without a repeated instruction
paragraph. The existing first-visit notice and AI here settings explain reading and visibility; #667 owns room layout.

Residents are written for the room (Rooms v6, #964, D-496; V6_P03, V6_P06, V6_P07). A resident's name, colour and role words come from its
cast row: on its messages (the ring says "resident, AI" to a screen reader), its mention chip, the @ picker's "Living here" and the people
("Living here · written for this room", with the footer that residents speak only while someone is here and never message you
privately). A scene's lines are ordinary resident messages (`trigger: 'scene'`, why-line "Talking it over while you are here"). "Quiet for
N minutes" stands above the first line. The last line names one person: it stands on a yellow band for them, its time line reads "Asks a
person in", and "Residents wait for a person now" stands under it. A welcome's time line reads "The room opened". "Residents are resting
today" is one line under the header while the room view says so. The words that come from the messages alone are in
`packages/client-core/src/room-residents.ts`.

Room composers offer a roster in three sections when @ is typed at a word boundary: "Here now" (people with a fresh
presence lease), "In this room" and "Living here" (the residents; no section in a room without them). The menu is labelled
"People and residents to mention". "In this room" is the room's other current members, from the people read (`useRoomMembers`, D-499); a room too big to list
(more than 20 members) has none. The options filter partial names and
insert one canonical mention (`@handle ` for a person, `@Name ` for a resident) using pointer/touch or arrows and Enter/Tab.
Escape dismisses it. Typing and picking only edit the account-scoped draft; Send uses the existing room command. A small
"To ... · AI" line confirms a resident recipient. Paused, resting, busy and Off states remain visible without changing any
setting. The menu unmounts with the discussion/account scope; neither its roster nor selection is persisted. Other
conversation composers receive no mention roster. The server checks and stores the mentions (D-489): the client draws a chip
in the person's or resident's colour, and draws a message that mentions you on a yellow band (D-513), which a screen reader hears as "Mentions you". D-399 governs the
related social reply.

A room's messages are Talk's messages (D-489, D-513): the same bubble, the same menu with the five reactions over it, swipe to
reply, the chips on the bubble's edge, and the same way of coming in. A chip lists up to 50 people in a room (Talk lists 9).
What only a room has stands in its own files: the rows it adds to the menu (`rooms/room-message-rows.tsx`), the head of a
resident's message (`rooms/resident-message.tsx`) and the cards (`rooms/chat-paper.ts` is their paper).

Private rooms (D-497 and D-495, #963): Talk's Rooms section has a "New private room" button that opens `rooms/new-private-room-sheet.tsx` (a name of 1 to 80 characters, a look from five worlds in `rooms/look-picker.tsx`, friends to tick in `rooms/friend-checklist.tsx`, "Make the room"). The ticks stop at 19 (the default limit of 20 less the maker), so a world with a smaller limit may still refuse a long list. A private room's row in Talk says "Private". Its menu is its own (`rooms/room-menu.tsx`, pages in `rooms/private-room-pages.tsx`): the maker has Invite friends, Members (with Remove), Name and look, Pins, Notifications and Leave; another member has Invite friends (only while the maker allows it), Members without Remove, Pins, Notifications and Leave. There is no AI row, no quiet-room prompt, no sky and no residents in the people. General begins "<maker> made this room · invite only". The maker pins and unpins a topic (`rooms/pin-rights.ts`); members see pins and cannot pin. "Leave room" asks first when the person is the last one (leaving deletes the room). The invite page shows a refused invitation in neutral words, because the server refuses for one reason word. The new-room sheet ignores the scrim, Close, Esc and Back while the room is being made or its answer is not known, so a retry is for the same room, and it announces a made room once. After the room is made the sheet offers a link to send (Copy link makes and copies it once) and "Open the room". The Invite friends page has "Or copy a link" (Stop my link for a member, Stop all links (N) for the maker), the maker's menu has Delete room with a confirm, and `/rooms/join` (`rooms/room-link-screen.tsx`) is the page a link opens: the secret is taken from the fragment and removed at once, and Join lands in # general. Not drawn yet: "<name> joined" lines (the contract sends no join time).

In-app notices (D-494, #962): the room menu has a "Notifications" row that opens a sheet with three choices (All messages, Only when
someone mentions me, Off) for that room only. Talk's room row shows "@ N" for unread mentions, a count for All messages ("99+"
at the cap) and a muted mark for Off; the same words are in the row's accessible name. Opening a room as a member marks its mentions
read (`useReadRoomNotices`). Notices are read by `useNotices` under Talk's key, so a hint, a focus or a reconnect reads them again, with
a 30 second read as a backup.

Banners (D-508, #1036; status: **implemented**, unit-tested, and browser-tested over labelled fixtures with a stand-in for the live
connection; not seen on dev yet): `notices/banner-host.tsx` mounts once in the root layout, signed in only, and shows one banner at a
time. It is for what arrives after the app opened: a message in a direct chat or a thread, a mention in a room (D-494), or an invitation
to a room KnowScroll matched the person into (D-498; a tap opens Talk, where the invitation card is, never the room, which is invisible
until it opens). There is none for the chat or room that is open, and none for a message where Talk's list is on the screen
(`notices/banner-place.ts`). Which banner is next is client-core's `bannerFor`; `notices/use-banners.ts` reads Talk's inbox, the threads
and the notices. `notices/banner-card.tsx` draws it: the face, where and "now", who, the first words. It goes after 4 seconds
(`use-banner-clock.ts`; the time stands still while it is touched, pointed at, focused, or while the app is in the background), by ×, or by
a flick up (`conversations/use-flick-away.ts`, which a thread's player uses too). A tap opens the chat, the thread, or the room at the message. While a Scroll is read, two chats already
share one banner; the reader says so itself (`scroll/reading-now.ts`), because a Scroll read in Explore keeps Explore's address. "Chat
banners" under Account, Notifications is the device switch for messages and mentions (on by default; it took over from "Room mentions",
and who had that off has this off); badges stay when it is off. "Room invites" is its own switch, and the invitation card stays when it is
off. Whether a person is told about matches at all is "Tell me when I'm matched", kept on the server.

Matching and engine rooms (Rooms v6, #965): Talk offers "Meet people who read what you read" (`rooms/matching-sheet.tsx`, V6_P01) to a person who has not said yes and is in no engine room, and only after the server has said whether they have a public profile (`rooms/use-matching.ts` reads the opt-in; nothing is guessed). A room KnowScroll matched the person into is a card above Talk's list (`rooms/match-invite-card.tsx`, V6_P02): the room's own name and sentence, "Matched by KnowScroll · 5 readers", who is in (never anyone the person blocked or who blocked them), the residents, Join the room and Not now. An open room with no place says "This room is full now.", and one that someone in a block with the person is in says "This room is no longer open to you." (never who, never which way), each in place of Join; a yes that finds this out says it too, and a "not now" changed to a yes at the limit says "You are in as many matched rooms as you can be. Leave one to join this one."... It carries nothing of why anyone was matched. Join opens the room's # general, whose first line is "Room opened · made for 5 readers" (the room's own `madeFor`). A resting engine room says "This room is resting. Write to wake it." and keeps its composer. In an engine room's people (`rooms/people-panel.tsx`, V6_P07) each person who is here says "joined Tuesday" (a weekday within six days, else a date) and "Add friend" (`rooms/add-friend.tsx`) sends Social's friend request to someone who is not a friend and not blocked. The "Tell me when I'm matched" switch is under a room's Notifications and in Settings › Matching (`account/matching-screen.tsx`).

Make it a Reel (Rooms v6, #966, D-500, V6_P10 and V5_04 board 6): under a Scroll card of the library, `rooms/reel-cards.tsx` (`ReelRequest`) draws "Make it a Reel" while the server's `reel` field says `can_ask`, and instead of it how the ask stands ("In the queue, N ahead of yours", "Being made, about 15 to 25 minutes", "Open the Reel", or "Could not make this one" and "It didn't pass its check" (only for a Reel the engine made today that did not pass; a failure that used nothing brings the button back); "Reels can't be made here yet" in a world with no Reel maker). `PostedReelCard` draws the card the queue posted: no author, no reply, no reaction, "<Name> asked for the Reel" only when the server named the person. A limit met is said under the Scroll in words without a number and the button stays. The ask is `requestReel` of the discussion controller (`room-discussion.ts`), with one command ID until the server answers, and the screen reads the newest page again while a card is queued or being made. There is no "Try again" on a failed card and no entry in the + menu (no picker in the screens); the button belongs under its Scroll. The words are in `client-core/src/room-reels.ts`; the smoke is `e2e/rooms-reels-smoke.spec.ts`.
