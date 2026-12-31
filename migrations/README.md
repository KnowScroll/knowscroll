# @knowscroll/migrations

Reviewed raw-SQL migrations and their static registry (blueprint §5).

- One file per migration: `NNNN_purpose.sql` in this folder.
- `src/registry.ts` lists every file once, in apply order, with the SHA-256 of its reviewed text.
  `src/registry.test.ts` fails when the folder and registry disagree or a reviewed file changed.
- Applied by `node dist/migrate.js` in the API release tree (`@knowscroll/backend`'s
  `migrateToLatest`), forward-only, inside Kysely's migration lock. Never edit or delete a migration
  that reached a shared database; write a new one.
- `pnpm --filter @knowscroll/migrations lint:sql` runs squawk (PostgreSQL 16 rules) in CI.

Each migration's header comment states: owner module, authoritative/derived role, main query
shapes, indexes/constraints, expected growth, retention, correction/erasure, and rollout
behaviour for older processes (blueprint §23 pattern 5).

## Follow a schema change

Add a new forward migration and its reviewed checksum to [src/registry.ts](src/registry.ts).
The API release's migrator checks that registry before applying the pending batch under the
migration lock. If any migration fails, the transaction rolls back the batch. Never use
nontransactional statements such as `CREATE INDEX CONCURRENTLY` in this path.

Run `pnpm --filter @knowscroll/migrations test` for registry/order/checksum fixtures and
`pnpm --filter @knowscroll/migrations lint:sql` for SQL hazards. Hosted integration and release
jobs apply the complete registry to disposable PostgreSQL and verify generated database types.
Those checks do not show that a world has applied a migration; inspect its health and deployment
before making that claim. Coordinate the next migration number immediately before merging.

## Historical rollout notes

The notes below explain earlier schema boundaries and compatible-writer requirements. They are
not the current installation procedure or proof of a deployed recording pipeline. Follow the
[current environment runbook](../docs/v2/operations/environments.md) for rollout and recovery;
all applied SQL remains immutable.

0040 adds Social's account-lifetime current public roster index/heads and latest hash-only invite.
It backfills only existing explicit public sides and binds projection updates to the same pair transaction.
All earlier SQL remains immutable; schema 40 requires compatible writers and no backward activation.

0041 is the Identity recording prerequisite: monotone on/generation fields on the existing root,
SQL transition guards and immutable exact-body account-lifetime recording_commands receipts.
Selective Clear preserves them. This schema does not activate Pause; every contribution owner
must carry and fence original generations before exposing a controller/control. All previous 40
SQL files remain immutable. No new root, queue, provider/financial change or deletion executor.

0042 is the recording pipeline schema prerequisite. Eleven initially empty tables hold Experience
command/offer provenance and generation segments, Evidence recorder sessions/source heads/effective
credit, and PC source heads/effective structural and coverage contributions. Nine action-state
columns track independently eligible Save/Like decisions; three Evidence audit columns retain
literal generation 1 for historical rows. All new checks and foreign keys on existing tables are
`NOT VALID`; this migration does not scan or certify historical contributions.

Exact root, epoch, exposure, generation, action and activation bindings supplement the genuine
runtime recording transaction capability. Current-generation writes cannot alter sealed heads;
effective credit carries its previous committed value into an immutable generation baseline.
Activation time is a nullable, set-once pair so a correction-only segment creates no activation
fact. Eligible negative actions can correct earlier effective Save/Like credit through exact
original lineage. A NULL channel state remains uncertified: no legacy initialization, replay
backfill, event-cap reset or positive-growth certification is installed here.

Clear/full erasure must delete PC coverage references, effective contributions and segment heads
before Evidence heads/credit/sessions/audits, then Experience inputs/segments/origins before their
referenced offers, actions, exposures and receipts. Account-lifetime Identity recording policy and
receipts retain their existing lifecycle. Compatible owner adapters and deletion ordering must land
before rollout; stop unfenced older writers before election. This source prerequisite activates no
API, UI, worker role or provider operation. All previous 41 SQL files remain immutable.

0043 is the personal-role provenance prerequisite: 30 additive columns on existing Planner,
Geography and personal Reasoning rows, with no new table, index, outbox or data backfill.
Twelve old-table checks/foreign keys stay NOT VALID. Origins retain the accepted account,
original generation and command/material source; queued coalescing cannot rewrite birth identity.
Recorded non-NULL context requires both complete-context and exact model-item hashes in the same
write; that pair, context JSON and Planner context version are set once. Unmarked legacy context
remains unknown. Existing exact run keys bind ordinary wake UUIDs and delayed claim UUIDs instead
of scanning pg-boss history. Only an exact matching delivery consumes its own wake marker; an old
retry cannot consume a newer wake.

Runtime genuine root/account/epoch/recording capabilities and actual owner-purpose checks remain
mandatory before any private context, protected request, kept answer or personal growth. NULL
is unknown legacy; old prepared work is never stamped with a resumed current generation.
The four Reasoning proof columns redact only with its irreversible privacy marker; minimal
usage, unknown settlement and financial identity remain independently accountable while paused.
Role rows retain their existing all-epoch erasure. No controller, UI, role flag, model call,
paid allowance or deployment is activated. Compatible whole consumers and current-candidate
Actions must precede election; all previous 42 SQL stay byte exact. Source schema application to
an empty own SSD database/codegen is separate from behavioral CI and runtime acceptance.

## Fresh lifecycle protocol (0044, source prerequisite)

Adds two empty eight-column stores and one nullable root mode (17 columns), with no historical
initialization or existing table index. Each witness was stamped with the digest of a registry
manifest; 0051 removes that digest. Birth is the actual mode 1 root INSERT in createAccount.
Existing NULL roots can elect mode 1 only at verified current selective-Clear core completion, before releasing the barrier. Financial
completion is independent. Mode 1/owner and witnesses are immutable; full erasure removes the
witness without restoring authority. Certificates distinguish empty from real false and require
actual eligible actions and completed receipts. Deferred checks inspect final exact rows.

All prior 43 SQL stays byte-exact. The rollout must stop/replace incompatible processes and compose
all real writers before making new roots reachable. These narrow guards do not sandbox an old
binary issuing arbitrary aggregate SQL. Source/codegen and hosted fixtures are separate evidence;
this migration does not activate Pause or certify retained legacy channels.

The two `prefer-bigint-over-smallint` exceptions in 0044 cover only literal CHECK=1 format tags,
not counters. No capacity or growing sequence relies on smallint.

Correction made before 0044 was merged: the Planner and Geography `runs.recording_account_id`
links are declared as account columns and erased with their owning run rows. The exact 0042 audit-identity
function is replaced here using positional arguments only to remove runtime PL/pgSQL name collisions;
signatures, types and equality guards are unchanged. All 0001-0043 remain byte-exact.


