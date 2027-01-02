# @knowscroll/client-core

## Follow an account lifetime

The app constructs an account-scope manager. A successful session read gives it the account and
privacy epoch; each scope then owns its API client, query cache, controllers and recorders.
A sign-out, account switch or epoch change ends those resources before a replacement scope is
used. Device preferences and the deletion receipt live outside that scope by design.

Start with [account-scope-manager.ts](src/account-scope-manager.ts), then
[account-deletion.ts](src/account-deletion.ts) and [deletion-receipt.ts](src/deletion-receipt.ts).
The [end-to-end Account walkthrough](../backend/src/modules/identity/README.md#account-deletion-d-043)
explains why progress and retry remain available after the server ends every session.

Run `pnpm --filter @knowscroll/client-core exec vitest run src/deletion-receipt.test.ts` from the
root for that recovery fixture, or `pnpm --filter @knowscroll/client-core test` for the package.
Fixtures use authored responses; passing them does not prove a live API or physical-device journey.
The reference below describes each controller's storage, side effects and failure behavior.

Client-side cores shared by web, Android and iOS: the typed API client, the TanStack Query client
factory, and the AccountScope (#226: account + privacy epoch ownership of the query client, the
API client, the hint socket and local stores) with the sign-in client, and the interaction recorder
(#229) whose durable outbox belongs to the scope.

A `runtime-verified` mark that names a day and a run folder (`journeys-v3`, `dev-check-N`, `fidelity-v3`, `room-journey`, `mod-steps`) was seen on dev on that day. The folders are on the coordinator's machine, not in the repository; `docs/v2/design/fidelity-v3.md` records what the screens looked like.

| File | Contents |
|---|---|
| `src/api-client.ts` | `resolveApiOrigin()` (D-008: the page origin on the web; the configured world origin on native, HTTPS only; a development build, `allowDevelopmentHttp: __DEV__`, may also use plain HTTP to localhost / 127.0.0.1 / 10.0.2.2), `createApiClient()` (oRPC `OpenAPILink` over `apiContract`; RFC 9457 problems become `ORPCError`s carrying the problem document), `apiProblem()` |
| `src/query-client.ts` | `createQueryClient()`: commands (mutations) never retry; queries retry at most twice and only for network failures and 5xx, after 1 s and then 2 s (`queryRetryDelay` doubles and would cap at 8 s); `shouldRetryQuery`, `queryRetryDelay`. Also exported alone as `@knowscroll/client-core/query-client`, so the root layout does not pull the API client, contracts, Zod and oRPC into the first chunk |
| `src/time-limit.ts` | `withinTimeLimit()`: ends a read after `ANSWER_LIMIT_MS` (10 s, also the sign-in client's limit) as a lost connection, so it is tried again. Only the read of what the person may use has it; the other reads of an account have no limit |
| `src/health.ts` | `healthQueryOptions(api)`: `GET /health` validated against `HealthResponseSchema`, key `['operations', 'health']` (operations data, not account-scoped) |
| `src/account-scope.ts` | `createAccountScope()`: one scope per `(accountId, privacyEpoch)` (`scopeIdOf`) owning its QueryClient, its API client (`fencedFetch`: requests carry the scope's abort signal, its own credential and its claim `X-KS-Scope: <account>:<epoch>`; once the scope ended nothing starts and a late response is dropped with `ScopeEndedError`; the API's `409 SCOPE_MISMATCH` makes the manager reread the session), its socket and its storage (keys `ks.scope.<account>:<epoch>.…`). `end()` closes the socket, aborts and fences in-flight requests, clears the cache and purges the storage, in that order; retained storage handles become inert, so late unmount/HTTP callbacks cannot repopulate it |
| `src/account-scope-manager.ts` | `createAccountScopeManager()`: the single owner of the current scope. `start()` reads the session; `peek()` (whose account a link opens, masked); `redeem()` (the current scope ends **before** the redemption is sent, so nothing it starts can go out with the next credential; a failed redemption remounts the session's scope; native sends the verifier of `SignInBinding`), `refresh()` (a new privacy epoch → a new scope; a refused session → `signed_out: session_ended`), `signOut()` (web: only when the server answered, since only it clears the HttpOnly cookie; native: always drops the secure-store token), `requestLink()` (native: with the S256 challenge of `SignInBinding`); `lastAccountId()` names the account this device last showed, and nobody from the moment another sign-in is sent; state `starting · signed_out · unavailable · signed_in` for `useSyncExternalStore` |
| `src/scroll-state/` | `createScopedBlockStateStore(scope.storage)`: reader state of Scroll blocks by `(assetId, revision, blockId)` in the AccountScope's own storage, so it is purged when the scope ends. Reads go through the scroll-model `BlockState` schema (anything else is forgotten), writes over 1 KiB are ignored, the newest four revisions of a block are kept, and `earlier()` lets a new revision say it started over. Structurally the `ScrollBlockStateStore` of `@knowscroll/ui`. Personal simulation values never leave the device: nothing here sends anything, and a snippet carries one only when its sender explicitly includes it (`buildBlockStateSnapshot`) |
| `src/sign-in-binding.ts` | `base64UrlOfBytes`, `base64UrlOfBase64`: the encodings of the native verifier and its S256 challenge (RFC 7636; the app's `platform/sign-in-binding.ts` keeps the verifier in the secure store) |
| `src/room-channels.ts` | The room's channel list (Rooms v6, v5 layout): `createRoomChannels` reads `rooms/channels/read` (the order and each row's "new" are the server's) and keeps the last answer. `markRead` clears a row's dot at once and tells the server (`rooms/discussions/mark-read`) how far the person has read; the dot stays away while the mark is on its way and across a read that started before it landed, a mark the server never got is tried again, and a place already sent is not sent again unless the dot came back for it. The row's one small line is built by `channelLine` from the row's structured fields only (`shortAgo` for the time). A controller stops answering when its account scope ends. Status: **implemented** (unit tests); not yet runtime-verified |
| `src/room-members.ts` | The room's people for the people panel and the mention picker (Rooms v6): `createRoomMembers` reads `rooms/members/read` (who is here now, the other members with a coarse last-here, the residents). `lastHereWords` turns the server's coarse step into "here last night" (never a time); `peopleNotHere` is the picker's "In this room" (nobody in a room too big to list). A controller stops answering when its account scope ends. Status: **implemented** (unit tests); not yet runtime-verified |
| `src/notices.ts` | In-app notices for room mentions and match invitations (Rooms v6, #962 and #965, D-494 and D-498): `readNotices` reads the newest page under `noticesKey` (Talk's key, so a hint on the person's own inbox, a focus and a reconnect read it again). `markNoticesRead` marks one notice or every mention of one room read: it clears the badge in the cached notices and in Talk's room list (`roomListKey`, in `room.ts`) at once, asks the server only when something is unread as far as the cache says, and puts the old lists back and reads again if the server cannot be reached. `createNoticeBanner` is the banner's queue: the first read only learns what was waiting, then a new unread mention about a room the person is not in, or a `match_invite` (the invitation to a room KnowScroll matched the person into), shows one at a time, oldest first, and a closed, read, entered or no longer listed one leaves; `observe` takes the kinds the device switches allow (`BANNER_KINDS`), so mentions ("Chat banners") and "Room invites" are apart and a kind that is off is never queued; `noticeBannerWords` says what each banner says, and to a screen reader also where it opens (an invitation: "Matched by KnowScroll", "You were matched into <room>", and Talk, never the room); `noticeActorName` (a person by their display name, a resident by the name its room gives it). Words and marks: `NOTIFY_CHOICES` and `notifyWords` for the room's Notifications sheet and menu row, `roomRowView` for the row's "@ N" badge, unread count ("99+" at the cap) and muted mark, each with its spoken label. The controller of a room sets the choice with `setPreferences({ notify })`; once the server accepts it, Talk's room list is read again so the row shows the new setting. Status: **implemented** (unit tests); not yet runtime-verified |
| `src/matchmaker.ts` | Opt-in matching and the invitation card (Rooms v6, #965, D-498): `readMatchmakerOptIn`, `setMatchmakerOptIn` (`needs_profile` is the one refusal the person can act on), `readMatchInvites` and `answerMatchInvite`, whose outcomes are `done` (with `joined`, the room, and `notJoined` when a yes was kept but did not join: `waiting`, `full` or `closed_to_you`), `limit_reached` (a "not now" changed to a yes with no place to take) and the usual failures. Words: `inviteHeadline`, `inviteWhoIsIn`, `inviteLine` ("This room is full now.", "This room is no longer open to you.": in place of the Join button; the second says no more, not who and not which way), `INVITE_LIMIT_LINE`, `roomOpenedLine`, `ROOM_RESTING_LINE`. Status: **implemented** (unit tests); not yet runtime-verified |
| `src/room-sky.ts` | The sky of a room (v3 R-5, D-174 to D-176): `createRoomSky` reads `rooms/sky/read` and sends a name vote (`rooms/sky/name`), the fixed constellation shape (`CONSTELLATION_POINTS`), and the plain wording of what earned a star (`starMomentWords`, newest first with `momentsOfCurrent`) and of a station's sky. A debate vote is `voteDebate` in `room-discussion.ts`. A controller stops answering when its account scope ends (switch, logout, privacy reset) and keeps nothing outside the scope |
| `src/room-residents.ts` | What residents' scenes say about themselves, worked out from the messages alone (Rooms v6, V6_P06): `asksAPersonIn` (a scene's last line, the one that names a person), `residentsWaiting` (the newest shown message is that line), `sceneQuietWords` ("Quiet for 6 minutes" above a scene's first line), and the two quiet lines `RESIDENTS_WAIT_LINE` and `RESIDENTS_RESTING_LINE` |
| `src/room-feed.ts` | The residents' feed of a room (v3 R-8, D-248, D-249): `createRoomFeed` reads `rooms/feed/read`, reads the feed again after each change, which goes under one command ID until the server answers. Sorts, votes and posts (v3 R-8b, D-271 to D-274): `setSort` and `setWindow` (Hot, New, Top and the window Top counts; the controller opens in Hot over a week) read again in the order asked for; `vote` sends a vote or takes it back (`rooms/feed/vote`), sets the post's votes and the reader's mark from the answer and leaves the order alone until the next read; `post` sends a member's find (`rooms/feed/post`) under one command ID until the server answers, and says `posted`, `already_there` (with where), `rate_limited`, `refused` or `offline`. The controller also sets the member's own AI level for a profile's Mute (`setMuted`, `rooms/preferences`: Off or Lively, the one switch for residents); the discussion controller votes on the post it is the page of (`votePost`). Profile helpers (v3 R-8b, D-277; the live strip of D-276 went with D-499): `timeOfDayWords` and `dayWords` (a profile's last and next times and its since date). Pure helpers: `feedSorts`, `feedWindows`, `sortWords`, `voteWords` (the vote read aloud: how many people, and whether the reader's is among them), `postDraftReady` (the server's shape rules, so Post is never offered for what would be refused), `postCard`, `postKindWord`, `postTitleWords` and `postRefusalWords`. Author helper: `feedAuthorName`. Pure helpers: `findKindWord` and `findTitleWords` (a find's asset, and the plain words for one withdrawn since), `rhythmLines` (from the server's own numbers), `emptyFeedWords` (an honest empty feed, by AI level) and `memoryWords`. A controller stops answering when its account scope ends and keeps nothing outside it. Status: **implemented** (unit tests); not yet runtime-verified |
| `src/room-watch.ts` | Watch together in a room (v3 R-10, D-256 to D-258): `createRoomWatch` reads `rooms/watch/read` and `rooms/watch/reels`, starts and joins (each carries the recording generation and is not sent while recording is paused; the same command ID until the server answers), and leaves and stops (always possible). `joinedHere` lists the sessions this device's own Join or Start was accepted for, and is dropped when a read says the person is out: only a session in it opens the Reel on this device (D-258). It holds no position, sends none and asks for none. Pure helpers: `clockMs` and `watchPhaseNow` count the milliseconds a read carried with a steady clock (a device's date decides nothing), `msUntilNextWatchRead`, `syncSeekSeconds` (whether a player is more than a second and a half off the clock), `positionWords` ("0:41 / 1:10 · synced for everyone"), `watchingLine` ("N watching", only when the view carries a number), `watchChip`, `lastOnStageWords` and `WATCH_START_BLOCK_WORDS`. Status: **implemented** (unit tests), not runtime-verified on dev. |
| `src/room-questions.ts` | The quiet room (v3 R-7, D-242 to D-243): `laterWords`, `questionReplyLine`, `questionsChip` and `QUESTION_LEFT_WORDS`. `leaveQuestion` and `setQuestionNotice` are methods of the `RoomController` in `room.ts` and keep their command ID until the server answers. |
| `src/message-banners.ts` | `createMessageBanners()`: which direct chats and threads have a message to tell about while the person is elsewhere in the app (D-508). The first read only learns what was waiting. After it: a later message from somebody else, unread, in a chat that is not muted and not on the screen; more words from the same chat change its entry. `done` ends one without marking anything read. `'gone'` in place of the chats or the threads ends all of theirs, for a person who lost that part. No React, no timers |
| `src/banner-line.ts` | `bannerFor()`: the one banner that shows now or comes next, from a notice and the messages: one chat, or several as one (more than `BANNERS_IN_A_ROW`; while a Scroll is read, from two). `manyBannerWords` says it in words |
| `src/account-scope-socket.ts` | `connectScopeSocket()`: Socket.IO on the API origin (native: the scope's bearer in `auth.token`; web: the same-origin cookie; both name the scope in `auth.scope`, and a `SCOPE_MISMATCH` refusal makes the manager reread the session), subscribed to the scope's universe; `scope_changed` above the highest revision seen, or `scope_resync`, invalidates the scope's queries (`scope_changed` not what the person may use, `ACCESS_QUERY_KEY`: a change of that comes as a resync); "io server disconnect" makes the manager recheck the session. While connected and visible (`context.visible`) it sends `presence_heartbeat` every 20 s; the server stores it only for a person who chose to show availability. `AccountScope.noteTyping(roomId, discussionId)` sends `room_typing` at most every 4 s while a member types in a room, which only holds back an AI turn (D-165). `AccountScope.noteWriting(conversation)` sends `conversation_typing` at most every 3 s while the person writes in a direct conversation, and a `friend_typing` that arrives goes to `AccountScope.friendTyping` (D-507) |
| `src/friend-typing.ts` | `createFriendTyping()`: who is writing to the person right now, by direct conversation. A signal stands 5 s and the next one makes it last; each has its own number, so a screen can tell a new one from the one its last message was about. In memory only; forgotten when the connection or the scope goes (D-507) |
| `src/visibility-session.ts` | `createVisibilitySession()`: F02. One command carries the whole page (audience, chosen friends, shared systems), changes made while a save is in flight fold into one following save, a failed save keeps the page and offers Retry, and a stale or refused one rereads what the server holds. Availability, SEEN (whether the people the person talks with see how far they have read) and typing (whether they see that the person writes) are each their own command with their own revision, saved by one `createSettingSaver` that keeps a choice lost offline for Retry |
| `src/feedback-store.ts` | `feedbackFor()`: P03's state for the account scope, joining `feedback-undo.ts`, `feedback-queue.ts` and "Also block". Sign-out ends the timers and the queue |
| `src/feedback-undo.ts` | `createUndoAcknowledgement()`: "Not interested" with its 8 s Undo (saving, acknowledged, undoing, failed; the command ID survives a retry) |
| `src/feedback-queue.ts` | `createReportQueue()`: the reports kept for a connection (saved in the scope's storage, at most ten, sent again with the same command ID after 1, 2, 4 ... 60 s) |
| `src/feedback-flow.ts` | `createReportFlow()`: the forms of P03 (menu, content error, abuse, sending, received, queued, failed), the command ID of one report, and "Also block". Holds nothing once the sheet closes |
| `src/play-session.ts` | `playSessionFor()` / `createPlaySession()`: play on one Scroll revision for the account scope (D-063, D-083, D-180, D-187, D-188), the Final call included: a right one after a combo of two earns two sparks, and the snapshot carries the landmark the Scroll's document names (gold for a right Final call, plain otherwise; left out once recording resumes if it was made while paused). A lock is shown at once, judged from the document; it is sent with the recording generation (same command ID on every retry, in the order made, again after 1, 5 and 30 s) and the server's answer wins: the first lock that stands, the sparks. `load()` reads what the server kept, so a reload shows the calls revealed. With recording paused nothing is sent and each lock says `recording_paused`; a lock the server refuses is `refused`, one not reached is `waiting`. While paused the dock counts what the device just judged; once recording resumes it shows the server's numbers, leaving out any lock made while paused (D-083). The scope ending empties it and stops its retries. Nothing here is evidence |
| `src/first-open.ts` | `claimFirstOpen()`: asks the account whether this device may play the Universe tab's first-open animation (D-114). `play` for exactly one request in the life of the account, `skip` for every other one and for no answer (it is never shown twice). Called as the animation starts; never under reduced motion, Simple drawing, the desktop layout or without WebGL |
| `src/visit-session.ts` | `createVisitSession()`: U06. One list in memory, replaced by every read and dropped the moment a read says the visit is not available; rereads every 15 s while the screen is open; keeps the last list for two minutes without an answer, then drops it. Nothing is cached or persisted, and a visit is never evidence |
| `src/availability-session.ts` | `createAvailabilitySession()`: friends' "Online" and "Recently active" for the Friends screen. Each word lives for the server's lease counted from when the read started and then stops, even with no further read; hidden, expired and unknown are the same silence |
| `src/auth-client.ts` | `createAuthClient()`: the `/auth/*` routes as typed outcomes (`requested · invalid_address · rate_limited(retryAfter) · unavailable`, `signed_in · link_invalid · refused · unavailable`), never throwing; anything that is not the contract's answer counts as `unavailable` |
| `src/recorder/` | Shared Scroll/Reel reading infrastructure. Pure visibility/playback trackers emit bounded `interaction.v1` summaries only for current eligible activation lineage. The scope owns an immutable original-generation `observation-batch.v2` outbox; strict correlated ACKs decide terminal intake, never qualification. See the recording policy section below for legacy migration, loss and lifecycle boundaries. |

Rules:
- No provider credentials or secrets ever reach this package; the client calls only the API.
- Commands are never resent blindly: an unknown outcome is reconciled through a durable read
  (blueprint §19). Retrying a command belongs to the pending-command queue with stable request
  IDs, not to the query client.
- Account-scoped query keys start with `scope.queryKey(…)` (`['scope', <account>:<epoch>, …]`),
  and every account request goes through `scope.api`; operations keys start with `'operations'`.
- Nothing account-scoped outlives its scope: the app mounts the scope's QueryClient keyed by the
  scope (`apps/client/providers/account-scope.tsx`), so a switch also remounts the screens.

The package exports its TypeScript sources. Its tests (`src/**/*.test.ts`, Vitest, labelled test
doubles for `fetch`) run locally and in CI (D-030): `pnpm --filter @knowscroll/client-core test`.

The Reel recorder emits `reel.playback` through the same scope outbox. Only consecutive visible,
foreground, nonbuffering 1× playback ticks contribute; explicit seek, loop jumps, stalls and gaps reset
the baseline. Coverage is qualified on the server. AccountScope supplies ephemeral native-header/web-
cookie media sources and synchronous playback disposal before its cancellation/cache/storage fence.
No grant URL or credential is persisted. A failing native cleanup cannot prevent scope termination.

For a parked encounter, retain the **same** Scroll/Reel recorder handle and call `suspend()` before
leaving it. Suspension flushes actual reading/playback, closes its active intervals, drops the
renderer/player baseline and stops the Scroll timer. Observer/sample calls while parked are ignored,
including interactions. `resume()` preserves the exposure, session ID, device sequence and original
monotonic origin; parked time stays a gap. Scroll resumes its timer only if `start()` was called and
requires fresh actual visibility **and** activity reports from the renderer. Reel requires fresh
player samples; the first establishes a baseline, so restoring a paused playhead records nothing.
Neither method starts playback or restores a position. The app owns the bounded retained handles,
position restoration and actual foreground/player reporting; Back itself produces no observation.
Start/resume before the renderer reports its new state. The direct Scroll screen starts in its
layout effect, before the article's passive mount/activity reports; native host layout and web
IntersectionObserver callbacks provide subsequent visibility measurements. A retained controller
must resume before mounting/unpausing its renderer and arrange fresh reports even if it stayed mounted.

Use `end()` when discarding a handle. Late callbacks and flushes are then inert. Scroll's explicit
`start()` may re-arm that same handle after `end()` for React development effect cleanup/setup;
it still needs fresh renderer state and keeps the original timeline. Initial observer reports before
the first `start()` remain supported. `start()` does not unpark a suspended handle: use `resume()`.
Reel `end()` is final. Once either recorder observes an ended AccountScope, every method is inert
permanently; the Scroll timer is released on the next lifecycle/observer call or timer tick.

Handles/timebases are in-memory only. After eviction or process restart, do not create a replacement
recorder at elapsed zero for a previously activated exposure. A fresh revisit must open a new
exposure through the authorized encounter flow. Durable outbox batches already formed keep their
original event IDs and retry behavior across parking; suspension does not dispose the scope outbox.

## Parsing a document (D-129)

Status: **implemented**, unit-tested. `parseScrollDocument(input, {verify?})` is the device's one way into an
exposure's document, for either schema: the schema the server named picks `parseDocument` or
`parseDocumentV2` (also exported), each checking structure and bounds and leaving the measures and hash to
`verify`. The result is `valid` with its schema, `unsupported`, or `invalid` with codes and paths. The
Explore and `/scroll/<id>` use it and draw a v2 document with Folio's essay (D-425).
Each mounted surface declares what it can render; thread readers also choose the v2-capable
path when supplied. A client that does not declare `scroll-document.v2` is never sent a v2 document. The recorder is unchanged: a v2 reader names a stop by its id as the block id. A call's reveal is the `revealed` interaction, which `SCROLL_INTERACTION_KINDS` carries; Folio draws calls as text and reports none.

## Readonly Universe session

Related: #238, D-417.

`createUniverseSceneSession({ scope, capabilities })` is the one way to read a map. `universe-scene.ts` is its door and
`universe-scene-shared.ts` its state types, limits and structural checks. The session is split by topic:

- `universe-sky-session.ts`: the life cycle (start, pause, refresh, dispose), when to load and what to publish.
- `-held.ts`: the one object the parts share, and the rules for taking a read into it and letting systems go.
- `-sky.ts` reads the sky; `-places.ts` reads geography, manifest and chunks; `-load.ts` turns those into loaded systems.
- `-compose.ts`: the loaded systems as the `geography` and `snapshot` of the state.

The capability declaration must name the looks and `scene-sky.v1` (the `UniverseSceneCapabilities` type); a caller that
gets past the type without them is given a session that says `unavailable`/`scope_unavailable` and reads nothing. The
server still serves a whole map to a client without the sky; this package no longer has a reader for that.

Supply the actual AccountScope; no new wire method or credential handle is needed. Construction requires synchronous
`scope.onEnd`, otherwise the session refuses before any work. `start()`/`resume()` attach one QueryObserver under
`scope.queryKey(...)`; the existing hint socket invalidates that prefix. `pause()` aborts/unsubscribes without polling,
`refresh()` explicitly reads again, and `dispose()` is final. Scope end synchronously purges data, callbacks and owned
query markers, with generation/active checks fencing late or abort-ignoring replies. Two scope objects with the same
account/epoch remain independent.

Only four authenticated read-only POSTs run (`scenes.sky`, `geography.read`, `scenes.manifest`, `scenes.chunk`), through
`scope.api`. Their API responses are private/no-store. The session never persists or logs a body, cursor, identity, seed
or error; no geometry, evidence, observation, formation acknowledgement, job, provider or region offer is created. Queries
cache only completion markers. State data is frozen. Consumers must keep `geography` (current committed meaning) separate
from `snapshot.read.manifest.revisions` (projection inputs); do not paint new labels/activity onto a last valid older
Scene.

All replies pass their actual contract schemas and Scene payloads pass the canonical parsers reexported by contracts.
Paging of places is complete and stable: 100-object pages (at most ten for a whole map, 200 for one system), identical
repeated relations deduplicated, conflicting/expired/looping pages refused. No partial system or convenient subset becomes
current. A read of a system or of a small map uses only its manifest's closed chunk references, at most four concurrent
readers. IDs, hierarchy and route endpoints bind across chunks to Geography. Unchanged older chunk revisions remain valid;
a chunk cannot claim newer inputs than its manifest. One stale manifest reread is allowed; a second stale answer gives the
read up and it starts again from the places. The last drawn map survives ordinary network/temporary failures and lag, while
authority/epoch refusals clear it. Initial network loading is distinct from backend loading/lagging with actual
`pendingProjection`; empty and resource-limit states never masquerade as one another.

`UNIVERSE_SCENE_LIMITS` bounds what is accepted and kept: the loaded systems hold at most 8 MiB of canonical serialized
data (`retainedBytes`) and the sky 16 MiB; the contract lets a manifest name at most 128 chunks. Canonical per-document
limits are unchanged (262144 bytes, depth 12, 12000 nodes, 100 objects/routes per chunk). Generic oRPC decodes JSON
before canonical validation: these are accepted/retained-data bounds, **not a pre-decode transport allocation
guarantee**. Full/low/reduced-motion flags do not reduce wire cardinality or permit repeated oversized downloads.

### A map at scale (D-417)

Status: implemented and unit-tested against authored protocol fixtures (`universe-sky-session.test.ts`,
`universe-sky-session-refusals.test.ts`, `universe-sky-session-again.test.ts`); not run on dev.

A map is read as its sky first and one system at a time:

- **The sky.** `scenes.sky` pages every system (200 a page) as one compact entry each: the system's descriptor, its haze,
  its planet count and the scene revision it last changed at. All pages are read before anything is shown; a page that comes
  back `snapshot_expired`, or at another scene revision, restarts the read (at most three times). The sky is held in
  `state.sky` (`systems`, `sceneRevision`), is deep-frozen and bounded at `skyBytes` (16 MiB) and `skyPages` (600, so 120,000
  systems). A refresh reads it again with `sinceSceneRevision`: only the systems that changed come back and are merged.
- **A small map is read whole, in one pass.** After the sky read, a map of at most `loadedSystems` (24) systems is read
  in one pass: one universe-selection `geography.read` (no `version`, so the server answers with routes on every page), one
  universe-selection `scenes.manifest` and its chunks four at a time, checked by `validateGeography` and `validateScene` with
  `WHOLE_MAP_LIMITS` (1,000 objects, 1,000 routes and aliases). The result is split into the per-system records the session
  keeps, so `want`, unloading and refresh work the same for every map. The sky read is one more request and one more round
  than the pass alone (6 systems: 9 requests in 5 rounds; 24 systems: 28 in 10; counted in
  `universe-sky-session.test.ts`). The first drawing waits until every planet
  is in, so a small universe appears exactly as it always did. If the whole-map reads come back `limit` (a small map that
  still exceeds what they can hold) or the chunks do not fall on systems, the map is read one system at a time. A refresh of
  a small map reads the sky since the revision it holds and then only the systems that changed (one at a time, or in one
  whole-map pass when more than about a third of the map changed); when a small map grows past 24 systems it keeps what it
  holds and reads one system at a time from then on.
- **One system at a time, for a larger map.** `want(systemIds)` names the systems whose planets, regions and routes are
  loaded. A load is `geography.read` with `version: 'geography-read.v2'` and the system selection (paged; the system's routes
  come with it), `scenes.manifest` with the system selection and its chunks (four at a time), then the same checks as a
  whole-map read (`validateScene`, in `universe-scene-shared.ts` with the limits as a parameter: a system may hold
  what one manifest can name, 12,800 places). Independent systems load together, up to four at a time. A system that fails is
  left out, named in `state.failedSystemIds`, and not asked for again until it is wanted anew or the next refresh. A refusal
  of authority on any read purges everything and ends the session's data.
- **Reads that do not agree.** The map can change between two reads. A system whose read does not fit the sky waits for the
  next sky read, and a read that is newer than the sky asks for one too. The session makes these sky reads by itself: at
  once, then after 1, 2 and 4 seconds while the reads still do not agree. After that the system counts as failed, as above.
  The pauses start anew once the reads agree, or with any other refresh.
- **What stays loaded.** The systems named by the last `want`, plus at most `loadedSystems` (24) that were wanted before,
  the oldest let go first. A system is read again only when its sky entry moved past the scene revision it was read at; a
  change elsewhere in the map costs it nothing.
- **The state.** `status`, `geography` (the places and routes of the loaded systems, with the map's current
  revisions), `snapshot` (a manifest read composed of the sky's stamps, the loaded chunks and the looks: the sky's hazes and the
  loaded systems' own) and `pendingProjection` read as one manifest read would, for formation presentation, Keep and region
  encounters. `loadedSystemIds` lists what is loaded. The composed objects keep their identity until something they
  hold changes, which the formation story relies on.
- **`refresh()`** reads the sky since the revision it holds and resolves once the systems that changed have been read again.

Authored protocol fixtures exercise this session. The app's Universe controller mounts it and
consumes the registered Geography/Scenes APIs; the backend worker projects scenes. Fixture
success does not establish populated-device performance, actual formation or physical-device
acceptance. Formation claim/disposition and region preview/Open have separate current owners.


`createKeepPlaceSession({ scope, newCommandId })` is the ephemeral Keep place controller mounted through the app's saved-place bridge. It requires the actual scope's `onEnd`, uses `scope.api`, and owns one controller per scope **object**, even when two objects have the same account/epoch IDs. `retain(target)` selects lazy details and returns a handle; release it when those details leave the foreground. At most 100 entries (including uncertain commands) and four underlying reads are retained/in flight. Existing scope query invalidation refreshes retained entries; there is no polling, persistence, extra socket or observation transport. The query cache contains only a completion marker, never a position or response body.

A handle exposes authoritative read state, `setPosition`, explicit `retry`, `resolveConflict('server' | 'candidate')`, and `release`. Only a current available server read supplies a membership UUID and CAS revision. An uncertain acknowledgement retains the identical command ID/body and requires explicit retry with live authority; a later candidate coalesces without changing that command. An acceptance triggers a fresh read and is never treated as the current position. A stale CAS presents conflict/current-server state and requires a choice; it never silently overwrites another writer. Membership UUID is checked before revisions, so Unsave/resave cannot inherit a former membership's position or pending candidate. The renderer must clamp positions against actual immutable media duration or measured canonical Scroll blocks.

Scope end or authority refusal synchronously purges private snapshots, listeners and commands. Generation/read tokens also discard transports that ignore abort after release, membership replacement, or scope end. Ordinary network/read failures may retain a last valid same-membership snapshot under an unavailable state; it is not labelled current. `apiKeepPlaceProblem` is the finite strict problem helper: authorized stale revision metadata is preserved before the generic problem decoder strips extensions; `apiProblem` keeps its existing generic shape.

Authored protocol fixtures cover scope-object isolation, synchronous purge and late replies, CAS/ABA/replay/coalescing, uncertain acknowledgements, required ACK rereads and resource caps. Automated verification runs in Actions only. This source does not establish mounted Keep UX, native/runtime acceptance, a response/lock UX budget, or a production latency SLO; those remain separate consumer/review gates after the actual HTTP probes.

## Account sessions, export and deletion (D-043)

Related: #246.

- `createAccountSessionsSession(scope)`: the person's live sessions (coarse label, last use, current), `end(id)` and
  `endOthers()` then reread; a session already gone counts as ended; a failure keeps the list and says so.
- `createDataExportsSession(scope, newId)`: receipts, `request()` (a fresh id each time), `download(id, open)`
  which mints a one-time link and hands its API-relative path to the platform's `open` once; the path is never
  kept in state.
- `requestAccountDeletion(scope, deps)`: remembers the receipt id **before** sending, sends the confirmed request
  with the epoch the person saw, and on acceptance ends the scope here (`manager.endAfterAccountDeletion()`).
  A refusal forgets the receipt; no answer keeps it, so it can be asked about.
- `AccountScopeManager.deletion` (`createDeletionReceiptSession`): the device's receipt, read without a session
  through `/auth/deletion/{id}` (`DeletionReceiptClient`), kept outside every scope in the key-value store
  (`ks.deletion.receipt`, not purged by a scope ending). An unknown receipt is forgotten: that request never arrived.
  `signed_out.reason` gains `account_deleted`.

## Operator screen state (D-044)

Related: #248.

- `createOperatorSession(scope)`: the panels (`loading`, `ready` with `readAt` and `stale`, `unavailable`, or `not_operator` on the
  server's 404) and one journey lookup (`idle`, `invalid` for input that is not an ID and is never sent, `loading`, `found`,
  `not_found`, `unavailable`). Only the newest lookup shows. Read-only.

## Operator review of held Scrolls (#780)

- `reviewListQueryOptions(api)` and `reviewShowQueryOptions(api, target)` read the held revisions and one held revision; both always read again when the screen opens. `releaseReview` and `rejectReview` ask the review gate for a decision: a refusal (`coverage_missing`, `revision_released` and the like) is the result, and only a failure to ask throws. `isReviewNotFound(error)` is the server's 404, which means the account is not an operator or the revision is not held (any more): the screen shows the unknown-page screen for both. A decision invalidates `operatorReviewKey`. Mutations never retry, as everywhere (an unknown outcome is read again, never resent).

## Manager-owned selective Clear

Related: #345.

`AccountScopeManager.privacy` is an in-memory controller outside the provider's keyed scope subtree.
A deliberate `confirm({ commandId, confirmation: PRIVACY_CLEAR_ACKNOWLEDGEMENT })` sends exactly
one current-epoch body. Accepted, malformed or unknown replies synchronously fence and purge the
old scope before awaiting the real session read. Receipt epochs never construct authorization.
A scope already refreshed by server revocation for the same account stays live; its fresh authority
can read current status. Credential-generation tickets, exact scope identity and operation serials
prevent late clears/recovery/status replies from changing a newer account. Local redeem/signout
attempts and manager disposal purge the minimal pending intent; privacy does not change auth's
existing signout semantics. A credential transition cannot admit a new privacy mutation.

An unknown result retains only the original body and account ID through a same-account privacy
remount. `retryOriginal()` is explicit and sends the same UUID, expected epoch and confirmation
through a fresh current scope; it never substitutes the new epoch. Status reads bind account,
current epoch, requested command/latest selector and immutable known receipt metadata. A
`not_recorded` snapshot cannot prove a delayed original request will never arrive or authorize a
replacement. A definitive rejection of a retry also cannot resolve an earlier ambiguous send;
the original body stays retained for bound status recovery. A new controller after reload reads
latest without creating work. Pending/failed
states cannot mint a replacement clear. No journal, storage, query payload, socket, polling or
private/raw-error logging is added. `completed_live` confirms only live removal, with no backup,
provider-copy or offline-device expiry claim. Tests use authored HTTP/auth fixtures and the actual
manager/fenced transport; automated verification runs only in Actions.

## Canonical region preview

Related: #362.

`createRegionPreviewSession({ scope, capabilities, newReadId })` owns one ephemeral read-only card
per actual AccountScope object. It requires synchronous `onEnd`, parses the merged U04 contract,
binds the exact read ID/region/object/Geography revision/capabilities/universe/epoch and rejects
regressive root/Geography watermarks. Accepted decoded data is limited to 32KiB; this is not a
pre-decode transport allocation guarantee. The card is frozen and is never a cache payload or
storage record. No offer, activation, evidence, request, job or provider operation is created.

`read`, `cancel` and `dispose` own generation/AbortSignal fences. At most one underlying read and
one latest queued selection remain, including when a transport ignores abort. Cancel drops the
card and queued selection synchronously; late replies cannot repopulate it. Authority refusals
clear the card, and end permanently purges listeners/watermarks/queued work before callbacks.
Read failures do not create a fallback encounter or retry automatically. Explicit Refresh starts a
new correlated read. Consumers must also cancel on pin changes, Close, Back, capability changes,
background and owning map-generation changes.

The app's scoped Universe controller retains camera/history privately and passes only the displayed
immutable asset/revision to its existing encounter engine on deliberate Open/More. The engine
validates the region acknowledgement before exact offer activation and retains identical command
and activation IDs on unknown outcomes; a later auth refusal cannot resolve an earlier ambiguous
send. Returning parks the actual renderer/recorder and restores the exact private map frame/focus,
without serializing camera or encounter positions on the region wire. Ordinary series, related,
variant and What-if semantics are not reclassified as region discovery.

The app mounts this client consumer and the registered RegionEncounterController serves the
preview/Open backend. Missing or unsupported services still remain unavailable; canonical
coverage and admission authority stay server-owned. Authored protocol/component/exported-browser
fixtures run in Actions only and do not establish real formation, approved mappings, generated
content, device parity or populated dev acceptance.

## Dust read

Related: #238.

`readDustCues(scope, signal?)` calls `POST /v1/universe/emerging/read` and returns `ready` with
opaque cue IDs or a typed `unavailable` reason (`network`, `authority`, `invalid`,
`temporarily_unavailable`). The reply must name this universe and epoch. A cue is not a place: it
has no label, topic or count, and the read never forms anything. Nothing is cached or retried here;
the Universe view session reads again on foreground and when the geography revision changes.
Status: implemented, CI-verified.

## The galaxy moment calls (#982, D-493)

`readGalaxyMoments(scope, readId, signal?)`, `claimGalaxyMoment(scope, { systemId, deviceToken })` and
`finishGalaxyMoment(scope, { systemId, claimId, deviceToken, disposition })` (`galaxy-moment.ts`) call
`POST /v1/universe/galaxy-moments/{read,claim,finish}` next to a birth's claim and acknowledgement. Each returns `ready` with the
parsed answer or a typed `unavailable` reason (`network`, `authority`, `invalid`, `temporarily_unavailable`, and `conflict` for a
finish by a device that no longer holds the moment). The answer must name this universe and epoch. Only `outcome: 'claimed'` is
permission to play the moment, once; a device keeps one token of its own for every claim and finish. Nothing is cached, retried,
played or drawn here. The device side is `useGalaxyMomentClaim` (`apps/client/features/universe/voyage/galaxy/`), not mounted in the Universe yet. *Implemented; unit-tested (`galaxy-moment.test.ts`).*

## The groups read (#871)

`readPlaceGroups(scope, signal?)` (`universe-groups.ts`) calls `POST /v1/universe/places/groups/read` and returns `ready` with
the person's own superclusters, clusters and stars (which cluster each star is in, and each group's name), or a typed
`unavailable` reason (`network`, `authority`, `invalid`, `temporarily_unavailable`). The reply must name this universe and
epoch and hold together (every cluster in a known supercluster, every star in a known cluster, no repeated id), or it is
`invalid`. An empty answer is `ready`: no groups yet. Nothing is cached, retried or written here; the caller lays out from
the answer and drops it with its scope. A friend's visit has no such read. *Implemented; unit-tested
(`universe-groups.test.ts`).*

## The facet Scrolls read (#977)

`readFacetScrolls(scope, { regionId }, signal?)` (`universe-facet-scrolls.ts`) calls `POST /v1/universe/region/scrolls/read` and
returns `ready` with the Scrolls the person read under that region's facet (at most 24, in the order first read; each a Scroll route
`assetId` and a title) and `more`, a yes or no for released Scrolls of the facet they have not read, or a typed `unavailable` reason
(`not_found` for a region that is not the person's own, `network`, `authority`, `invalid`, `temporarily_unavailable`). The reply must
name this universe, epoch and region. It names and counts no unread Scroll (D-078, D-491). Nothing is cached, retried or written here.
No screen calls it yet. A friend's visit has no such read. *Implemented; unit-tested (`universe-facet-scrolls.test.ts`).*

## The collection read (S-4, D-214 to D-216)

`readCollection(scope, signal?)` (`universe-collection.ts`) reads the person's landmarks and this week's Orbit from `play`, the
next Part to resume from `experience` and the topic of each planet from `geography`, as four independent reads: a part
that cannot be read is left out and the rest is shown, and the result is `unavailable` only when none could be (the
caller then keeps what it had). It sends the device's own time zone (`deviceTimeZone`). `placeLandmarks` sets each
landmark on the planet of its topic when that planet is on the map, and in the tray otherwise; it never looks at a
landmark's finish. `orbitWords` says "Orbit · 1 of 3 days this week". Nothing here writes or is stored on the device. Used by
the Universe's own session only; a friend's visit holds an empty collection. *Implemented; unit-tested
(`universe-collection.test.ts`).*

## Quick answers (D-086, D-253 to D-255)

`quickAnswerSessionFor({ scope, assetId, revision, newId })` (`quick-answer-session.ts`) is the scope's session for one Scroll revision: one card per stop, `ask({ stopId, passage, question? })`, `dismiss(stopId)`, `getSnapshot`, `subscribe`. Asking sends nothing while the recording policy says paused (the card says why, D-254); otherwise it sends one `quickAnswers.ask` with the recording generation, learns the answer by reading the status when a hint marks the answer's query stale and, as the fallback, every three seconds (the first after a second and a half) for about four and a half minutes, and then gives up honestly. A later ask at a stop replaces the earlier one, so a slow first answer never overwrites it; a dismissed card drops a late answer and asks the server to erase the words; a scope that ends drops everything. Cards live in memory only. *Implemented; unit-tested (`quick-answer-session.test.ts`).*

## Formation presentation

Related: #363.

`createFormationPresentationSession` consumes the merged `formation-presentation.v1` protocol
through the actual AccountScope. A pure, bounded 32KiB accepted-data read must match its request,
capabilities, current scope/epoch/root and exact complete Geography/Scene selection. Every target
must retain its actual creation transition, object revision, parent, kind, label and truth framing.
No client infers a formation from the latest scene or an origin ID alone. Missing services remain
unavailable. A fresh claim command/nonce follows only a current, fresh, claimable server read.

An immutable claimed receipt alone cannot start anything. Current active status must bind its
exact claim and unrenewed expiry, the current projection/capabilities must still match, and the
screen must be foreground. Conservative monotonic deadlines include elapsed request time and
never extend the original 300s freshness or 30s claim. Mount wins synchronously once before timers.
A64-entry local duplicate fence supplements the durable server uniqueness rule; it is neither a
persistent shown journal nor cross-device authority. Route remounts reuse the scope's controller.

An own-claim root hint may refresh SceneCore before or after the claim reply. A confirmed claim
waits for strict ready projection before its first local start. Once mounted, a transient loading
state retaining the identical validated frozen Geography/snapshot pair can continue that same
attempt; it cannot start or restart one. New ready data must validate every target again. A new
snapshot identity, explicit pending projection, failed read, authority loss, changed target,
capabilities, expiry or background interrupts. This private certificate is purged with the scope.

Unknown claim/acknowledgement outcomes retain the identical command/body and require explicit
retry; focus never resends them. A later 4xx cannot resolve an earlier ambiguous send. Completion
requires an actual mounted 2400ms full sequence or an actually mounted reduced-motion final still.
`completed` describes that local rendered surface, not durable acknowledgement success. Skip,
background, route leave or projection/capability interruption stops locally and requests skipped.
A pending shown acknowledgement is never replaced by skipped. Late terminal receipts retain the
server's actual disposition. Surface callbacks carry the exact frozen fact reference, so cleanup
or timers from an older presentation cannot alter another one.

Scope end synchronously fences callbacks and purges targets, command bodies, timers, IDs and
listeners; it dispatches no replacement-scope acknowledgement. There is no storage, query body,
polling, extra socket, observation, model call, job or evidence transport. The app draws only its
current canonical descriptor geometry, names only actual fact targets, skips new-system beats
unless matching system/star creations were committed together, and labels hypothetical framing.
Skip is the first focus stop, final status is polite and Done focuses the actual projected place.

Protocol/component/browser cases are authored fixtures and run only in Actions. This source
installs no durable backend/API/worker, creates no supported Geography, approves no mappings and
proves no real cross-device, populated-dev or physical-device journey. Those remain acceptance
requirements under 363/238/237/222; models and paid roles remain separately controlled.

## Friends profile, pairs and invites

Related: #377.

`createFriendsSession({ scope, newCommandId })` exposes `getState`/`subscribe` and explicit profile,
exact-handle lookup, pair, invite-status and invite-resolution reads. Construction requires the
actual active AccountScope and synchronous `onEnd`. Every request uses `scope.api`; schema parsing
and scope/operation/command/reference/revision checks happen before publication. The transport
retains at most 64 KiB of accepted decoded output per response; this is not a pre-decode allocation
guarantee. Schema-validated UUID references compare case-insensitively without rewriting wire
values; command/read correlation IDs, opaque cursors and invite secrets remain exact. State is deeply frozen, ephemeral and independent for each scope object. No response,
receipt, cursor or invite token is a query-cache payload, storage record, URL or log entry.

`readGroups()` reads the first page of Blocked, Sent, Incoming and Friends one after another and keeps
each in `state.groups`, ending on Friends so its paging stays live. A pair command may bind a row from any
of those lists; every command clears them all, so an acknowledgement never supplies the new state.
`showMore('incoming' | 'outgoing' | 'blocked')` adds the next page of that list in place (`state.moreOf` says which
have one) without touching Friends' own page or cursors.

`command(operation, draft)` adds one UUID and the contract version only after an explicit caller
selection. Profile and invite changes require a current corresponding read. Friend requests bind
the exact selected handle or resolved invite issuer; pair actions bind the selected pair/request
and caller-visible revision. A pending or unknown command prevents replacement. `retryCommand()`
is deliberate and sends the identical validated body/UUID. There is no automatic mutating retry.
A later definitive refusal cannot resolve an earlier ambiguous send. A valid immutable ACK clears
current reads; it never becomes a claimed profile, current friendship or active invite. Consumers
must explicitly read again. Stale/conflicting first attempts also discard stale current authority.

Only `takeInviteToken()` can consume a first creation delivery, once. Observable state exposes only
whether that delivery remains available and the separate immutable acceptance. Replay delivery is
unavailable; losing first delivery requires deliberately reading status, revoking that exact link,
and creating a new command after a fresh read. The UI may deliberately copy a link with the token
in its fragment; this package builds no URL and sends no message. A resolved token is retained only
in private ephemeral memory to bind the deliberate request, and an unknown invite request retains
its original secret-bearing body only until ACK or disposal.

At most one underlying read plus one latest queued selection and one command are in flight. Scope
end, authority refusal and disposal synchronously purge reads, receipts, pending bodies, cursors,
listeners and secrets. Generation/AbortSignal fences also reject late successful transports that
ignore abort, including a pre-command read arriving after its ACK. No heartbeat, presence setting,
visitor, visibility, conversation, player position or personal observation consumer is installed.

Tests are authored HTTP/protocol fixtures and run only in GitHub Actions. They do not establish
mounted Friends UI, actual backend availability, real friendships or a connected device journey.
Roster reads use only the separately versioned `friend-pages.v2` namespace/routes, with a fresh
`requestId` from the same UUID supplier (`newCommandId`); an ID on a read implies no mutation.
The response must bind request ID, current scope, selected filter, cursor snapshot and requested
limit. Only absence of `next` ends the captured scan: an empty page with `next` is a scan
continuation, and Next makes exactly one more request. There is no automatic empty-page draining.
The current page contains at most 50 items; eight opaque previous page-start cursors are retained,
with no old page bodies. Previous traverses only that bounded window; Refresh restarts from the
beginning. Stale/invalid continuations discard the window and require explicit Refresh. Repeated
current/retained tokens are refused; the server authenticates finite advancing scan authority.
Legacy `sharing.v1` contracts remain unchanged and are never a downgrade/fallback path.

## Personal recording policy

Related: #381.

`recording-policy.ts` owns one session on each actual AccountScope. Current authority and ACKs are
memory-only; only the minimal exact unresolved set command is kept in scoped storage for reload
recovery, never automatically resent. Storage failure inhibits sending a new policy choice. A strict correlated
current read alone grants collection; initial/refresh/background/network/unknown/scope-ended states
fail closed. The app supplies its platform UUID source. Read ID, target, account, epoch and monotonic
revision/generation are checked. Pause inhibits synchronously before transport. Unknown set outcomes
retain the exact command body and block an opposite choice; a missing receipt cannot cancel an
in-flight command. Immutable historical set/recovery receipts never grant collection, and recovery
requires a separate current read. Clear ends the old scope and reacquires policy; it never resets
the recording generation. Browser focus/storage hints and native AppState recheck authority without
changing account identity or privacy epoch.

New producer commands capture one known original generation, including even/off for necessary
explicit actions, before sending. No missing generation is defaulted or repaired on retry. The
recorders require BOTH a matching current on policy and actual eligible activation lineage. Their
session ID is the exact activation command UUID accepted by Experience. An old offer/producer or
historical ACK cannot create a resumed segment. An existing encounter remains playback-only after
a generation change; a fresh supported encounter/activation is required. Unknown/paused intervals
are discarded, with fresh observation baselines; they never bridge into a later visible interval.

The shared outbox now stores immutable complete `observation-batch.v2` envelopes under
`recorder.outbox.v2`, separated by original generation, with limits checked on the actual envelope.
Delivery uses only `submitRecording`. Strict response schema, exact scope/epoch/generation,
ordered event IDs and per-status counts decide terminal intake. Valid processed and not_recorded
are terminal; unknown/mismatched responses retain the identical body. A not_recorded response
requests a separate policy read, never requeues old events under a new generation. Existing v1
batches have unknowable original generation: adopting v2 explicitly discards/counts them once,
retains the disclosure, and removes the old key without destroying an existing v2 queue. Missing
observations remain unknown, never inferred reading. Storage errors degrade to memory-only delivery.

Web localStorage remains subject to quota/crash loss; native scope storage is kept in encrypted
platform storage (`apps/client/platform/secure-key-value-store.ts`, D-045) and is durable a moment
after a write, not at it, so a process killed in that moment loses that write. Authored race/replay/ACK/segment/UI/browser fixtures are intended for
hosted Actions only. They do not establish real service qualification, native parity or deployment.

## Talk and share links (D-042)

Related: #242.

All of these are pure controllers over `scope.api`. They hold no token or body in a query cache or storage, and
they end with the scope. *Implemented; exercised in browsers locally, not yet on dev.*

- `createConversationThread(scope, ref, options)`: reads the snapshot, then catches up with `conversations/changes`
  from the stored cursor. `send(text)` shows a bubble as `sending`, then `accepted`, `unconfirmed` (the outcome is
  unknown: the same command ID is kept and `retry()` sends it again) or `not_sent` (a definite refusal). It marks
  read, mutes and leaves. When a catch-up page first says `ended`, it rereads the snapshot, so a deleted friend shows
  as "Deleted account". Its messages are held by `chat-history.ts` over `held-messages.ts`, which the thread uses too: they are ordered
  by sequence and kept once, so a hint, a poll and a send answer can arrive in any order, and a removed message never comes back.
  `openAt(sequence, around)` reads the part around a message far back that a search found; what is missing between it and the newest
  messages is `state.gap`, and `loadBetween()` reads it page by page (D-511). `send(body, replyTo?)` names the message a reply answers (kept with the bubble, so a
  retry names the same one), and `react(messageId, kind, present)` puts a reaction on (one of the five, an emoji or a party emoji's code, D-516) or takes it off and
  then catches up, so the message comes back with its count. A refused reaction rereads the thread, which says why
  (D-146, D-147). `sendWithoutQuote(commandId)` sends a refused reply (its original was removed before it went) again as a
  plain message under a new command; `liveReplyTarget` says whether a waiting reply's original still stands. The same
  calls are on `createContentThread`. `state.peerReadThrough` is how far the other person has read, set from the
  snapshot and every catch-up page when the server says so (SEEN: both people share it and the conversation stands) and
  `undefined` otherwise; `deliveryWord(sequence, peerReadThrough)` turns it into "Sent" or "Seen" for the person's own
  latest message (D-066, D-150). Content threads carry no such state.
- `waiting-count.ts` (D-505): how many other chats, threads and rooms have something new, from Talk's own lists. Muted ones and the open one don't count.
- `chat-start.ts` (D-506) makes a chat with a friend from its first message: one start command until it is answered, then the words go through
  that conversation's box below at once, whether or not a page opens it. `readShareTargets` (`friend-choices.ts`) lists the friends to pick from.
- `outgoing-messages.ts` (D-504) keeps what the person sent until the chat has read it back in order: one box per conversation
  in the account scope, so what waits outlives the screen. No answer makes a message `waiting`; `resendWaiting(scope)` sends
  each of those once when any read works again. A shared Reel or Scroll waits with what it looks like (`shows`), which is never
  sent (D-505). `reaction-wishes.ts` keeps what the person just tapped over what the server last
  said (`state.wishes`), and `shownReactions(message, wishes, ownPersonId)` gives the two together. Direct chats and threads use both.
- `createShareSession(scope, target, origin)`: lists friends (the roster plus the inbox, to find an open
  conversation), starts a conversation if needed and sends the card for the exact asset revision, with one command
  ID per intent. `copyLink()` creates a public link and returns its URL once; `stopLink()` revokes it.
- `createSharedLinksSession(scope)`: lists the person's live links and revokes one.
- `readInboxPage`, `findConversation`, `blockFriend` (Talk's menu), and the formatting helpers in
  `talk-format.ts` (`describeMessage`, `inboxRowView`, `listTime`, `dayLabel`, and `clockTime` and `endsRun` for the time under a run of messages: another author, a pause of five minutes or a new day ends one; `capsuleLabel` for the day capsule: Today, Yesterday, then "Sun 26 Oct", with the year once it is not this year). `talk-reply.ts` has `messagePreview` (the first 120 characters), `quoteView(replyTo, loaded, ownPersonId?)` (a reply's quote: the reader's own copy of the original wins over the server's words, a removed original says so, and the reader's own words are quoted as "You" when `ownPersonId` is given) and `answeredView` (the quote of a reply that is still on its way). `room-reply.ts` has the same two for a room, where a resident can be quoted (`roomQuoteView`, `roomAnsweredView`).
- `createTalkSearch({scope, newId, within?})` (D-511) is one open search: `type` asks 250 ms after the last letter, only the answer to the
  newest words is shown, `more` reads on, `again` tries once more after `too_slow` or `failed`, and `stop` ends it. Nothing typed is
  kept on the device. `search-words.ts` has `searchable` (two to 80 letters, on one line), `hasWords` (for names) and `markWords`
  (the pieces of a text, so a screen can mark what was found). `found-view.ts` has the words beside a found message (who, where, which
  day), and `message-gap.ts` what a chat has to know about the messages that are missing in between: `towards` is the way to one of them.
- `src/emoji/` (D-515): `emojiPieces` cuts a text into words and emoji, `onlyEmoji` says when a message has nothing else, `spokenEmoji` is the text as
  it is said aloud, and `tidyCut` keeps half a code out of a line that was cut. `box-text.ts` turns a message into the letters of the message box and
  back, and `code-query.ts` finds the code somebody is typing. `@knowscroll/client-core/emoji-list` is all emoji with their names, groups and skin
  tones; it is big, so import it late. The `*.generated.ts` files are written by `scripts/emoji/`.
- `account-scope-socket.ts` subscribes to both `universe` and `inbox`, keeps the highest revision per kind and
  invalidates `scope.queryKey('talk')` (`TALK_QUERY_KEY`) on an inbox hint.
- `@knowscroll/client-core/talk-fixture` (`src/test-support/talk-fixture.ts`) is a labelled in-memory Talk server for tests (it can fail the next call
  as network, unavailable, server or lost response). It never ships in a build.

## Content threads and snippets (#243, D-046)

Pure controllers over `scope.api.threads`, like the Talk ones above. *Implemented; exercised in browsers locally; runtime-verified on dev (1 Nov, journeys-v3).*

- `createContentThread({scope, thread, newId})`: `load` reads a snapshot (an invitation, an unavailable answer, or the
  ready thread with messages, people, episodes and the caller's own visited markers); `refresh` catches up from the
  cursor (a lost hint only delays an update, and a stale cursor starts over); `send` shows one bubble that becomes
  `accepted`, `unconfirmed` (the retry reuses the command ID) or `not_sent`; `respond('join' | 'decline')` keeps one command
  ID per intent; `leave`; `setActive` marks read while the thread is on screen. It never holds a position, a selected
  episode or anything of another member. `invite(personId)` asks one more friend in (D-510) and answers `invited`, `refused`,
  `unconfirmed` (the next try sends the same command) or `failed`. Each page of changes also brings who is in the thread.
- `thread-invites.ts` (D-510) has what a thread says about a friend who was invited later: `inviteWords` (the line, in pieces so
  the names can be bold), `invitesAfter` (under which message it stands; not before that message is read), `waitingWords` (among
  the people), `inviteNote` (why a friend can't be picked) and `threadIsFull`.
- `createThreadPlaces({scope, thread, newId})` (`thread-places.ts`, party places, D-065, D-152, D-153): `load` reads who shares
  where and this person's own "hide where I am"; `report(part, 'on' | 'finished', how)` answers whether the thread has it, and is called only by the thread's own
  player. It waits for the first read, sends nothing while the person hides or when the thread already has them there or
  further on, never throws at the player, and retries a lost report at the next `load`. What the player concludes from the
  person's own playing (`automatic`, the default) follows Pause recording (D-057, D-083): unless the recording session says
  `collecting` (unknown counts as paused) nothing is sent and nothing is kept, not even in memory. `explicit` is the Scroll
  reader's "I've finished this part" button, a deliberate share that is sent while paused. The furthest place reported is kept
  in memory only and sent again when hiding is turned off. Place commands have no command ID (idempotent by state, no receipt),
  so `setHidden` simply calls again. A failed read leaves the thread
  without places; it is a nicety. `party-lines.ts` holds the words: `placeWords` ("On Part 2", "Finished Part 1", "Finished
  all 3 parts"), `placeDay` (the day as a date, "Sat 24 Oct", never a time or "today"). `thread-standing.ts` decides
  where the person stands (D-509): `threadStanding` (their part, the ones beside it, the next one to open, which are done) and the
  words of the thread card (`openPartWords` "Read Part 2", `partTitle`, `partLine` "Next for you · Ravi is on it", `aboutThread`,
  `peopleInThread`), of a part's sheet (`partAbout` "Part 2 of 3 · Scroll") and of its end (`partEndWords`), and `movedOn`: who went on to
  another part between two reads, in one line, never about the reader and never backwards. No line says "watching". _Implemented; runtime-verified on dev (1 Nov, journeys-v3); exercised in browsers
  locally._
- Challenge a friend (S-9, D-244, D-245). `createShareSession({ ..., challenge: { stopId } })` makes the share a challenge: `send()` sends the card with the stop and no pick, then locks the sender's own pick (`setPick`) as a second command and puts `pick: 'kept' | 'paused' | 'not_kept'` on the sent state; a pick that cannot be kept never undoes the send. `createConversationThread(...).lockChallenge(messageId, option)` locks the person's pick on a card with the recording generation, sends nothing while the policy says paused (`challengeNotice`), reads the policy again and sends once more on a stale generation, and catches the thread up so the card shows what the server holds. `challengeStatusWords`, `challengeRevealWords` and `challengeNoticeWords` word the card (a right call a spark, a wrong one a plot twist, no loss). Covered by `challenge-client.test.ts` and `challenge-words.test.ts`. _Implemented._
- `createThreadCalls({scope, thread, newId})` (`thread-calls.ts`, Call it, D-155 to D-157, D-512): `load` reads the calls this person
  may see (one per part with an authored question, each in the stage it is in: counts, the person's own pick, or the reveal);
  `lock(part, option)` sends the pick with the recording generation, and nothing else. It sends nothing while the recording
  policy says paused (the state says so), reads the policy again and sends once more on a stale generation, never throws,
  ignores a second press while one is on its way, and may be pressed again after a lost answer because the first lock stands.
  The calls are read again after every answer. A failed read keeps what was shown. When the account scope ends the controller
  drops what it read, other members' revealed picks included, and shows nothing more. `call-words.ts` holds the words
  (`callBandWords` for the top line, `callCountWords`, `callWaitWords`, `callClosedWords`, `callTagWords` for a small chip; another answer is a twist and never a loss). `callInChat` (`call-in-chat.ts`) says which one call stands at the end of the thread, from what this device has seen and put away, and whether its answers are covered (a reader whose own shared place doesn't say that they finished that part asks for them, D-389).
  _Implemented; exercised in browsers locally. The reads and the lock: runtime-verified on dev (1 Nov, dev-check-4)._
- `createNewPrivateRoom(...)` (`new-private-room.ts`, Rooms v6 V6_P09): the state behind "New private room": the friends to choose among (`readFriendChoices`, shared with Explore with friends), the ones ticked (at most `NEW_PRIVATE_ROOM_FRIENDS_MAX`, 19: the default limit of 20 less the maker, so a world with a smaller limit may still refuse a long list, D-497), the trimmed name, the look (`PRIVATE_ROOM_LOOKS`, five kits that pass the server's contrast rule; `lookOfKit` finds the one a room wears) and the one create command, whose ID is kept for a retry after an unknown outcome and dropped after a refusal. `limit` is the server's "as many private rooms as you may have". A made room reads Talk's room list again. The room controller (`createRoom`) also has the maker's commands: `rename`, `setLook`, `setInvitesOpen`, `removeMember` and `deleteRoom` (Talk's room list is read again, the gone room is not), and the links: `createLink` makes the member's own link (each try is a command of its own, because the room shows the secret only to the command that makes it; the answer carries it and the view then says when it ends) and `stopLinks` (the maker stops every link of the room, a member their own). `makeRoomLink` (`room-link-make.ts`) is the same call for a room the person has not opened yet (the new-room sheet). `createRoomLinkPage` is the state behind the page a link opens (V6_P11): `load` reads what the link shows and joins nobody; `join` joins, keeps its command for a retry after an unknown outcome and says exactly why a real link did not work (`expired`, `turned_off`, `full`) or only `unavailable`. The secret lives in the page's closure and in no state.
- `createExploreWithFriends(...)`: lists friends (`friends.recentCount` of the first items are people the person already talks to), creates the thread with one command ID per intent, and reports
  `created`, `unavailable` or `unconfirmed` (retry sends the identical command, so it cannot make two threads).
- `readThreadSummaries`, `findThread`, `threadRowView`, `describeThreadMessage`: Talk rows for threads.
- `invitationCardView`, `answerThreadInvitation(scope, thread, 'join' | 'decline', commandId)`: the invitation card in
  Talk. Not now is the same decline the thread screen sends: it ends the invitation for this person only.
- Both conversation and content-thread state carry `awayAfterSequence`: set when a lost connection returned and
  something arrived after the last message the person had, so the screen draws "While you were away" there. It only
  places the divider and never moves the scroll.
- They also carry `newSinceSequence` (D-329; **implemented**; runtime-verified on dev, 2 Nov, fidelity-v3, with one first-try miss on a chat never opened, believed fixed in #650 (the cause was inferred from code, not reproduced), not re-shot): the person's own stored read position as the first read of an
  opening returned it, when others wrote after it (D-380: with no stored position, after the person's own last message). The
  screen draws "New since you were here" there; it is set once per opening, is never sent to anyone, and `newSinceAfter`
  (`away-divider.ts`) holds the rule.
- `thread-snippets.ts`: `initialRange`, `nudgeRange`, `setRangeEnd`, `sentenceRanges`, `passageOf`, `formatRange` for the pickers.
- `overlayBlockState` (`scroll-state/snippet-overlay.ts`): the sender's block settings, shown without writing the reader's own.
- The Talk fixture serves `threads/create` and the thread reads for tests; it is a labelled fixture.

## What if and Another perspective (#244, D-049)

Pure controllers over `scope.api.scenarios`. *Implemented; exercised in tests and a browser locally; runtime-verified on dev (1 Nov, journeys-v3: a draft, the card, Open).*

- `createScenarioBoard({scope, thread, newId})`: `load` reads the thread's branch cards (every read is "ask again", so a
  lost hint only delays an update; `state.opened` lists the branches whose Scroll this member opened, from their own history only);
  `remove` keeps one command ID per card revision, so a retry is the same command.
- `createScenarioComposer({scope, thread, newId})`: `begin` asks for directions (the ask keeps one command ID, so a lost
  answer cannot make two drafts), `refresh` looks at the draft while it is thinking, `choose` sends the one command that
  commissions (one ID per selection; a refusal is final, a lost answer is retried with the same ID), `retry`, `reset`.
  Phases: `idle`, `sending`, `thinking`, `ready`, `failed`, `choosing`, `chosen`, `blocked` (`budget`, `unsupported`,
  `invalid`, `stale`, `unavailable`, `offline`). Nothing it holds reaches the thread before a branch exists.
  `attach(draftId)` picks up a draft the member was offered and has not chosen, and shows its directions.
  The board also carries `suggestions`, the member's own unmade offers from `list`.
- `subjectOfStatement`, `chipText`, `describeOption`, `kindWord`, `kindedTitle`: the words a screen uses for an assumption chip and a card (`kindedTitle` does not say "What if" twice).
- `scenario-answers.ts` (pure, D-211): the short answer card's words and states. `WHAT_IF_MADE_BY` is the label every card carries;
  `answerStage` says `none`, `making`, `slow` (past 90 s), `ready` or `unavailable`; `awaitingServer` says when the board is read again
  soon (a branch preparing or an answer being made); `madeInSeconds`; `branchesMadeToday` and `threadMadeAllToday` count a thread's
  UTC day against the cap of five (D-158) so a refusal can say why. The server decides; these only explain. *Implemented.*
- `ownSelection` carries `fromOptionId` when a request was edited from one of the draft's directions.
- `scenario-map.ts` (pure): `buildMap` (a few named steps: `forestOf`, `narrow`, `layOut`) makes the outline of a thread
  (X04) from its episodes, the branch cards and the member's offers: branches nested under the root episode, the Mine, Everyone and Suggestions filters (they keep the
  path to what they show), search (a removed branch never matches), folding after `GROUP_LIMIT`, "You" only on the
  member's own place. `mapOffered` says when a thread has enough branches for a map. `returnTarget` names where the
  way back from a branch goes. `loadMapPreferences`/`saveMapPreferences` and `loadHere`/`saveHere` keep the filter,
  the opened groups and the member's place on the device only.

Room discussion sends refresh the server’s resident status before catching up messages. This makes a tagged or
implicit ask’s real preparing/refusal state visible without sending a second Ask command. The metadata read
does not advance the change cursor or discard older loaded history; catch-up still applies moderation changes.
While a resident is preparing, later refreshes use the same metadata-first/catch-up sequence.
