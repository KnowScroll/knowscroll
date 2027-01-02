# The reader of a drawn story

Draws a `scroll-document.v4`: one picture stays on the screen, and the words go by under it. Status: **implemented**, unit-tested and browser-tested over fixtures; not runtime-verified on dev. On Android and iPhone it is checked by unit tests only.

`StoryReader` is the whole Scroll. `StoryCover` is its top alone, for the feed. They are made of the same parts, which is why opening a cover moves nothing. `StoryTopRow` and `StoryActions` are the two rows of controls; the app decides what is in them.

`useOpenStory` lays the Scroll out and knows where its reader is. `StoryBody` draws that: the cover, `StoryRows`, the end, and `HeldLayers` for what stays on the screen. `StoryReader` puts the finger, the keys and the page that scrolls around it.

## How a story becomes a page

1. `frame.ts`: how large the picture is and where the column of words stands. From 900 px the words stand beside the picture, and on a phone on its side too.
2. `story.ts`: what each paragraph is on the page: told, short, a quotation, the last one.
3. `type-size.ts`, `row-sizes.ts`: how large its words are set, from their length and the reader's text size. No word stands alone on the last line of a title.
4. `page.ts`: how high each row is, and where its words rest. The browser and the phone lay the rows out by themselves; `pageOf` is the same sum, so that the picture and the controls know where everything is.

All of it is plain functions with tests beside them.

## Which paragraph is being read

`paragraphAt` in `page.ts`, and nothing else. The reading record, the kept place, Share a moment, Ask, a quick answer and `?anchor=` all use it. A second rule somewhere else would let a shared moment name another paragraph than the reading record does.

## What moves

`motion.ts` holds everything that follows the thumb: it is told how far the page is scrolled and how much time has passed, and tells its listeners how things look now. It knows no React and no browser. The slider between two shares is a part of it (`slider-motion.ts`). Nothing in this folder renders React for a frame. `use-clock` runs only while the Scroll is seen. On a phone it also stops when the picture has arrived and no share moves, and the motion wakes it for a scroll, a new layout and the slider (`arrived`, `clocked`); the drop on the cover falls by itself there. On the web it goes on, because smoke, water and birds in the picture never stop. With reduced motion there is no clock, and the picture goes from one paragraph to the next, and from one share to the other, at once.

When the card at the end of the page gets another height, because the reader pressed something in it, the page goes on to its last button.

A card under a paragraph, a quick answer, moves the ground of the picture up, so that all of the card can be seen (`groundOf`).

`place.ts` holds what changes with every scroll event: where the page is, which place it has to come back to after it is laid again, and whether the controls are there. `use-laid-page.ts` brings the reader back to that place, and `use-page-scroll.ts` joins it to the events of the page.

## The picture

`stage/` is the only place that knows `@knowscroll/scroll-stage`, which is loaded when the first story is shown, or as soon as a Scroll is asked for by its address (`load-stage`, `prepareStage`). When it does not arrive it is tried twice more and again when the network returns (`late.ts`); if it still does not come, a line on the ground line offers to load the page again (`missing-picture.tsx`). On the web the objects and machines are a second file, fetched the same way as soon as a staging is known that shows one (`useMoreThings`); a picture with one of them in it is not drawn before, and the picture before it stays. A phone has both from the start. The web draws on a canvas. A phone draws the same strokes with `react-native-svg` in steps, because redrawing vectors for each frame is too slow there.

## Measures

Every size, distance and colour is in `packages/design-tokens/src/scroll-story.ts`. A row that gets another height there needs no change here.

## Looking at it

`/gallery-story?story=manchester` in the gallery build. `story` is one of the `scroll-document.v4` files in `packages/scroll-model/fixtures/documents`, and `stop`, `scale`, `motion=reduce`, `end=slot`, `next=none` and `view=cover` are explained in `story-gallery-screen.tsx`. `gallery-story-fit.spec.ts` looks at every paragraph of every story on five screens in three text sizes: no two texts or controls touch.