Pending routing correction before 0042 has reached a shared database: exactly three additive
recent/unit/facet query indexes read retained actual eligible activations across generations.
They do not initialise historical channels or alter any other 0042 statement. Its reviewed registry
checksum is now 3b85edec0d4c135b72637ba52527002f57b8a6d4ac23ce4df05af8251fad50cb;
0001–0041 and 0043/0044 remain byte-exact. Earlier source/failure and disabled operator pins remain
historical and must be rebound after exact full 44 candidate acceptance. No schema deployment follows
from this source correction.

0047 adds `composer.buffers`: one worker-prepared next-move buffer per person and mode, pointing at an
ordinary Composer decision, with optional stored Jev assessments. At that time every new personal store
changed the registry digest pinned in the witness CHECK and the birth trigger, so 0047 swapped both and
re-stamped every existing witness (the guard trigger, which refuses all updates, was disabled for that one
statement). 0051 removes the digest, so no later store repeats this step.

0048 adds Planner-originated demand to Supply: `origin`, `planner_run_id` and `planner_slot` on
`supply.requests`, the `deferred` state, and two unique indexes: one plan opportunity is one demand, and
a person has at most one open planned waiter per shared matching group.
The checks are `NOT VALID`; older writers default to `origin='person'` and never write `deferred`.
No new table, so the erasure inventory is unchanged and Clear removes planned demand with the rest
of the person's requests.

0050 adds `reasoning.production_rejected_answers` and ends the separate claims stage of Scroll production.
The table keeps a refused model answer of a nonpersonal production attempt, redacted and cut at 64 KiB,
with the validator's findings, for 30 days; `answer_kind` says whether the text is the model's answer or
the raw body of an unreadable reply (only an answer is ever fed back to a repair). Personal roles never
write to it, so the erasure inventory is unchanged. On `content.scroll_production_runs` it drops
`claims_run_id`, closes any job still parked in the retired `claims` state as rejected, and replaces the
state check without `claims` (`NOT VALID`, like the other vocabulary changes). Apply it together with the
workers of recipe `scroll-production.v14`; no process of the previous recipe may run a job afterwards.

0051 removes `registry_sha256` from `identity.recording_lifecycle_witnesses` and rewrites the birth trigger
to insert without it. Dropping the column drops its CHECK. Every existing witness keeps its epoch, account,
origin and clear operation, so accounts stamped by 0044 or 0047 stay `fresh`; the readers now look only for
the row. The guard trigger is untouched and witnesses stay immutable. Apply with the new binary: a process
of the previous recipe still selects the dropped column and fails with a database error (closed, never an
unverified lifecycle) until it is replaced. Erasure completeness no longer depends on the witness: the
schema inventory test and the inventory check inside every Clear prove it (D-050).

