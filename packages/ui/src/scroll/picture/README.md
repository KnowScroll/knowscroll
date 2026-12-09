# Pictures of a document v3

One renderer draws every picture of a `scroll-document.v3` (#762, D-432). A picture is data from the closed set of
kinds in `packages/scroll-model/src/v3/pictures.ts`; this folder turns it into a drawing. No kit is involved: the v2 drawing
kits are all deleted (#835), and this is the only renderer of a Scroll's figure.

Status: **implemented**, unit-tested and browser-tested in the gallery (`folio-v3-smoke.spec.ts`). Web only, like
Folio (#740). A second renderer, the **styled engine** (`styled/`, "Styles" below), draws the picture in one of the
owner's picture styles when a `pictureStyle` is passed; without one nothing here changes.

## How a picture is drawn

| Step             | Where                                   | What it does                                                                                                                                                                                                                                                                                                |
| ---------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lay out          | `layout/<kind>.ts`, `layout/index.ts`   | A pure function of the picture, its state and the box: plain shapes (rect, circle, line, arc, text) in the box's own pixels, each with a stable `key`, the part it draws and a colour **role**. The caption takes two lines (three at 9 px) at the foot.                                                    |
| Draw             | `picture-svg.tsx`                       | The shapes as SVG, roles turned into colours (`palette.ts`). A pulsed part that is visible is drawn at full strength in the `mark` colour, as a stroke of at least 2 px (a shape with no stroke gets one) or, for text, the `mark` fill; a part not yet reached stays hidden. Decorative to assistive tech. |
| Move             | `blend.ts`, `use-stage-pictures.ts`     | Two scenes of one picture in one box glide: shapes are matched by key, those leaving fade out and those arriving fade in. Anything else, and every change under reduced motion, cross-fades.                                                                                                                |
| Measure and name | `picture-figure.tsx` (`PictureDrawing`) | Measures its box, lays out for it, and names the image with `describePicture` from scroll-model, which is also its text version.                                                                                                                                                                            |

## The kinds

| Kind      | Draws                                                                                         | State keys              |
| --------- | --------------------------------------------------------------------------------------------- | ----------------------- |
| statement | one number large, one quotation with who said it, or a short list                             | `lit`                   |
| flow      | steps with arrows, in one row, a snake of rows or a column, whichever gives the largest steps | `upTo`, `lit`           |
| cycle     | items on a ring with arrows, labels outside, an optional centre                               | `upTo`, `lit`           |
| grid      | cells under row and column headings; a `large` cell outweighs the rest                        | `upTo` (rows), `lit`    |
| chart     | bars or a line of cited values, marks, values printed or not                                  | `upTo`, `lit`           |
| plan      | a schematic plan: ways, places, tallies by step, a "nearest to" region, routes                | `step`, `lit`, `region` |

Every layout keeps every shape inside the box and no text over another text at 320 × 190, 390 × 287, 560 × 380 and
360 × 140, at text scale 1 and 2 (the layout tests check it). Items not yet reached by `upTo` or `step` stay in the
scene at opacity 0, so a later state fades them in where they stand.

## Colours

Page roles (`ink`, `ink2`, `rule`, `ground`, `raised`) follow the page's appearance. The meaning roles keep one value in
both appearances and reach 3:1 on both plates and grounds: `warm` `#C75B12`, `cool` `#3F78D6`; `mark` is the page's link
colour, so a linked phrase and its part match. Nothing mixes colours (D-424). A part that is not the subject is given
60 % opacity by its layout (`RECEDED`); the drawing keeps that for shapes, but draws a receded **text** at 85 %
(`RECEDED_TEXT`, a continuous bend of the opacity that keeps 0 and 1), so `ink` and `ink2` labels keep 4.5:1 on both
plates (a test computes it). Cell borders of a grid are `ink2`, which reaches 3:1 on both plates; `rule` is a hairline
that does not, so no border that must be seen uses it. Captions and step names are mono, whose width is estimated per
character (`MONO_ADVANCE`), and a caption steps down to 9 px to keep to two lines (three at 9 px).

## Adding a kind

Add its data and state keys in scroll-model (`pictures.ts`, `picture-rules.ts`, `describe.ts`), a layout file here and
its case in `layout/index.ts`, and the layout tests at the four sizes and two text scales. Runtime names from
scroll-model come through `../model.ts` (and the allow-list in `../prepare.test.ts`), so Zod is configured first.

## Styles (#895)

The owner chose a library of nine picture styles: `ink`, `sketch`, `blueprint`, `chalk`, `riso`, `engraving`, `cutout`,
`notebook` and `mix` (`PICTURE_STYLE_IDS`, a closed set). Every Scroll's pictures are drawn in one style, and all Scrolls of a
topic share it. The engine in `styled/` is a port of the round-6 prototype (`tmp/step7/looks6`, `kit.js` and `kind-core.js`);
this slice ports the pen, the styles `ink`, `sketch` and `mix` and the drawers of five kinds (flow, cycle, grid, chart,
statement). The other six styles are listed but not ported: `pictureStyleOf` returns `null` for them, and a caller draws as
without a style until their files land. A `plan` has no styled drawer and is always drawn by the renderer above.

**Nothing changes for a reader until a caller passes a style.** `PictureDrawing` (and `FigureView`, `HoldView`,
`EndPlateView`, `EssayCover`, `FolioReader`) take an optional `pictureStyle`. With a style that is ported, on the web, for a
kind that has a drawer, the picture is drawn by the engine; anything else is drawn exactly as before. Native has a stub
(`STYLED_PICTURES` is false) so callers fall back.

| Piece      | Where                           | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The pen    | `styled/pen.ts`                 | `startPen(svg, { style, dark, seed, textScale })`: palette, the seeded wobble hand (`handPen`), `part` (a shape with three looks: not reached, reached, accent; `part.set(level, focus)` glides between them), `text`, `measure`, `swipe`, `place`, `block`, `blockPart`, `figure`, `finish(H)`, `label`, `follow` and `audit`. It measures with the real browser (`getBBox`, `getComputedTextLength`, `getPointAtLength`), so it needs a laid-out `<svg>`. Same numbers and seeds as `kit.js` (`pen.test.ts` pins its paths to the prototype's own output). The prototype's `drag`, `tap` and `animate` belong to the live-code pictures of a later slice. |
| A style    | `styled/styles/`                | A `PictureStyle` is plain data plus hooks: `palette(dark, accent)`, `font` and `fonts`, `type` (capitals, spacing, weight, italic), `wobble`, `accent`/`accents`, `halo`, `part` (changes to a part's three looks), `defs` (patterns and filters, once per picture), `ground`, `swipe` (the highlight behind the current label), `figure` (the person) and `css`. `defineStyle` merges a definition with the defaults (round 5's "Ink sketch", which is `mix`). `pictureStyleOf(id)` is the registry.                                                                                                                                                       |
| A drawer   | `styled/kinds/`                 | `drawPicture(svg, picture, states, env)` builds the drawing once at the plate's own size (360 wide, 220 to 360 tall) and returns `{ height, caption, update(position), pulse(part), audit(scale), dispose() }`. `update` takes a `Tween` (`from` and `to` are indexes into the picture's list of states, `t` how far between them); the prototype's single number `pos` is two neighbours (`tweenAtPos`). `kinds/layout.ts` has the layout helpers (`KLAY`).                                                                                                                                                                                                |
| The states | `timeline.ts`                   | `makeTimeline(states)` has the maths every drawer shares: which state counts, how many items are reached (a continuous number), how a number blends between two states. `shownStates` finds the index of the state a figure shows in its list.                                                                                                                                                                                                                                                                                                                                                                                                              |
| The host   | `styled/styled-picture.web.tsx` | A real `<svg>`, centred on the style's paper at the largest scale that fits (never over 2). It loads the fonts, builds the drawing, and moves it between states over `motion.subject.duration` on the standard curve (under reduced motion at once). It fills the box that holds it (the cover) or, given `natural`, takes the drawing's own height and shows the **caption** under it (below). A tapped linked phrase (`pulsing`) takes the accent at full strength. The wrapper keeps `role="img"` and the words of `describePicture`; the drawing is `aria-hidden`; the text version is unchanged.                                                       |

**The list of states.** The drawing is built once for every state the picture goes through in the document, so a paragraph's
state only moves it. Folio's reading model builds the list (`statesOfPictures` in `folio/from-v3.ts`): the state of each beat
that shows the picture in reading order, then the states a control on that beat can reach. A figure carries `states` and the
`stateIndex` of its own beat; a control's state is found in the list (`shownStates`), and a state the list does not hold is added
at the end so every state has an index.

**Attributes a browser test reads.** `data-ks-figure-style` is the style's id while the engine draws, and `fallback`
(with `data-ks-figure-reason`) when it gave up; `data-ks-figure-transition` is `none`, `tween` or `crossfade` (a state taken at
once under reduced motion), as for today's renderer.

**Caption and figure height (#895).** A styled picture shows its caption, and a figure in the essay is as tall as the drawing
(`styled/plates.ts`, `styled/styled-picture.web.tsx`, `PictureDrawing`'s `room`).

- **The caption.** When a picture has one, the host shows it under the drawing, inside the same plate, in the page's reading
  font (the `bodyS` role, not the style's lettering) in the page's secondary ink, at most three lines. A note a kind moves off
  the plate (`KLAY.sketchNote`, the "sketch, not to scale" note) joins it: the words come from the drawing (`StyledDrawing.caption`),
  and before it is built from the picture. It is for the eye only (`aria-hidden`): the picture's words, caption included,
  are already the image's label (`describePicture`, unchanged). Under the Text chip or the reader's text version the words
  say it and nothing is added; today's renderer draws a caption inside its own svg, as before. The cover has a fixed box
  and no caption (the host fills the box it is given, as it did). Attributes: `data-ks-figure-caption` (the words) and
  `testID="figure-caption"`.
- **One height for a drawing.** A drawing is built once for all the states of a picture, so its height `H` (220 to 360 plate
  units; the plate is 360 wide) is a property of the picture, the style and the text size, never of a state: a held figure
  cannot change height when it changes state. A figure takes `H * scale` px, where `plateScale(H, width, room)` is as wide as the
  plate, never over 2, and no taller than the room it has (`room = most - the caption's height`), so it is the drawing's
  natural height at its width unless the place caps it. A cap that makes the scale fall under what the labels need
  (`needScale`, the host's size floor) is the old fallback ("box too small").
- **Known at the first paint.** `H` comes from three places, in this order: what the engine drew of this picture before in
  the session (`plates.ts`: `rememberPlate`, keyed by the picture's content, the style and the text size, so a Scroll
  opened after its cover, or a hold laid flat and pinned again, is exact at once); when the style's fonts are already
  loaded in the page, the drawing itself, built in a layout effect before the first paint; else a guess by kind
  (`provisionalHeight`), replaced once when the fonts have loaded and the drawing is built. The box's width is measured in a
  layout effect too, so a figure never waits for a layout event to know it.
- **The reader decides from the same plates.** `styledPlateOf(picture, style, textScale)` and `usePlatesVersion()` give a
  reader what the engine found (`drawn` with `height`, `needScale`, `caption`, or `drawn: false` when it could not draw the
  picture). Folio uses them to decide which holds pin (`folio/README.md`).
- **`room`.** `PictureDrawing`'s `room = { height, most }` is for a figure that sizes itself: `height` is the box today's
  renderer (and the words) take, `most` the most a styled drawing and its caption may take together. With no `room`, the
  picture fills the box that holds it, as always (a cover); with `board`, it takes any height (the pictures board).

**The safety net.** A picture is never blank and never wrong because of the engine. After building, the host runs the pen's
audit at every whole state: text outside the plate, text under 13 px (11 for a note marked `data-small`), text over text, text on
a stroke (walked along its centre line) or on a filled part that is not its own. If it reports a fault, if anything throws, if the
fonts do not load in 3 s, or if the box is so small that a label would be under 12 px on the screen (10 for a small note), the
host calls `onFallback(reason)` and `PictureDrawing` draws today's renderer instead, with `data-ks-figure-style="fallback"`.
While the fonts load and the drawing is built the plate shows the style's paper. The reader's text size multiplies every label
(`textScale`); the audit decides whether the scaled drawing still fits, and it often does not at 150 % and over, which then
falls back.

**Fonts.** The styles draw with Source Serif 4 (variable, weights 200 to 900) and Patrick Hand (one weight), latin subset,
OFL, in `packages/design-tokens/fonts/` with their licence files. They are not in the root layout's `useFonts`: a style names the
families it needs (`fonts`, `fontLoad`) and the engine loads them when a picture asks (`styled/fonts.web.ts`: every font string
must have a loaded face within 3 s). The app owns the asset pipeline, so it registers a loader once
(`setPictureFontLoader`; the client's `theme/picture-fonts.ts` uses `expo-font`'s `loadAsync` on the bundled `.woff2` files, which
the web export serves from `assets/`, under the CSP's `font-src 'self'`). Nothing is requested from Google Fonts.

**Adding a style.** Add `styled/styles/<id>.ts` with `defineStyle({ id, ... })`, say which bundled fonts it needs (a new face goes
in `design-tokens/fonts/` with its licence, in `PICTURE_FONT_FAMILIES` and in the client's `theme/picture-fonts.ts`), put it in
the registry in `styles/index.ts` (replacing its `null`), and run `e2e/picture-styles.spec.ts` (add the id to its list of styles).
**Adding a kind** (the other prototype kinds are for later slices): a drawer in `styled/kinds/`, its case in `kinds/index.ts`, and
the same spec's samples (`apps/client/features/gallery/picture-samples.json`, real pictures plus authored ones for forms they lack).

**Checking.** Unit tests: `styled/*.test.ts` (the pen against the prototype's paths, the position and state maths, the registry)
and `folio/from-v3.test.ts` (the lists of states). In the browser: `e2e/picture-styles.spec.ts` (a port of the prototype's
`check-looks.cjs`) draws every sample of the pictures board (`/gallery-folio?board=pictures&live=1&style=<id>`) in every ported
style at every whole and quarter position, at 390 px light and dark and 1440 px light, and fails on any fault of the kinds above
or any picture that fell back; it also checks the reader (`?style=<id>`) for the figures, the Text chip, a held figure, reduced
motion, a control's state and a linked phrase. `e2e/picture-styles-fit.spec.ts` checks the fit in the reader: every styled
figure of the three fixtures draws in ink and sketch at 390 and 1440 px, light and dark (broad-street's 360-unit chart too),
its caption is under it in the reading font, no figure overlaps text, and a held figure keeps its height and the page keeps
still while it changes state. Unit tests: `styled/plates.test.ts` (the height rule and the plates a session keeps),
`picture-figure.test.tsx` (the box with and without `room`) and `folio/essay-layout.test.ts` (the room by place).
