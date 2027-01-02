# Sharing & visibility (F02; #241, D-047)

The page where a person decides what friends may see, in Privacy & history (`/account/privacy/visibility`,
registered through `features/privacy/privacy-extensions.ts`, a card on desktops). Status marks: implemented
with component tests over a labelled in-memory server; not runtime-verified on dev.

| Control                                              | What it does                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visitors: Nobody, Friends I choose, All friends      | Who may visit the universe. Choosing friends lists the person's friends to tick. Nobody ticked is saved as nobody and the radio stays where the person put it                                                                                                                                  |
| One switch for each system                           | Whether visitors see that system and the names of its planets. Regions are never shared                                                                                                                                                                                                        |
| Activity status: Online, Recently active, Don't show | Whether friends see "Online" or "Recently active". It is its own command with its own revision, and never says what anyone is watching                                                                                                                                                         |
| In direct chats: Seen | On by default (D-066, D-150). On: people you talk with see Seen once you've read their message, and you see theirs. Off: neither, and what you read while it is off stays unseen even if you turn it on later. Its own command and revision; direct conversations only, never threads or rooms |
| In direct chats: Show when I'm typing | On by default, off for somebody who had turned Seen off before it existed (D-507). On: people you talk with see dots while you write, and you see theirs. Off: neither. Its own command and revision; direct conversations only |

Everything about visits starts off (Seen and typing start on). Each change is one command (`createVisibilitySession`, client-core), shows Saving, Saved
or "Couldn't save" with Retry, and applies to every later visit at once. The page says that what a friend already
saw cannot be taken back. A page that changed on another device is replaced by what the server holds rather than
overwritten.

Without the Universe (feature control, D-522) the visitors go, unless the stored choice lets anyone in: then it stays, in words
that name no universe, until the page is left with "Nobody". Nobody can visit meanwhile, but the choice counts again when the
Universe returns. `stored-matching.tsx` does the same for a yes to Matching without Rooms, because the server goes on noting what
the person reads for it; it can only be ended there, and the server refuses a new yes without Rooms. Both routes are always on.

`choice-rows.tsx` holds the radio rows (the chosen one tinted and edged in cobalt), the switch rows (plain list rows with a switch) and the one-pill choice for Activity status (all announced as radio or switch). Not built: "Preview
what Ravi sees" (needs a server read that answers with the visitor view of the owner's own published copy).

## Follow the request and check it

This feature uses the active account scope's client-core controller; the matching backend owner
checks the actual authority. Start with the [feature map](../README.md), then follow the screen's
session hook into [client-core](../../../../packages/client-core/README.md). A component fixture's
authored answer is not evidence that a live backend returned it.

From the repository root, run
`pnpm --filter @knowscroll/client exec jest --ci --runInBand features/visibility`.
The app's hosted web smoke adds real browser/export checks. Keep privacy and failure assertions
intact; passing these checks does not establish a new dev or native-device acceptance.
