# Swipes

What a finger does on a cover, on a Scroll and on a Reel (D-531). One set of rules for all three, so a direction means the same everywhere.

| File                                        | What it holds                                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `ways.ts`                                   | Where each direction leads in each place, and the words of a direction that leads nowhere. Keys use the same table             |
| `swipe.ts`                                  | When a finger is a swipe, which way it goes, how far the picture follows, and what happens when the finger lifts               |
| `wheel.ts`                                  | When a roll of the wheel is one turn                                                                                           |
| `neighbour.ts`, `beside-style.ts`           | What comes in beside the picture, and where it lies                                                                            |
| `hint.ts`                                   | When something with Parts leans to the side, once                                                                              |
| `pair.ts`                                   | The picture and the one beside it, and how they slide together                                                                 |
| `change.ts`, `last-left.ts`                 | One picture makes room for the next: when that one is asked for, what happens when it is late, and which side it comes in from |
| `teller.ts`                                 | The word beside the picture and the meter of a pull                                                                            |
| `one-timer.ts` | One timer that the word and the wait share: whichever comes last ends the other. |
| `driver.ts`                                 | Joins all of these: what a finger, a key or a new picture does                                                                 |
| `listen.web.ts`, `page-under-finger.web.ts` | The browser's fingers, and what lies under them                                                                                |
| `swipe-frame(.web).tsx`                     | The frame a screen puts around what moves. Android's fingers are in the native file                                            |

All but the last two are plain functions with no React and no browser. Change a rule there, never in a screen.

## Use it

Put `SwipeFrame` around what moves, give it `waysOf(place)`, and do in `onMove` what the screen's buttons do. A page that scrolls inside the frame needs the style `swipePage`, on the scroller itself: a browser reads `touch-action` there and nowhere else. A key calls `go` of the frame's `ref`, or of `useSwipe()` inside it.

`swapsInPlace` is for a frame that stays while its content changes (covers). Without it each item has a frame of its own (Reels, Scrolls), and the new frame slides in from the side the old one left. After Back that holds only for a moment: Back leads to what is there already, and what comes later was opened by the person.

## What comes in beside it

`beside` says for each way what to draw there and by which `key`. `draw` is called when the picture leaves its place that way, not before, and the drawing is gone when the picture is at rest again. A way without one shows its word in the empty room instead. With reduced motion there is only the word.

- `whole: true` is for something that is known already, such as the next cover. It takes its place first, and `onMove` is called then. If the next `itemKey` is its `key`, the frame keeps the same element: nothing is drawn again and nothing slides in.
- Without `whole` it only stands for what comes (`ComingPanel`). `onMove` is called when the finger lets go. The panel stays while `enabled` is false, and the frame of the new one begins where the panel was.
- `peek` is how much of it is on the page already. It then has a shorter way to go.

`onHint` lets the frame lean to its next Part once. Give it only to a person who has not seen it, and remember the call.

## Easy to break

- Never ask the server for what comes next in order to draw it: asking opens it, and one swipe would mark two.

- Only the frame's own `lostpointercapture` may stop a swipe. A touch is first held by the element it went down on, and that element's event passes the frame when the frame takes over (#1106).
- Test with real touches (`apps/client/e2e/finger.ts`). A mouse has no such capture, and a mouse test did not see #1106.
- The browser takes a finger to scroll unless the first `touchmove` past the slop is stopped. So whether the page stands at its end is read as the finger goes down.

## Android

A `ScrollView` takes a finger that goes up or down before JavaScript sees it. So a pull past the end or the top of a Scroll does nothing there; sideways works. It is checked by unit tests only.
