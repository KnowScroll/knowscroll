# Swipes

What a finger does on a cover, on a Scroll and on a Reel (D-531). One set of rules for all three, so a direction means the same everywhere.

| File | What it holds |
| --- | --- |
| `ways.ts` | Where each direction leads in each place, and the words of a direction that leads nowhere. Keys use the same table |
| `swipe.ts` | When a finger is a swipe, which way it goes, how far the picture follows, and what happens when the finger lifts |
| `wheel.ts` | When a roll of the wheel is one turn |
| `driver.ts` | Joins the rules to the picture that moves: leaving, coming in, coming back |
| `listen.web.ts`, `page-under-finger.web.ts` | The browser's fingers, and what lies under them |
| `swipe-frame(.web).tsx` | The frame a screen puts around what moves. Android's fingers are in the native file |

The first four are plain functions with no React and no browser. Change a rule there, never in a screen.

## Use it

Put `SwipeFrame` around what moves, give it `waysOf(place)`, and do in `onMove` what the screen's buttons do. A page that scrolls inside the frame needs the style `swipePage`, on the scroller itself: a browser reads `touch-action` there and nowhere else. A key calls `go` of the frame's `ref`, or of `useSwipe()` inside it.

`swapsInPlace` is for a frame that stays while its content changes (covers). Without it each item has a frame of its own (Reels, Scrolls), and the new frame slides in from the side the old one left.

## Easy to break

- Only the frame's own `lostpointercapture` may stop a swipe. A touch is first held by the element it went down on, and that element's event passes the frame when the frame takes over (#1106).
- Test with real touches (`apps/client/e2e/finger.ts`). A mouse has no such capture, and a mouse test did not see #1106.
- The browser takes a finger to scroll unless the first `touchmove` past the slop is stopped. So whether the page stands at its end is read as the finger goes down.

## Android

A `ScrollView` takes a finger that goes up or down before JavaScript sees it. So a pull past the end or the top of a Scroll does nothing there; sideways works. It is checked by unit tests only.
