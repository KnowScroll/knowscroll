# Messages: the rules Talk and rooms share

Talk (`social`) and idea rooms (`rooms`) both let people reply to a message, react to it, mention others and share
snippets, and both show a root's episodes. What is the same in both lives here once. This module has no tables, no
adapters and no Nest providers. Each module passes in its own reads and a store over its own tables, and keeps its own
use cases, locks and views.

It takes types from Content's public surface and loads none of it at run time, so `social` and `rooms` can use these
rules without loading production code.

Start at [public.ts](public.ts).

## What it holds

| Rule                      | File                                                         | What it decides                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reply target              | [replies.ts](application/replies.ts)                         | A reply must point at an available message of the same conversation or discussion. Anything else is `unavailable`, never a hint about other scopes. |
| Reaction plan             | [reactions.ts](application/reactions.ts)                     | Whether a reaction changes anything. A repeat (retry, double tap, second device) changes nothing, so it is idempotent by state. A made-up emoji and a 21st kind on one message are refused ([reaction-kind.ts](application/reaction-kind.ts), D-516). |
| Reactions and quotes read | [extras.ts](application/extras.ts)                           | Groups a page's reactions by kind (the order of `compareReactionKinds`; emoji only when the read asks with `emojiReactions`), marks the reader's own, and quotes each reply's original: its first 120 UTF-16 units, never splitting a character ([quote.ts](domain/quote.ts)), because the wire schemas count units.      |
| Mentions                  | [mentions.ts](domain/mentions.ts)                            | Finds `@tokens` at a word start, skips `@everyone` and `@here`, and resolves them against a roster: a person handle first, then a resident name. Keeps the first 10. |
| Snippet rows | [snippet-row.ts](snippet-row.ts) | A stored snippet row read back as Content's anchor. A row that breaks the schema reads as none. |
| Snippet audience | [snippet-audience.ts](application/snippet-audience.ts) | Checking or opening a snippet asks Content's audience check first; a Scroll the caller may not reach is `unavailable`. |
| Opened anchor | [opened-anchor.ts](application/opened-anchor.ts) | The banner of an opened snippet shows the words stored when it was sent. |
| Episodes | [sequence-episodes.ts](application/sequence-episodes.ts) | The declared series of a root by part, or the root alone, with the caller's own `visited`. |
| Content key | [content-key.ts](domain/content-key.ts) | `<assetId>:<revision>`, the lookup key of a page's cards. |

`scopeId` is the conversation ID for Talk and the discussion ID for rooms.

## Mentions

- An `@` starts a mention only at a word start, so `a@nova.example` names no one.
- A person is named by their handle, a resident by its name. Both match whole and in any case.
- A handle may contain dots, so `@Vega.thanks` reads as one token. A token that names no one is tried again without its last
  `.part`, repeatedly. The mention then covers only the part that matched (`@Vega`), and `@asha.rao.` still names `asha.rao`.
- Anything not in the roster stays plain text.
- `namesToResolve` lists every name a token may match, so a store can look up only those handles; `withoutMentions`
  blanks the mentions of a text (rooms uses it to tell social words from a question).
- Offsets are UTF-16 code units into the stored text, the same units JavaScript string indices use.

## How a module uses it

The module implements the ports in [ports.ts](application/ports.ts) over its tables, then calls the rules with its own
lock and reader. Social does this in `social/application/reactions.ts` and `message-extras.ts`; rooms does it in
`rooms/application/discussion-commands.ts` (reply, react, mentions) and `room-extras.ts` (reactions and quotes of a page).

Run the rules' tests from the repository root with
`pnpm --filter @knowscroll/backend exec vitest run src/modules/messages`.
