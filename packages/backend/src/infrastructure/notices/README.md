# infrastructure/notices

Disposable live hints (blueprint §4 "Socket.IO and durable conversation delivery").

| Operation | Purpose |
|---|---|
| `notifyScopeChanged(scope, { revision, eventId })` | `pg_notify('ks_scope_changed', {v, scope, revision, eventId})` inside the scope's transaction. PostgreSQL delivers it only after commit; a rollback drops it. No private content. |
| `notifyInboxChanged(trx, { universeId, revision, eventId })` | The same channel with scope `{ kind: 'inbox', id: <universeId> }`: Talk's hint. Social calls it in the transaction that commits a message, read mark or leave, once per member. `revision` is that member's `social.inbox_heads.revision`. The client answers it with a `conversations/changes` read, so a lost hint costs a delay, never a message. The in-app notices of Rooms v6 (`modules/notices`) use it too, through Social's `TELL_INBOXES`: a mention left for a member, and a read that clears their badge on their other devices, bump the same revision; the client then reads its notices. *Implemented.* |
| `notifyRoomChanged(trx, { roomId, revision, eventId })` | The same channel with scope `{ kind: 'room', id: <roomId> }`: Rooms' hint that a message was sent or who has the room open changed. The revision is the commit time in milliseconds. Only current members of the room are sent it (the gateway checks membership on subscribe and on every relayed hint). It names no person and no content. *Implemented.* |
| `revokeAccountSockets(db, accountId)` | `pg_notify('ks_access_revoked', {v, accountId})`: every API process whose relay is listening disconnects that account's sockets. S1.3 identity calls it in the transaction that signs out, revokes a session or advances the privacy epoch. The notice is disposable; see below for what covers a lost one. |
| `notifyFriendTyping(trx, { universeId, conversationId })` | `pg_notify('ks_friend_typing', {v, universeId, conversationId})`: somebody is writing in a direct conversation to the owner of that universe (D-507). It does not say who, is stored nowhere, and is worth nothing a few seconds later, so a lost one is not made up for. Social's `TELL_TYPING` queues it once it knows the other person may be told. |
| `notifyFeaturesChanged(trx)` | `pg_notify('ks_features_changed', {v})`: feature control was saved (D-522). Every API process forgets the answers it keeps and tells the sockets whose answer changed. A process that missed it asks for itself within five seconds. |
| `ScopeNoticeRelay` | One dedicated LISTEN connection per API process (outside the pool) on the four channels. Validates each payload and hands it to the sink that `start(sink)` was given (the gateway itself). On any loss (error, end, a heartbeat that fails or does not answer within `heartbeatTimeoutMs`) it keeps retrying with capped exponential backoff for as long as the outage lasts, re-issues LISTEN and calls `onResync('reconnected')`, because notices sent while it was away are gone. Notices arriving on a new connection are held until `onResync` has run. `state` (`listening`/`reconnecting`) is reported by `/health`. A sink that throws is logged (`relay.sink_failed`) and never disturbs the connection. |

A hint is never the only copy of anything: clients refetch through authorised HTTP reads after
`scope_changed`, after `scope_resync`, on reconnect and on foreground. The API starts the relay
before accepting connections, so no hint is lost between a subscription and LISTEN. CI proves the
relay through a connection kill and through an outage in which the database refuses all
connections for longer than the reconnect delay.

Lost revocations: when the relay reconnects, the API gateway forgets every cached authorisation
and closes every socket before it relays anything again; clients reconnect and authenticate
again, which validates their session. Every subscribe and every relayed hint (≤ 30 s cache) also
rechecks session validity and scope access. A revocation is therefore never skipped for good,
only delayed until the next reconnect, subscribe or re-authorisation (tested in
`release/spike-journey.test.ts` with a notice sent while the relay was down).

## Focused checks

The database/process behavior is exercised through the integration fixtures. Use the [integration suite](../../../../../tests/integration/README.md)
for real PostgreSQL and installed-process checks on disposable data. Fixture results do not
verify a deployed database, host configuration or live account journey.
