# Encounter

The Reel or Scroll in front of the person in Explore: opening an offer, moving on, Back, Keep and the actions on it.
There is one session per account scope. A screen that unmounts parks it; only the end of the scope disposes it.

`encounter-session.ts` builds the session: screens call the object it returns and read the state it publishes. The app
gets that object through [use-encounter-session.ts](use-encounter-session.ts). This is not the only way into the folder:
the explore, reel, rooms, saved, scroll and threads features import `readResume` or `writeResume` directly from
`encounter-history.ts`. Each file beside the session owns one part and never writes the session's state itself:

| File | Owns |
| --- | --- |
| [encounter-session.ts](encounter-session.ts) | The published state, the move under way (`work`), the latest server intent, moving between covers, entries and sheets, and the order of everything on dispose |
| [cover-hand.ts](cover-hand.ts) | The covers of Explore and which of them is up, how long each cover was on screen, and the passes not yet reported. No network |
| [keep-checkpoint.ts](keep-checkpoint.ts) | The one Keep handle of the entry on screen, and earlier handles whose write has not settled |
| [entry-actions.ts](entry-actions.ts) | The one Like, Hide or Save command that waits for its outcome, and its retry |
| [load-entry.ts](load-entry.ts) | No state: reads an activated offer's context and document or media, and checks that they belong to it |
| [region-opening.ts](region-opening.ts) | No state: the command a region card sends, and the check of its answer |
| [encounter-history.ts](encounter-history.ts) | The entries behind Back, their parking and the resume record on this device |

Two parts of Keep are not in `keep-checkpoint.ts`. Unsave stays in the session's `act()`. Opening from Keep uses a second
handle, `work.keep.handle`, which the session owns.

`run()` stays in the session on purpose: one opening goes through `work`, the history, the covers and the region it came
from, and after every wait it checks that it is still the move under way.