0055 is the account privacy slice (#246, D-043). `identity.accounts` and `identity.universes` accept the
status `deleting` (their checks are replaced `NOT VALID`); every existing check tests `status = 'active'`, so
a deleting account is fenced everywhere without further changes. `identity.account_deletions` holds one
operation per deletion: its id is chosen by the client and doubles as the receipt a signed-out device can
still read, and when the work completes the row drops its account and universe links and stays as an audit row
(id, two timestamps, a state) with no personal data. `identity.data_exports` holds one export file per row
(at most five per account, a file removed at first download, expiry or account deletion; a download link is the
SHA-256 of a one-time token). `identity.sessions` gains `device_label` and `last_used_at`. All new objects are
additive, so an older process neither writes `deleting` nor reads the new columns. Apply with the new binary:
a deployment without the worker's `identity.delete-account` consumer would leave deletions pending.

0056 adds conversations and share links to the `social` schema (#242, D-042). It creates `conversations`,
`conversation_members`, `messages`, `inbox_heads` and `content_shares`; nothing existing is altered, so an
older process simply never touches them.

- `conversations`: one open conversation per friendship lineage (`pair_id`, `lineage`); `pair_id` is nullable
  with `on delete set null`, so a deleted friend leaves the conversation readable and closed (D-043).
  `last_sequence` and `last_change_sequence` are counters that only grow.
- `messages`: primary key `(conversation_id, sequence)`. A check allows exactly three shapes: text, a card for an
  exact `(asset_id, asset_revision)` in `content.asset_revisions`, or a tombstone with no author. A partial
  unique index on `(conversation_id, author_account_id, command_id)` makes a send idempotent.
- `inbox_heads`: one revision per member, bumped inside the friendship lock for the Talk hint.
- `content_shares`: only `token_hash` is stored (unique); `expires_at` and `revoked_at` decide availability.
- Erasure: every table is in the Social inventory (`adapters/erasure.ts`): account deletion deletes links,
  tombstones messages and closes conversations; exploration Clear keeps them all.

Apply with the new binary. 0055 (#246) runs first; 0056 only needs the earlier Social tables (0028, 0040).

0057 creates the `ops` views (#248, D-044): allowlisted columns over the owners' tables, `ops.safe_code`, and the journey
view. Views only; no data. The views over pg-boss and the read-only role's grants are not here: `migrate.js` builds them
after pg-boss has installed its schema (`infrastructure/postgres/ops-job-views.ts`).

0058 adds content threads (#243, D-046). It is additive: older processes keep working.

- `social.conversations.kind` (`direct` or `thread`, default `direct`); a thread has no friendship (`pair_id` is null).
- `social.conversation_members` gains `pending`, `invited_by_account_id` and `invited_lineage`. An invited member keeps
  access while that lineage equals the friendship's accepted lineage; both columns are null when the inviter has gone.
- `social.content_threads`: one row per thread with the exact root revision, an optional name and the starter (nulled when
  the starter's account is deleted).
- `social.message_snippets`: one row per snippet message. A check admits only the three shapes (Reel range, Scroll passage,
  Scroll block) and bounds the stored quote (600 characters) and settings (1 KiB).
- `experience.exposures_activated_assets_idx` serves the episode markers (a person's activated exposures by asset).
- Erasure: both new tables are in the Social inventory (`adapters/erasure.ts`). Deleting an account removes the person's
  membership, tombstones their messages and deletes those messages' snippet rows. Clear keeps threads and snippets.
- Apply with the new binary. 0057 runs first; 0058 needs 0056 and 0011.

0060 adds one nullable column, `next_run_not_before`, to `geography.state` and `planner.state` (#231, D-052): the
earliest time that person's next Cartographer or Planner run may start. A settled run sets it, and the next run's wake
waits for it. Nothing is backfilled or constrained, so an older process leaves it null (no wait). Apply with the new
binary; the generated database types change by the same two lines.

0065 adds `background` to `reasoning.usage_receipts` (#231, D-058): whether the role that made the attempt is a
background role (Jev, Cartographer, Planner). Admission sums background receipts apart, so those roles stop at their
share of the global and the personal daily caps. Additive with a default of false: an older writer leaves receipts
counted as asked-for, which is the old behaviour. The three roles' receipts written so far are marked in the same
migration. Apply with the new binary; the generated database types change by the same line.

0066 adds `composer.jev_assessments` (#231, D-058): one row per person with their recent Jev assessments (at most 60,
each used for 30 minutes), so a candidate judged lately is not sent to the model again. A disposable cache, never
evidence. Erased with the person's other Composer stores. Nothing is backfilled; no earlier writer exists.

0068 is Feedback (D-055): `experience.not_interested` (a short-lived routing constraint, universe-keyed; it keeps the mark it
replaced so Undo of a second tap restores it), `feedback.reports` (account-keyed reports to the safety team; a report about
a deleted account loses its pointer to the person and carries `retain_until`, 90 days after the deletion, for the
`feedback.purge-reports` job) and the `ops.feedback_reports` view.
Additive; no earlier writer. The queue `feedback.purge-reports` is registered by the migrate command with the others.

0069 is the room as a place (v3 R-1, #487, D-062, D-069, D-160, D-161): `rooms.discussions.kind` (`general`, `topic`, `today`; one `general`
per room by a partial unique index; every existing room gets an empty General, every existing discussion is a `topic`),
`rooms.members.ai_level` / `keep_out` / `notice_seen_at` (existing members get Lively in an open room and Quieter in any other, nothing
kept out, the AI notice unread) and `rooms.room_presence` (one lease row per member who has the room open, account-keyed, read
only while under a minute old). Additive with defaults; an older writer leaves `kind` as `topic` and the settings at their defaults.
Apply with the new binary; the generated database types change by the same columns and table.

0071 is residents who speak on their own (v3 R-2, #488, D-162 to D-165): a second nonpersonal reasoning root (`rooms`, enabled by the
migration; the worker's environment switch is the gate), `reasoning.usage_receipts.ambient`, `rooms.room_cast` (every room gets the
residents its old `inhabitants` array named, as Nova and Halley), `rooms.ai_requests` renamed `rooms.ai_turns` with `request_id`
renamed `turn_id` and new columns (`trigger`, `cause_message_id`, `decided_by`, `caps`) and checks that keep a refusal quiet and an
unprompted turn unique per message and trigger, `rooms.messages.trigger`, the unlogged `rooms.typing_holds` (a discussion and a
time, no account) and the `ops.room_turns` view. The rename means a process from before this migration cannot ask or answer until it
restarts; every other change is additive. `rooms.rooms.inhabitants` is no longer read and is dropped by a later migration. Apply with
the new binary; the generated database types change by the same tables, columns and view.

0072 is the review gate for library v2 Scrolls (v3 S-1e, #472, D-138): `content.assets.status` may also be `held` (an asset whose first
revision waits for an operator; every existing read already treats it as not admitted) and `content.revision_reviews` records, for each
held v2 library revision, its state (`held`, `released`, `rejected`), who decided and when, and why a rejection. Additive: old writers never
store a held revision. Apply with the new binary; the generated database types change by the table and nothing else.

0073 is the quiet sweep (v3 U-3, #467, D-104): `geography.state.next_quiet_at` (when the sweep next needs to look at a universe; a
partial index serves the sweep's query), `geography.deltas.run_id` becomes nullable (a settle that only changes activity has no
Cartographer run), and every state that has places is set due once so the first passes store each world's true time. Additive;
an older writer never touches the column. Apply with the new binary; the generated database types change by the same column.

0075 is replies and reactions in Talk (v3 T-B, #482, D-146 to D-148): `social.messages.reply_to_sequence` (the earlier message of the same conversation a
message answers; a composite foreign key keeps it inside the conversation, and a check keeps it before the message and off a tombstone) and
`social.message_reactions` (one row per person, kind and message; five kinds). Additive: the column is nullable, so older writers keep working.
Apply with the new binary; the generated database types change by the same table and column.

0076 is asks, topics and "while you were away" (v3 R-3, #489, D-167 to D-169): `rooms.ai_turns.ask_kind` and a replaced decision check (every
asked turn has a kind, and a pointed ask or a mention names its message), the one-turn-per-message index narrowed to unprompted turns and a
new one that lets a message that names a resident ask once; `rooms.discussions.tag` and `title_derived` (a topic's title is the first words of the message it began from); `rooms.messages.topic_discussion_id` and a replaced
shape check (a person's card for a topic they started); `rooms.message_useful` (one mark per member per message); two small partial indexes on `rooms.messages` (removed messages and topic cards, so a reply count is not a count over a whole discussion); `rooms.read_positions`
(where a member left off, private); `rooms.summaries` (one row per room and 12-hour window, the unique key being the one-call cap, with
the provenance columns of a model call); and the `ops.room_turns` view gains `ask_kind`. The new check requires `ask_kind` on every asked
turn, so a process from before this migration cannot ask until it restarts, as at 0071; every other change is additive. Apply with the new
binary; the generated database types change by the same columns and tables, and the worker registers the `rooms.summarise` queue.

0079 is every room's face and painted backdrops within $1 (v3 R-4, #490, D-166, D-170, D-171): `rooms.room_identity` (a kit a model proposed for a room, as closed-vocabulary JSON with its version, and the operator's decision; one proposal waits and one kit is approved at a time), `rooms.backdrop_attempts` (the ledger of every paid image attempt, in millionths of a dollar, with the charge each counts against the $1 cap), `rooms.room_backdrops` (the painted images those attempts made, each reviewed before it is served) and the `ops.room_faces` view (counts and the spent total only). No table names an account, so the erasure registry has nothing to declare. Additive: an older process neither reads nor writes the tables, and every room keeps its default face. Apply with the new binary; the generated database types change by the same tables and view. Numbered 0079 on the branch (0077 and 0078 are merged); the coordinator renumbers at merge if another migration lands first.

0080 is party places (v3 T-D, #484, D-065, D-152): `social.thread_places` (one row per member and thread: a part from 1 to 99, `on` or
`finished`, and a `date`, so nothing finer than a day can be stored; the row follows the member's membership row through a composite
foreign key) and `social.conversation_members.place_hidden` (the member's own "hide where I am" for that thread, false by default).
Additive: older writers never touch the table and the column defaults. Apply with the new binary; the generated database types change by
the same table and column. Clear deletes the places and keeps the switch; deleting the account deletes the places before the membership
rows.

0083 is Call it together (v3 T-E, #485, D-155 to D-157): `social.thread_calls` (one row per member, thread and call: the option locked and a `date`, so nothing finer than a day can be stored; the row follows the member's membership row through a composite foreign key, and the call is an exact Scroll revision and stop). `social.thread_call_reveals` (one row per thread and call that has revealed, so a reveal stays revealed for a reader no block touches; the row's existence is all it holds: no day, no person, no pick; it has a foreign key to the thread and is declared in the erasure registry as kept with the thread). Additive: older writers never touch the table. Apply with the new binary; the generated database types change by the same table. Leaving, an ended friendship, Clear and deleting the account delete the picks. Numbered 0083 on the branch; the coordinator renumbers at merge if another migration lands first.

0084 is the short answer card of a what-if branch (v3 T-F, #486, D-211): three nullable columns on `scenarios.nodes` (`answer_state`,
`answer` and `answer_settled_at`), four checks added `NOT VALID` and then validated (the table is one row per branch, and no row has an
answer yet), and a partial index of answers still being made. Additive: an older writer that inserts a node without the columns leaves
the branch with no short answer, which the card draws as the branch card it always was. Apply with the new binary; the generated
database types change by the same columns, and the worker registers the `scenarios.write-answer` queue. Numbers 0083 and 0084 belong to
other slices.

0085 is Today and the sky (v3 R-5, #491, D-174 to D-176): a Today discussion for every room (kind `today`, one per room by a partial unique index), `rooms.rituals` (a day's question or Spot the flaw for a room, as `ritual.v1` JSON, with who made it and the operator's decision), `rooms.ritual_solves` (a person's one tap on a Spot the flaw), `rooms.stars` (the room's stars: act, source, UTC day and constellation, unique per room, act and source, with no account), `rooms.constellations` and `rooms.constellation_votes` (a finished constellation, its three candidate names and the vote that names it), and `rooms.debates` and `rooms.debate_votes` (a topic tagged `debate`: two sides, a close time, the result and the votes). Additive: an older process neither reads nor writes the tables and would list Today among a room's discussions until it restarts. Apply with the new binary; the generated database types change by the same tables. Numbers 0083 and 0084 belong to other slices.

0086 is the first open of the Universe tab (v3 U-6, #470, D-114): one nullable column, `identity.accounts.universe_first_opened_at`, set by a single conditional update when the opening animation starts, so it plays once in the lifetime of the account on any device. Additive: an older process neither reads nor writes it, and the account row is deleted with the account. Apply with the new binary; the generated database types change by the same column. Numbered 0086 on the branch; the coordinator renumbers at merge if another migration lands first.

0087 is ask orders (v3 S-7, #478, D-218, D-231): a person's question about the Scroll they are reading becomes a short Scroll made for them alone, through the same made-to-order path as a thread's branch. `content.made_to_order_scrolls` accepts the mode `question` and a brief that is empty (an erasure wipes the typed words and keeps the order, so its Scroll is never read as a public one). `supply.requests` gains `ask_order_id` and `ask_asset_id` (the order made for the ask and the asset of its Scroll, which is also who may open it, with a unique index on the asset) and a request may be `requested` while it waits on an order instead of shared work. `supply.ask_orders` is the ledger the world's daily cap and the "usually" time read: an order, when it was made and when its Scroll was first seen admitted, with no person and no words. Additive: an older process neither reads nor writes the new columns or table, and only this build makes a `question` order. Apply with the new binary; the generated database types change by the same columns and table. Numbered 0087 because 0086 is the Universe's first open.

0088 is the Launch (v3 R-6, #492, D-178 to D-179, D-219 to D-224): the `launch` kind of `rooms.rituals` (an approved deck of five library calls) and the `launch_finished` act of `rooms.stars` (two checks replaced by wider ones in the same transaction, added `NOT VALID` and validated), `rooms.launches` (one Launch: its deck, the five frozen questions, when the first opens, `live` or `finished`, how many answered and whether the room earned a star; one unfinished Launch per room by a partial unique index; no account), `rooms.launch_players` and `rooms.launch_answers` (a person's place and answers, with the server's own measure of time; play results, so a Clear, leaving, removal and deletion delete them). Additive: an older process neither reads nor writes the tables and never drafts a `launch` item. Apply with the new binary; the generated database types change by the same tables. Numbered 0088 on the branch; the coordinator renumbers at merge if another migration lands first.

0089 is the quiet room's question notice (v3 R-7, #493, D-242): two columns on `rooms.discussions`, `notify_answer` (the starter of a question asked to be told when a person answers; false for every row that exists, so nothing is announced for old questions) and `answer_noticed_at` (when they noticed the answer), with a check that only a question (tag `question`) carries either, added `NOT VALID` and validated, and a partial index on a room's questions. Nothing else is stored: whether a question is still open is read from its messages, and the replay of a finished Launch adds no table because it reads the answers 0088 keeps for seven days. Additive: an older process neither reads nor writes the columns, and a question left by this build is an ordinary Question topic to it. Apply with the new binary; the generated database types change by the same columns. Numbered 0089 on the branch because 0088 is the Launch (R-6, #492, not merged when this was written); the coordinator renumbers at merge if another migration lands first.

0090 is Challenge a friend (v3 S-9, #480, D-245): one nullable column, `social.messages.challenge_stop`, that marks a content message in a direct conversation as a challenge and names the call (a Call it or the Final call) of the exact Scroll revision it is for. Each person's pick is a row of `social.thread_calls` (0083), keyed by the direct conversation, the revision and the stop, so Clear, account deletion, export and the wall around picks already cover it; the right answer is never stored. Additive: an older process neither reads nor writes the column. Apply with the new binary; the generated database types change by the same column. Numbered 0090 because 0088 is the Launch and 0089 is held for R-7 (#579); the coordinator renumbers at merge if another migration lands first.

0091 is the residents' feed and the room's memory (v3 R-8, #494, D-247 to D-249): `rooms.discussions.kind` may also be `find` (a resident's post about one library asset: it has a root and no starter, and a room has at most one per asset, by a partial unique index) and `rooms.messages` may carry `ai_kind = 'find'` and `trigger = 'feed_find'`. `rooms.ai_turns` gains the triggers `feed_find` and `memory_refresh`, the cap `feed_day`, `find_asset_id` and `find_asset_revision` (a real revision, by a foreign key), a nullable `discussion_id` (a find has one only once it is posted; a refresh never has one), a replaced decision check and message check, and two indexes (one counted find turn per asset per room; a resident's newest find turn). `rooms.room_memory` (one row per room: the words or their erasure, whether a moderator wrote them, and the window of messages a derived text read) and `rooms.memory_edits` (the audit of a moderator's replacement or clearing, with the SHA-256 of the words) are new. Additive: the widened checks only admit new values, and an older process neither writes nor reads the new rows, though it would list a find among a room's discussions until it restarts. The worker registers the `rooms.feed-heartbeat` queue; the generated database types change by the same columns and tables. Numbered 0091 on the branch (0089 and 0090 are in review); the coordinator renumbers at merge if another migration lands first.

0092 is the support check for ask orders (v3 S-7b, #580, D-250 to D-252): one column, `supply.ask_orders.support_checked` (not null, default false), set on every order made under the support check, so the "usually" time (`typicalSeconds`) counts only checked orders. Existing rows read false. Additive, with a short lock timeout.

0093 is Quick answer (v3 S-9b, #480, D-086, D-253 to D-255): `supply.quick_answers` (a person's answer: the Scroll revision and stop, the words they selected and the question they typed only while it waits, then the question the card shows and the answer; kept a day, `expires_at`, and purged by `supply.purge-quick-answers`; erased by Clear and account deletion), `supply.quick_answer_ledger` (an ID and a time, no person and no words: the world's day cap reads it, so erasure cannot reset it) and one nullable column on `feedback.reports`, `quick_answer`, that keeps the words of the Quick answer a content error is about (checked to belong to a content error, added `NOT VALID` and validated). Additive: an older process neither reads nor writes the tables or the column. Apply with the new binary; the generated database types change by the same tables and column. Numbered 0093 because 0092 is the support check (S-7b) and R-10 takes the next number after it; the coordinator renumbers at merge if another migration lands first.

0094 is Watch together in rooms (v3 R-10, #496, D-256 to D-258): `rooms.watch_sessions` (a Reel a member started for the room: the asset and revision, its title and length, who started it, the shared start time and when it stopped; at most one live session per room, by a partial unique index) and `rooms.watch_viewers` (the session and the account of each person who joined, nothing else). No column holds a playback position, a pause or a time of a person's own: each device works out its place from the shared start time. Clear, leaving, removal and account deletion remove a person's viewer rows and null `started_by`. New tables only, with a short lock timeout.

0095 is scouts (v3 R-9, #495, D-259 to D-261): `rooms.scouts` (one per member per room: the topics they chose, daily or weekly, paused, and a moderator's stop), `rooms.messages.author_kind` may also be `agent` (a scout's note, with `agent_owner_account_id` naming the member who sent it and no account, command or resident of its own, and `trigger = 'scout_find'`), and `rooms.ai_turns` may also be a `scout_find` turn (no resident: `inhabitant` is null, the asker link names the owner, and the cap that refused it may be `scout_day`). The unique index that holds an asset to one find per room now covers scouts' finds too. Every change only widens a check or adds a nullable column, so an older process keeps working; it neither writes nor reads a scout.

0096 is the recording generation of Supply's personal runs (v3, #586, D-264): `reasoning_personal_recording_proof_shape` is replaced (still `NOT VALID`) to let the owner `supply` stamp a run with the four steps `ask-scope`, `ask-library`, `quick-answer` and `quick-answer-support`, and `supply.quick_answers` gains `recording_generation` (odd, from 1, default 1 for rows asked before it). No data is rewritten.

0097 is the recording generation of the other four personal paths (v3, #595, D-270): `reasoning_personal_recording_proof_shape` is replaced again (still `NOT VALID`) to let `supply` stamp a free-text match (`match-request`), `scenarios` the planner's and the writer's steps (`suggest`, `answer`), `rooms` an AI inhabitant's answer to a member's ask (`inhabitant-contribution`) and `composer` Jev's assessment (`jev-assessment`). No column is added and no data is rewritten.

0098 is people's posts and votes in the room's Feed (v3 R-8b, #598, D-271 to D-274): `rooms.discussions` gains `source_url` (the plain address a member's post cites in place of a library asset; at most 500 characters, http or https, one per room by a partial unique index) and `person_post` (a member wrote this find; it stays true after their account is gone so the room keeps the place), the check on a find is rewritten so a find is either a resident's or scout's (a root and no starter) or a member's (one root or one source, never both; neither only after the account was deleted), and `rooms.post_votes` (one row per member per post: the discussion, the account and when; the Feed counts rows and never lists them) is new. The changes are added `NOT VALID` and validated, and the new column has a constant default, so the lock is short. Additive: an older process neither writes nor reads a member's post and would list one among a room's discussions until it restarts. Apply with the new binary; the generated database types change by the same columns and table. Numbered 0098 after 0097 (the recording of the other personal paths, #595).

0099 is a resident's introduction (v3 R-8b, #598, D-275): `rooms.discussions` gains `intro_inhabitant` (the resident an introduction is for; null for every other discussion), the kind check also admits `intro`, a check says an introduction has a resident and no asset, source, tag or person's post, and a partial unique index holds one introduction per resident per room. The changes are added `NOT VALID` and validated, and the column is new and null for every row, so the lock is short. Additive: an older process neither writes nor reads an introduction and would list one among a room's discussions until it restarts. Apply with the new binary; the generated database types change by the same column. Numbered 0099 after 0098 (members' posts and votes, #601).

0100 is the mark on exposures made while recording was paused (v3, #609, D-284): `experience.exposures.made_while_paused` (default false). An exposure written, or activated, while recording is paused is marked; it still serves its item, and the export's encounter list, the "continue" prompt and the thread and branch "opened" marks leave it out. The migration marks the exposures an offer's activation made when its command remembered no recording generation. No other row is rewritten.

0101 is how a resident's answer came out (v3, #620, D-301): `rooms.ai_turns.answer_support` (JSON, at most 1,024 bytes, null for every turn before it and for a turn that made no answer). It names the library passages the answer cited (asset, revision and stop IDs, never a word), whether the first draft or the one rewrite cleared the support check, or that the library did not cover the question; it is written when the turn is settled or a checked answer is held back for someone typing. No other row is rewritten. Additive: an older process neither writes nor reads it. Apply with the new binary; the generated database types change by the same column.


0105 widens the room turn and message trigger checks for `conversation_starter` (D-396). It changes no columns or
existing rows. Rooms owns the behavior: a human greeting in a quiet General enters the existing router, caps,
worker, support checks and ledger. The room lock serialises the rolling cooldown and the existing cause/trigger
unique index deduplicates jobs. Disable residents to stop new starters; clients predating the trigger need an update.

0106 adds `conversation` to the existing room message AI-kind check (D-398, #668/#688). It holds only a code-authored
social reply selected by an asked writer; factual kinds retain their citation/support pipeline. No columns,
queues, ledger or retention change. Clients predating the additive kind must reload. Rooms owns the invariant.

0122 is the map at scale (D-417, #674 slice 4.3). It adds `scenes.systems` (the sky: one row per system), a
`layout` column on `scenes.objects` (every existing row is `canonical-lattice.v1`; `slot` becomes nullable and unique
only within its layout), four indexes on `scenes.objects`/`scenes.chunks` (two of them the unique indexes that replace the old slot
constraint) and four read indexes on Geography's places and relations, and `scenes.adopt_legacy_layout(universe, epoch)`, which the migration runs for every world that exists:
it gives the world its sky rows and the new state shape (no manifest, no route list), and moves no slot, anchor,
seed, family or chunk. `scenes.manifests` is no longer written.

Stop the old workers first. An old `scenes.project` consumer is not adopted again: it writes the whole-map state with
a scene revision that has gone back, `scenes.guard_state` refuses the write, and its job dead-letters. Stop the
`scenes.project` consumers before migrating. Deploy the new worker and API with the migration, not after it.

Locks and time. The migration runs under `lock_timeout` 5 s and `statement_timeout` 60 s, in one transaction. Each
statement takes these locks:

- `alter table scenes.objects add column layout ... default`, `drop not null`, the two `drop constraint` and the two
  `add constraint` checks on `scenes.objects` and `scenes.state` take ACCESS EXCLUSIVE. The column has a constant
  default, so it does not rewrite the table. The new checks scan each table once.
- `create index` on `scenes.objects` (3, two of them unique), `scenes.chunks` (1), `geography.objects` (2) and
  `geography.relations` (2) are not concurrent. Each takes SHARE: reads go on, writes to that table wait until the
  index is built.
- `create table scenes.systems` has foreign keys, so it takes SHARE ROW EXCLUSIVE on `identity.universes` and
  `scenes.objects` for a moment.
- `select scenes.adopt_legacy_layout(...)` runs once for every `scenes.state` row. Each call locks its state row,
  inserts that world's `scenes.systems` rows and rewrites its state payload. All of it runs inside the 60 s budget.

All of this is short on today's sizes. A statement that cannot get its lock in 5 s, or runs past 60 s, fails and the
whole migration rolls back with nothing changed.

Before production, run one query on the production database and read the numbers:

```sql
select
  (select count(*) from scenes.state) as worlds,
  (select count(*) from scenes.objects) as scene_objects,
  (select count(*) from scenes.chunks) as scene_chunks,
  (select count(*) from geography.objects) as geography_objects,
  (select count(*) from geography.relations) as geography_relations,
  (select coalesce(max(n), 0) from (select count(*) as n from scenes.objects group by universe_id, privacy_epoch) w)
    as most_objects_in_one_world;
```

Rule of thumb. If any of those tables has hundreds of thousands of rows, or one world has more than a few thousand
objects, take the API and the workers down for the migration. Otherwise migrate with them up, after the old
`scenes.project` consumers are stopped.

0125 changes three guard functions and adds one helper, `content.old_scroll_cleanup_allows(asset, revision)` (#791, D-437). The guards on
`content.coverage_revisions`, `content.coverage_heads` and `content.release_risk_raises` refused every update and delete (0022, 0115); they
now let a **delete** through only when the transaction set `knowscroll.old_scroll_cleanup` to `v1` (`set_config(..., true)`, the pattern of
`knowscroll.region_activation_v1` in 0037) and the row's revision is a `scroll-document.v1` or `scroll-document.v2` revision in
`content.asset_revisions`. Every other delete, and every update, is refused exactly as before. The triggers are not touched; no table,
column or index changes. Additive for older processes: they never set the setting, so the guards refuse for them as before. Only
`content cleanup-old-scrolls` in the worker release set it (worlds `local`, `ci` and `dev`); that command is gone (D-536), so nothing does now.

0126 widens `content.scroll_production_runs.scroll_production_runs_take_check` from `take between 1 and 3` to `take between 1 and 6` (#800, D-439).
A take refused with `asset_conflict` on an asset that is not withdrawn no longer counts toward a recipe's three takes but keeps its number (the
number is part of the job's identity and is never reused), so a recipe has room for three counted takes and up to three refused ones. The new
constraint is `NOT VALID` and only widens the range, so no row is scanned or rewritten. Additive for older processes, which write only takes 1 to
3 and count every take. The code (`MAX_TAKES_PER_RECIPE` = 3 counted, `MAX_TAKE_NUMBER` = 6) bounds paid production on both sides.

0127 adds `content.system_closeness` (#871): how close two catalogue systems are, `score` 0 to 1 with three decimals, one row per pair
(`system_a` sorts before `system_b`), with the release that introduced it, seeded with the fifteen pairs of release 1's six stars. Set once:
triggers refuse an update or a delete and an insert at or below the release the pointer names (the catalogue's own functions from 0117), and a
third refuses a pair that is not of two systems. The scores are outside the release digest. Additive for older processes, which never read it.

0128 adds `geography.place_groups` and `geography.group_members` (#871, D-446): a person's superclusters and clusters, and each grouped
star's cluster. Personal, erased with the universe and on Clear, before the places they name. Set once: a membership is never updated, and a
group's key, level, supercluster and order are never changed (triggers); only its name and `name_source` may change, when the group gains a star.
Additive for older processes, which never read them; a star an older process forms is grouped by the next run of this release.

0136 adds `content.concept_node_revisions.question` (#976, D-490): the question of a system or a topic, which a galaxy's black hole shows, a nullable
text of 8 to 120 characters that ends in "?" (a check, added `NOT VALID` and validated in the same step; every existing row is null). Only a system or a topic has one:
the table cannot see a node's kind, so the release planner refuses a question on a facet. A new question is a new revision made by a release; the immutability trigger
of 0117 still refuses any rewrite of an old one. The question is outside the release digest. Additive for older processes, which never name the column: their
inserts leave it null and they read the catalogue as before. Tests: `tests/integration/modules/catalogue-release.test.ts`.

0137 adds `geography.galaxies` (#975, D-492): a subject that became a galaxy for one person, one row per person per subject (`universe_id`,
`system_id`), with `formed_at`, the Geography `revision` it was written in, `rule_version`, `planets_required` and `planets_at_formation`. Personal,
erased with the universe and on Clear, before the places it names. Written once in a Cartographer run's apply transaction and never updated (a trigger
refuses every update); only erasure deletes it. It also adds the nullable `galaxy_planets` (0 to 12) to `content.concept_node_revisions`, a system's override
of the planets a person must form for a galaxy, with a trigger that refuses it on a topic or a facet. Additive for older processes, which neither read nor
write either; a person who qualified under an older process is promoted by their next structural delta of this release (a delta that only sets activity never writes a galaxy). While a galaxy row exists, the foreign key to `geography.objects` blocks an older process's erasure or Clear of the places: it fails closed and the job retries, as with 0128, until this release's erasure (which deletes galaxies first) runs.

0138 adds `scenes.galaxy_moments` (#982, D-493): the mark of the moment a subject becomes a galaxy, one row per person per galaxy (`universe_id`,
`system_id`, a foreign key to `geography.galaxies`), created by the first claim. It holds the claim (`claim_id`, `device_token`, `claimed_at`,
`claim_expires_at` 30 seconds later) and, once finished, `disposition` (`shown` or `skipped`) with `finished_at`. Nothing lapses. A trigger refuses
every change to a finished row, a change of the key, and a takeover of a claim that has not run out. Personal, erased with the universe and on Clear,
by Scenes, which erases before Geography so the foreign key never blocks Geography's own erasure. Additive for older processes, which neither read nor
write it; while a row exists the foreign key blocks an older process's erasure of the galaxies: it fails closed and the job retries until this release's
erasure runs.

0139 deletes the room features Rooms v6 removed (#959, D-488). It deletes their rows first (the `today` and `intro` discussions and everything on them,
the finds a scout posted, the scout, Spot the flaw and Launch stars with the constellations they no longer fill, a moderator's memory text, and every
kit that was not the approved one), erases the summaries and the room memory that read a deleted message, then drops `ops.room_faces` and eleven tables
(`activities`, `poll_votes`, `rituals`, `ritual_solves`, `launches`, `launch_players`, `launch_answers`, `scouts`, `backdrop_attempts`, `room_backdrops`,
`memory_edits`) and the columns `members.flair_choice`, `messages.agent_owner_account_id`, `discussions.intro_inhabitant`, `rooms.inhabitants`, the
three review columns of `room_identity` (a room's kit is now its highest revision) and `room_memory.edited_by_account_id` and `edited_at`. The CHECKs
that listed a removed value (`discussions.kind`, `stars.act`, the message author and trigger sets, the turn trigger and cap sets, `room_memory.source`)
are replaced by narrower ones, `NOT VALID` then validated. Not backward compatible by design: apply it with the binary that no longer writes these.

0140 adds replies, reactions and mentions to room messages (#960, D-489). `rooms.messages.reply_to_sequence` points at a message of the same
discussion through a composite foreign key, comes after its original and is set only on a person's message with an author (each check `NOT VALID`,
then validated). `rooms.message_reactions` holds one row per person, kind and message, with Talk's five kinds. `rooms.message_mentions` holds the
mentions of a message as the server checked them (a person by account or a resident by name, with the offset and length in the text). Both new
tables are declared for erasure. Additive for older processes, which never write them.

0141 adds `rooms.discussion_reads` (#961, D-499): one read mark per member and discussion, moved only forward when the member is shown that
channel, which decides a channel list row's "new" dot. A new table, declared for erasure (kept by a Clear, deleted with the account and when the
member leaves or is removed). Additive for older processes, which never write it.
0142 adds in-app notices and a room's notification setting (#962). `notices.notices` (a new schema and table) holds one row for each notice left for a
person: its kind (`mention`, `match_invite`, `member_joined`), the room (a plain ID), for a mention the discussion and message number, the actor (an account or
a resident's ID), and the times it came and was read. It holds no message text. Indexed by (account, read time, created time) and by actor. `rooms.members.notify`
(`all`, `mentions` by default, `off`) is the member's own setting. Additive: older processes read and write neither. Account-keyed; a Clear keeps both; account
deletion deletes the person's notices and every notice whose actor is that account.

0143 gives a room a kind and lets people make private rooms (#963). `rooms.rooms.kind` (`engine`, `private`, `library`) is the room's rule set; the six public rooms
become `library`, so they behave as before, and every rule the code read from `join_rule` it now reads from the kind (the column stays until PR 9, #967, drops it).
`maker_account_id` names the person who looks after a private room (a CHECK ties it to the kind; a deleted room may have none), `invites_open` says whether any
member may invite, `topic_kind` and `topic_id` are null for a private room (a CHECK ties them to the kind), and `status` gains `deleted`, which hides a room from
everyone. The checks are added `NOT VALID` and validated. Account deletion passes the maker's role to the member who joined earliest, or deletes the room when nobody
is left. Run it with the new binary: the previous one reads the topic as always present.

0144 adds invite links for private rooms and drops the stored join rule (#963). `rooms.invite_links` holds one row for each link a member made: the SHA-256 of its secret (`ksri_` and 43 characters, shown once when it is made), the room, the member who made it, when it was made, when it expires (`KS_ROOMS_INVITE_LINK_DAYS`, seven by default, decided at read time) and when it was revoked. A partial unique index allows one active link for each member in a room, so a member making a new link revokes their own old one first and leaves other members' links alone. A link's maker is the person a new member's friend request goes to; account deletion deletes the person's links and a Clear keeps them. `rooms.rooms.join_rule` is not dropped yet, only allowed to be null: nothing has read it since 0143 and the code no longer writes it, but a binary of the previous release that is still running during a deploy inserts it, and a dropped column would fail that insert. PR 9 (#967) drops it. `rooms.rooms.deleted_at` (nullable) records when a room was deleted, and the partial index `rooms_deleted_by_age` on `(coalesce(deleted_at, created_at), room_id) where status = 'deleted'` serves the sweep of deleted rooms, which hands over the longest-deleted first. Additive: the previous binary still inserts a join rule and does not know `deleted_at`. Run it with the new binary, as for 0143.

0145 writes a room's residents per room, on four roles (#964, Rooms v6 PR 6). `rooms.room_cast` becomes one row per resident: `resident_id` (`r1` to `r3`, stable inside the room), `role` (`explainer`, `skeptic`, `storyteller`, `connector`; one of each at most), `name` (2 to 16 characters, unique in the room whatever its case), `voice`, one to four `interests`, a `colour` word, who wrote it (`library`, `operator`, `room_writer`) and when. The six library rooms keep Nova (`r1`, Explainer) and Halley (`r2`, Skeptic), written by the library. Every stored value that named a role now names the ID: `rooms.messages.inhabitant` and `rooms.ai_turns.inhabitant` are renamed `resident_id` and rewritten (`explainer` to `r1`, `skeptic` to `r2`; the two-value checks are replaced by an ID check), `ops.room_turns` shows `resident_id`, and `message_mentions.resident`, `notices.actor_resident` and `summaries.resident` are rewritten the same way. Not additive: the previous binary reads `inhabitant` and writes the role words the new checks refuse, so stop its processes, run the migration with the new binary and start it, as for 0071.

0146 lets residents wake only while someone is here, hold short scenes and spend a growing allowance (#964, Rooms v6 PR 6). `rooms.ai_turns` gains the triggers `scene` (one line of a scene) and `room_opened` (an engine room's welcome), `scene_id`, `scene_line` and `scene_plan` (the planned lines, kept on the first line until the scene ends; every later line is a row written when it is posted), `dropped` (`nobody_here_at_post`, `human_spoke` or `typing_hold`: why a paid turn was not posted or a scene stopped) and the cap word `allowance`; `rooms.messages.trigger` takes the two new triggers; `ops.room_turns` shows `dropped`. `rooms.room_presence_time` adds up, by UTC day, how long people have had each room open (the allowance's person-hours; no account), and `rooms.residents_rest` holds the UTC days on which the room reasoning scope ran out of budget. Additive for the previous binary; its 40-a-day cap is not enforced while the new binary runs.

0147 adds `rooms.ai_turns.scene_reserved` (#964, D-496): on a scene's first row, the lines it has planned but not yet said, counted against the room's allowance and its hourly ceiling until they are said or the scene stops, so a find decided while a scene runs cannot overspend. A plain count, zero on every other row. Additive.
0148 adds the matchmaker's three stores (#965, Rooms v6 PR 7). `matchmaker.opt_ins` holds, for each universe that has said anything about matching, whether the person wants to be matched into engine rooms (`enabled`, off until they say so), whether they are told when they are (`notify_match`, on by default) and when what matching reads of them is next refreshed. `matchmaker.inputs` is a disposable copy of the library topics of their factual planets and the library systems of their factual stars, refreshed from their own Geography inside their own scope while their reading is recorded; only the nightly match reads it. `matchmaker.invites` holds the invitations a written room sends (the room as a plain ID, the person, when it lapses, their answer). All three are keyed by `universe_id`, so a Clear and an account deletion delete them. Additive: the previous binary neither reads nor writes them. D-498.
0149 gives an engine room its life (#965, Rooms v6 PR 7). `rooms.rooms.status` takes `forming` (written and invited, fewer than two yeses, invisible to everyone) and `resting` (an open room nobody has written in for 21 days: read-only until a member writes), both only for an engine room (a CHECK); `rooms.rooms` gains `opened_at` and `rested_at`, which the quiet days and the 60 days are counted from. `matchmaker.invites` gains the room's `topic_kind`/`topic_id` (so a waiting invitation holds a place on that topic) and `joined_at` (when a yes became a membership). A partial index (`rooms_engine_lifecycle`) serves the settle. Additive; run with the new binary, as for 0143, because the previous binary reads `status` through a closed list. D-498.
0150 gives an engine room the number it was made for (#965, Rooms v6 PR 7). `rooms.rooms` gains the nullable `made_for` (1 to 20): how many readers the matchmaker asked in when it wrote the room, set once, so a member reads "Room opened · made for 5 readers" every time they open it. Additive; the previous binary ignores it. D-498.
0151 makes matching remember (#965, Rooms v6 PR 7, review fixes). `matchmaker.avoided_topics` holds, for each universe, the library topics matching must not use for the person: a topic they left or were removed from (never lifts) and a topic they answered "Not now" to (lifts after `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS`, thirty), so "never matched again on a topic you left" no longer ends when the room is purged. `matchmaker.opt_ins` gains `last_considered_at` and a partial index on it, so the nightly pool, which reads at most 5,000 people, takes those considered longest ago first and everyone is considered over successive nights. Keyed by `universe_id`, so a Clear and an account deletion delete the rows; additive. D-498.

0152 adds the Reel queue (#966, Rooms v6 PR 8, D-500). `rooms.reel_requests` holds one row for each ask for a Reel that needs cutroom-v2: the room, discussion and message it was asked under, `account_id` (null once the account is deleted), the library Scroll and revision (foreign key to `content.asset_revisions`), `recipe_key`, `state` (`queued`, `making`, `ready`, `failed`, `refused`), `joined`, `engine_ran` (a failure after cutroom-v2 finished its job: it was paid for and counts against the limits), `attempt_id`, the Reel once made (foreign key to `content.asset_revisions`), `failure_code`, the UTC `day` the three daily limits count by, and the times; checks tie `ready` to a Reel and `failure_code` to a closed state, and the room, discussion and message are null together only for a request whose room was purged while its attempt was open. Indexed for the live rows by creation, the limits by person, room and day, a recipe that failed after the engine ran, and a message's own requests. `rooms.messages` gains the author kind `system`, `reel_card` (`ready`, `failed` or `failed_after_run`) and `reel_asked_by`, and its author-kind and shape checks are rebuilt around them (each added `not valid` and then validated, `lock_timeout` 5 s); a partial index finds a Reel card in a discussion so none is posted twice. Not additive for a binary of the previous release: it reads a `system` message as an author it does not know, so run the migration with the new binary and start it together with the API, as for 0139 and 0145; no `system` message exists until the first Reel is asked for. Erasure: account deletion deletes the requests that never reached the engine and clears the account from the rest and from `reel_asked_by`; a Clear keeps them; a room's purge deletes them before its messages, except a request whose attempt is open, which only loses its room. D-500.

0153 deletes the six public rooms and drops the stored join rule (#967, Rooms v6 PR 9, D-501). It deletes the rooms of kind `library` and every row that belongs to them, in the order the purge job of a deleted room uses: Reel requests (one whose attempt is still open keeps its row without the room), the topics' links to messages, reactions, mentions, Useful marks, snippets, votes, read marks, debates and typing holds, the room's memory and AI turns, messages, discussions, the sky, summaries, read positions, presence, cast, look, Watch together, members, invitations, invite links, the receipts of the room's commands, and the notices that name the room. It then drops `rooms.rooms.join_rule` and narrows the checks: the kind to `engine` and `private`, the status without `paused`, a member's role to `member`, and `rooms.room_cast.written_by` to `operator` and `room_writer`. A `moderator` or a `paused` room outside the public rooms is first made a `member` or `open`; none is expected. Each narrowed check is added `not valid` and then validated, `lock_timeout` 5 s. `feedback.reports` keeps its `room_id` (the safety team's record). Not backward compatible by design: the previous binary still seeds and moderates a library room and writes the dropped column, so run the migration with the new binary and start it together with the API, as for 0139 and 0145. The rows are deleted for good, so a verified backup comes first on live, and on dev it runs only after the owner's "go" on the dry run posted on #958. D-501.

0154 adds the typing switch (#1033, Talk v-3 PR 6, D-507). `social.visibility_settings` gains `share_typing` (on by default) and `typing_revision` (its own counter, from 1): whether the other person of a direct conversation may see that this person is writing. A person who had already turned SEEN off starts with typing off too. Only the switch is stored, never that somebody types. Additive; the previous binary ignores it. Somebody who turns SEEN off through a process of the version before, after this migration ran, keeps typing on.

0155 adds inviting a friend into a thread that has already started (#1041, Talk v-3 PR 9, D-510). `social.conversation_members` gains `invited_at` and `invited_after_sequence`: when a friend was invited, and the thread's newest message then, for the line "Ravi invited Kenji" and for the day and the order of their invitation. Both are empty for everybody who was there from the start and for direct conversations; a check keeps them together. Nothing is backfilled. It is additive: an older process leaves both empty and reads neither.

0157 adds feature control (#1132, D-522). The schema `access` holds groups, who is in them, who each feature goes to, and a history that only grows. The five features of today start with everybody, so nothing changes for anybody. Additive; an older process ignores it.

0161 adds the picture a public link shows in other apps (#1130, D-533). `content.share_pictures` holds one JPEG for each made revision. Additive; a revision without a row has a link page without a picture.
