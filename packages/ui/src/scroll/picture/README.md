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
| curve     | a quantity along something: named curves, marked points, stretches and hops (#895; styled engine)   | `upTo`, `lit`           |
| scatter   | where things sit in a two-way space: groups of points, a fit line, one point that moves (#895; styled engine) | `upTo`, `lit`           |
| timeline  | when things happen, or how long each lasts, time running down the plate (#895; styled engine)                 | `upTo`, `lit`           |
| links     | who is joined to whom and how strongly: nodes in columns, rows or a sentence (#895; styled engine)            | `upTo` (links), `lit`   |
| slots     | the same cells holding values that change: a stack of rows or one table (#895; styled engine)                 | `upTo` (frames), `lit`  |
| exchange  | who sends what to whom, in order, between two or three parties (#895; styled engine)                          | `upTo` (messages), `lit` |
| amounts   | how much of something goes where, band widths as amounts (#895; styled engine)                                | `upTo` (flows), `lit`   |

The seven kinds added in #895 (`curve` to `amounts`) have a styled drawer each (`styled/kinds/`, "Styles" below); this renderer
draws them only **as a list**: for a reader who has no style, and when the engine's audit refuses a drawing. The one layout
`layout/list.ts` (`layoutList`) draws what the kind's `orderedItems` walks, a marker and a label for each (a link as
"A to B", a message as "Client to Server: Hello", a flow by its label), in one to three columns at the largest size that
fits, the lit item in `mark` and bold, items past `upTo` at opacity 0 as the other layouts do, and "Sketch, not to scale"
at the foot for a kind that is a sketch (`isSketch`). A lit part that is not an item (a node, a curve, a party) does not
make the items recede. A list is also what a styled drawer falls back to when the pen's audit finds a fault.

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

Add its data and state keys in scroll-model (`pictures.ts`, `picture-rules.ts`, `describe.ts`; the newer kinds' rules are in `newer-kinds.ts`), a layout file here and
its case in `layout/index.ts` (a newer kind may start as a case of `layoutList`), and the layout tests at the four sizes and two text scales. Runtime names from
scroll-model come through `../model.ts` (and the allow-list in `../prepare.test.ts`), so Zod is configured first.

## Styles (#895)

The owner chose a library of nine picture styles: `ink`, `sketch`, `blueprint`, `chalk`, `riso`, `engraving`, `cutout`,
`notebook` and `mix` (`PICTURE_STYLE_IDS`, a closed set). Every Scroll's pictures are drawn in one style, and all Scrolls of a
topic share it. The engine in `styled/` is a port of the round-6 prototype (`tmp/step7/looks6`, `kit.js` and `kind-core.js`):
the pen, all nine styles (`styled/styles/`) and the drawers of twelve kinds: flow, cycle, grid, chart and statement, and all
seven kinds added in #895 (`styled/kinds/{curve,scatter,timeline,links,slots,exchange,amounts}.ts`, ported from round 6's
`kind-<kind>.js`). A style that was not ported would resolve to `null` (`pictureStyleOf`) and a caller would draw as without a style;
none is missing now. A `plan` has no styled drawer and is always drawn by the renderer above.

| Style       | Look                                                                                                         | Fonts (bundled)                    | Accent(s)                       | Extras               |
| ----------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------------------- | -------------------- |
| `ink`       | Ralph Ammer: clean solid ink on a dotted ground, dotted outlines for what is to come, an underline highlight | Source Serif 4                     | blue, red                       |                      |
| `sketch`    | Wait But Why: wobbly double line, hatching, a yellow marker swipe, a stick figure                            | Patrick Hand                       | marker                          |                      |
| `blueprint` | an engineering drawing: Prussian-blue sheet with a drafting grid, dash-dot construction lines, a dimension line | Barlow Condensed (500, 600)    | amber                           |                      |
| `chalk`     | a teacher's board: grainy double-struck chalk, dust and eraser wipes (a whiteboard in light), a scribbled underline | Schoolbell                  | chalk (yellow, or red marker)   |                      |
| `riso`      | a two-ink risograph zine: federal blue and one fluorescent pink, off register, halftone, a pink block highlight | Bricolage Grotesque (500, 700) | pink                            |                      |
| `engraving` | an old textbook plate: sepia ink, fine hatching, a plate border, a red printer's rule highlight               | Old Standard TT (400, 700)         | rubric (vermilion)              |                      |
| `cutout`    | shapes cut from coloured paper on a kraft board: stacked-copy shadows, a strip of washi tape, a paper doll   | Nunito (500-800), Fredoka (400-700) | tomato, teal, indigo           | `partExtras` (shadow) |
| `notebook`  | a naturalist's graph-paper page: pen lines, watercolour washes a hair off the line, a brush-swash highlight  | Edu SA Beginner (400-700)          | vermilion, ultramarine, viridian | `partExtras` (wash)  |
| `mix`       | round 5's "Ink sketch": the defaults, a hand line and handwriting over serif figures                         | Patrick Hand, Source Serif 4       | red                             |                      |

**Nothing changes for a reader until a caller passes a style.** `PictureDrawing` (and `FigureView`, `HoldView`,
`EndPlateView`, `EssayCover`, `FolioReader`) take an optional `pictureStyle`. With a style that is ported, on the web, for a
kind that has a drawer, the picture is drawn by the engine; anything else is drawn exactly as before. Native has a stub
(`STYLED_PICTURES` is false) so callers fall back.

| Piece      | Where                           | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The pen    | `styled/pen.ts`                 | `startPen(svg, { style, dark, seed, textScale })`: palette, the seeded wobble hand (`handPen`), `part` (a shape with three looks: not reached, reached, accent; `part.set(level, focus)` glides between them), `text`, `measure`, `swipe`, `place`, `block`, `blockPart`, `figure`, `finish(H)`, `label`, `follow` and `audit`. It measures with the real browser (`getBBox`, `getComputedTextLength`, `getPointAtLength`), so it needs a laid-out `<svg>`, **kept at one CSS px per plate unit while the drawing is made** (the pen sizes it, following `finish`; the host sizes it for the screen afterwards): a browser lays SVG text out at the scale the svg is shown at, so a label's `getBBox` differs by up to a unit between scales, and placement and audit must read the same boxes. Same numbers and seeds as `kit.js` (`pen.test.ts` pins its paths to the prototype's own output). The prototype's `drag`, `tap` and `animate` are not ported: they belong to the live code pictures, which run the prototype's own pen in a sandboxed frame ("Live pictures" below). |
| A style    | `styled/styles/`                | A `PictureStyle` is plain data plus hooks: `palette(dark, accent)`, `font` and `fonts`, `type` (capitals, spacing, weight, italic), `wobble`, `accent`/`accents`, `halo`, `part` (changes to a part's three looks), `partExtras` (what a style adds to every part, below), `defs` (patterns and filters, once per picture), `ground`, `swipe` (the highlight behind the current label), `figure` (the person) and `css`. `defineStyle` merges a definition with the defaults (round 5's "Ink sketch", which is `mix`). `pictureStyleOf(id)` is the registry. A style that keeps colours of its own beside the `Palette` (a grid, a shadow, a list of papers) types them in its own interface and its hooks read them with `memoPalette` (`styles/style.ts`); `styles/colour.ts` has the two colour sums the styles share.                                                                                                                                                       |
| A drawer   | `styled/kinds/`                 | `drawPicture(svg, picture, states, env)` builds the drawing once at the plate's own size (360 wide, 220 to 360 tall) and returns `{ height, caption, update(position), pulse(part), audit(scale), dispose() }`. `update` takes a `Tween` (`from` and `to` are indexes into the picture's list of states, `t` how far between them); the prototype's single number `pos` is two neighbours (`tweenAtPos`). `kinds/layout.ts` has the layout helpers (`KLAY`: `boxHit`, `sketchNote`, and `stopShort`, which ends an arrow short of a number or name it would run through: a narrow lettering such as the blueprint's lets a chart's mark label sit right above a number, and the arrow then points at the number).                                                                                                                                                                                                |
| The states | `timeline.ts`                   | `makeTimeline(states)` has the maths every drawer shares: which state counts, how many items are reached (a continuous number), how a number blends between two states. `shownStates` finds the index of the state a figure shows in its list.                                                                                                                                                                                                                                                                                                                                                                                                              |
| The host   | `styled/styled-picture.web.tsx` | A real `<svg>`, centred on the style's paper at the largest scale that fits (never over 1.5, so labels stay near the page's text size on a desktop). It loads the fonts, builds the drawing, and moves it between states over `motion.subject.duration` on the standard curve (under reduced motion at once). It fills the box that holds it (the cover) or, given `natural`, takes the drawing's own height and shows the **caption** under it (below). A tapped linked phrase (`pulsing`) takes the accent at full strength. The wrapper keeps `role="img"` and the words of `describePicture`; the drawing is `aria-hidden`; the text version is unchanged.                                                       |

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
  plate, never over 1.5, and no taller than the room it has (`room = most - the caption's height`), so it is the drawing's
  natural height at its width unless the place caps it. A cap that makes the scale fall under what the labels need
  (`needScale`, the host's size floor) is the old fallback ("box too small").
- **Known at the first paint.** `H` comes from three places, in this order: what the engine drew of this picture before in
  the session (`plates.ts`: `rememberPlate`, keyed by the picture's content, the style and the text size, so a Scroll
  opened after its cover, or a hold laid flat and pinned again, is exact at once); for one figure a frame that is on screen,
  when the style's fonts are already loaded in the page, the drawing itself, built in a layout effect before the first paint
  (`takeFirstPaintSlot`); else a guess by kind (`provisionalHeight`), replaced once when the drawing has been built. The
  box's width is measured in a layout effect too, so a figure never waits for a layout event to know it.
- **Drawings are built one a task, nearest the screen first** (`styled/build-queue.ts`). Building a drawing measures real
  text and audits every state (for a ring with 11 states, 12 ms to draw and 188 ms to audit before the audit sampled each stroke once; a few ms for each further figure of the picture), and
  a Scroll has a dozen or more figures: built all at once on mount they held the page for 2.8 s (Fence) to 7.6 s (Seasons)
  at a 4x CPU throttle, long enough to time a browser test out and to freeze a mid-range phone. Now a figure queues a job and
  the queue runs one job per task, after a paint, picking the figure nearest the screen when it picks (so a reader who
  scrolls meanwhile gets what is now near). A job is never split: the svg is at plate scale while the pen measures and is
  sized for the screen at the end of the same task. Two things make a job cheaper: the audit of a picture already audited
  (same picture, style, text size, appearance and list of states, `audited` in the host) is skipped, since the answer is the
  same; and the audit samples each stroke once (`along` in `pen.ts`) instead of at every state, which was nine tenths of its
  cost. Measured at 4x with Seasons in sketch at 1440: the longest task 7.6 s before, 0.29 s after, every drawing built in
  1.8 s instead of 8.5 s; `e2e/picture-styles-perf.spec.ts` guards it: at 4x, no task builds two drawings (each long
  task is matched with the plates whose svg changed in it), whatever the runner's speed, and none is over a coarse 3 s.
- **The reader decides from the same plates.** `styledPlateOf(picture, style, textScale)` and `usePlatesVersion()` give a
  reader what the engine found (`drawn` with `height`, `needScale`, `caption`, or `drawn: false` when it could not draw the
  picture). Folio uses them to decide which holds pin (`folio/README.md`).
- **`room`.** `PictureDrawing`'s `room = { height, most }` is for a figure that sizes itself: `height` is the box today's
  renderer (and the words) take, `most` the most a styled drawing and its caption may take together. With no `room`, the
  picture fills the box that holds it, as always (a cover); with `board`, it takes any height (the pictures board).

**Measuring and placing.** Where two labels are meant not to touch, placement is checked against their real boxes (`clearBelow` in
`kinds/common.ts`, with 2 units of air: the drawing is shown at the reader's scale, where the same boxes differ by a fraction of a
unit from the ones measured at plate scale), not against line estimates (rows times size times line height), which a face's real
box exceeds by an amount that differs between faces and platforms. A quote's speaker under its words, its work under the speaker, a
flow step's note and a list item's note use it.

**Three columns and a hidden value (#895).** A grid of three columns is set in roomy tiers first (`ROOMY`, then `MIDDLING`, in `kinds/grid.ts`): 8 to 10 px
of air between a cell's words and its card (the same in a row heading and under a column heading) and a taller row, because the cells of three columns are
narrow and a few units either side decide whether the words look set in a card or jammed against its edge. A table that cannot keep every word whole at a size of
14 or more in a roomy tier is set as it always was (`NORMAL`, then `TIGHT`); two columns have only those. The label floor does not move. A chart whose
`values` are `hidden` prints no unit either (`kinds/chart.ts`; the classic layout never did): the unit labels numbers, and there are none to read.

**The safety net.** A picture is never blank and never wrong because of the engine. After building, the host runs the pen's
audit at every whole state: text outside the plate, text under 13 px (11 for a note marked `data-small`), text over text, text on
a stroke (walked along its centre line) or on a filled part that is not its own. If it reports a fault, if anything throws, if the
fonts do not load in 3 s, or if the box is so small that a label would be under 12 px on the screen (10 for a small note), the
host calls `onFallback(reason)` and `PictureDrawing` draws today's renderer instead, with `data-ks-figure-style="fallback"`.
While the fonts load and the drawing is built the plate shows the style's paper. The reader's text size multiplies every label
(`textScale`); the audit decides whether the scaled drawing still fits, and it often does not at 150 % and over, which then
falls back.

**`partExtras`.** The pen's one hook for what a style adds to every part it draws, in place of the prototype's workaround (wrapping
`k.part` inside the `defs` hook). `partExtras(k, part, options)` is called once per part, after the part's own shapes are built
and before it is first set; it may add elements to `part.g`, `part.ink` or `part.acc` and may return `{ set(level, focus) }`, which
the pen calls after the part's own looks each time they change (`focus` is already multiplied by `level`, so it is 0 while the
part is not reached). The cut-out uses it for the two shadow copies under every part (they grow with focus, so the accent
piece sits higher), the notebook for the second wash and pooled edge of a fill. A style without it draws as before: the pen's
golden test (`pen.test.ts`) and the hook's own test (`pen-extras.web.test.ts`) cover both.

**Fonts.** The styles draw with the fonts below, latin subset, in `packages/design-tokens/fonts/`, each licence beside its file
(OFL, except Schoolbell: Apache 2.0). They are not in the root layout's `useFonts`: a style names the families it needs
(`fonts`, `fontLoad`) and the engine loads them when a picture asks (`styled/fonts.web.ts`: every font string must have a
loaded face within 3 s). The app owns the asset pipeline, so it registers a loader once (`setPictureFontLoader`; the client's
`theme/picture-fonts.ts` uses `expo-font`'s `loadAsync` on the bundled files, which the web export serves from `assets/`, under
the CSP's `font-src 'self'`). Nothing is requested from Google Fonts. A style's fonts load only when a picture of that style
is drawn, so the six new ones cost a reader nothing until a Scroll uses them.

| Family              | Used by            | Files and weights                                              |
| ------------------- | ------------------ | -------------------------------------------------------------- |
| Source Serif 4      | ink, mix           | `SourceSerif4.woff2` (variable 200-900)                        |
| Patrick Hand        | sketch, mix        | `PatrickHand.woff2` (400)                                      |
| Barlow Condensed    | blueprint          | `BarlowCondensed-500.woff2`, `BarlowCondensed-600.woff2`       |
| Schoolbell          | chalk              | `Schoolbell.woff2` (400)                                       |
| Bricolage Grotesque | riso               | the app's `BricolageGrotesque.ttf` (variable 200-800), registered again under this name: no new file |
| Old Standard TT     | engraving          | `OldStandardTT-400.woff2`, `OldStandardTT-700.woff2`           |
| Nunito              | cutout (labels)    | `Nunito.woff2` (variable 500-800)                              |
| Fredoka             | cutout (numbers)   | `Fredoka.woff2` (variable 400-700)                             |
| Edu SA Beginner     | notebook           | `EduSABeginner.woff2` (variable 400-700; italic is the browser's) |

**Adding a style.** Add `styled/styles/<id>.ts` with `defineStyle({ id, ... })`, say which bundled fonts it needs (a new face goes
in `design-tokens/fonts/` with its licence, in `PICTURE_FONT_FAMILIES` and in the client's `theme/picture-fonts.ts`), put it in
the registry in `styles/index.ts` (replacing its `null`), and run `e2e/picture-styles.spec.ts` (add the id to its list of styles).
**The plotted kinds** (`curve`, `scatter`, `timeline`; `styled/kinds/{curve,scatter,timeline}.ts`) read the product's shape, not the prototype's: a whole step 0 to 10 is a tenth, a scatter group's `extent`, `form`, `lean` and `bend` and a timeline's `length` are words that `kinds/plot.ts` turns into the prototype's sizes, tilts and shares of the line (pinned by `plot.test.ts`). A cloud's points are seeded by the picture's and the group's ids, so they are the same in every style and every state. A timeline with dates places each item at its date (and shows the date when the item has no `when`); one without spaces its items in order and gives a `length` its share of the line. Curves, reference lines and clouds that no item picks out can be named by a linked phrase and lit by a state, as items can. The two plotted kinds that label freely (`curve`, `scatter`) share `kinds/placer.ts`: a label is tried around the piece it names, then in the free air of the plate, and the box at each spot is worked out from the label's measured shape, so the search costs no layout. A label that still cannot be written whole is cut on the plate and written whole in the caption. The ball (curve, timeline) marks the place the reader has come to, so it is hidden while a state shows the whole picture (no `upTo`).

**Adding a kind**: a drawer in `styled/kinds/`, its case in `kinds/index.ts`, its
kind in `can-draw.ts`, and the same spec's samples (`apps/client/features/gallery/picture-samples.json`, real pictures plus authored
ones for forms they lack; a kind added in #895 takes its real samples from the picture kinds fixture, `new-kind-samples.ts`, once its
kind is in `DRAWN_NEW_KINDS`).

**The four newer drawers (links, slots, exchange, amounts; #895).** Ports of round 6's `kind-<kind>.js` that read the product shape:
coarse steps and closed sets in place of numbers, no hand placement, no `off`, `isSketch` in place of a `sketch` flag, and every
stop of the story through the shared timeline (`tl.blend`, `focusFn`).
- **links** (`kinds/links.ts`): pills in columns, in rows or in one sentence, measured to their words (a pill's lines come from the
  real lettering, so a wide face wraps or shrinks its padding before it shrinks the text); arcs over a sentence are as high as
  they are long; a link's width is its figure (in proportion to the largest) or its weight; a node is inked from its first link
  (or `always`). A links picture is never a sketch, so it never carries the note. The prototype's packets along directed links
  are left out.
- **slots** (`kinds/slots.ts`): a stack puts each frame under the last on the same base columns, so a merged cell (`span`) sits
  under the cells it swallowed and is shaded as new; a grid shows the frame reached, its values fading from one to the next and a
  cell's `level` (0 to 4) as a bar that grows, which makes it a sketch (the note, or the caption when the plate has no room).
- **exchange** (`kinds/exchange.ts`): heads (a person, a window, a server, a building) over dotted lanes, one arrow a row with its
  label above, a padlock, the eavesdropper's open or crossed-out eye and a cross where a message stops short; a party is inked once
  a message touches it.
- **amounts** (`kinds/amounts.ts`): ribbons whose width is the amount (the figure when every flow has one, else its size), nodes
  stacked in levels by the flows that feed them, a flow that enters or leaves the picture ending at an invisible node, and a `back`
  flow climbing up the side. Each label is tried in several wordings and places against every band, bar and earlier label; if one
  finds no clear spot the picture is drawn again with more height between the levels (up to five times), and what still does not fit
  fails the audit, so the reader gets the list.

**Checking.** Unit tests: `styled/*.test.ts` (the pen against the prototype's paths, the position and state maths, the registry)
and `folio/from-v3.test.ts` (the lists of states). In the browser: `e2e/picture-styles.spec.ts` (a port of the prototype's
`check-looks.cjs`) draws every sample of the pictures board (`/gallery-folio?board=pictures&live=1&style=<id>`) in every ported
style at every whole and quarter position, at 390 px light and dark and 1440 px light, and fails on any fault of the kinds above
or any picture that fell back; it also checks the reader (`?style=<id>`) for the figures, the Text chip, a held figure, reduced
motion, a control's state and a linked phrase. `e2e/picture-styles-fit.spec.ts` checks the fit in the reader: every styled
figure of the three fixtures draws in ink and sketch at 390 and 1440 px, light and dark (broad-street's 360-unit chart too),
its caption is under it in the reading font, no figure overlaps text, and a held figure keeps its height and the page keeps
still while it changes state. Unit tests: `styled/kinds/grid-room.web.test.ts` and `chart-unit.web.test.ts` draw a drawer in jsdom with a stand-in text measure (`test-support/svg-measure.ts`: a character is half its font size wide, a line 1.2 times), enough to test where the drawers put things and what they print; `e2e/picture-styles.spec.ts` checks the air in a real grid of three columns (`authored-grid-3` of the board) in every style; `styled/plates.test.ts` (the height rule and the plates a session keeps),
still while it changes state. The pictures board also draws the real samples of links, slots, exchange and amounts from the picture
kinds fixture (`@knowscroll/scroll-model/fixtures/pictures/new-kinds-v3-ci.json`, one plate for each change of state) and six authored
ones for the forms those lack, so `e2e/picture-styles.spec.ts` checks them in all nine styles at the three sizes, and again at the
largest text size (`scale=2`), where a drawing must either have no fault or fall back, never draw over itself. Unit tests:
`styled/kinds/newer-helpers.test.ts` (link widths, stack spans, grid levels, party lanes, amount sizes and levels),
`styled/plates.test.ts` (the height rule and the plates a session keeps),
`picture-figure.test.tsx` (the box with and without `room`) and `folio/essay-layout.test.ts` (the room by place).

## Live pictures (#895, D-480)

A **live picture** is a small interactive JavaScript program a model wrote for one picture of a `scroll-document.v3`. It draws the
mechanism the paragraphs describe (a heart's chambers, a synapse) with the round-6 "Ink sketch" pen, follows the reader's
paragraphs, and can be dragged or tapped. The owner chose it as one picture style (issue #895, Q35 A and Q36: only for mechanism
pictures; MiniMax writes it, best of three; a strict judge must pass it; otherwise the fixed picture stays) and on 11 Dec said "toggle
the live code one on and see how it works". It is **off everywhere but dev**, and with the switch off nothing here changes.

### The security model (read this first)

Model-written code runs in the reader's browser. It must never reach the app, the reader's data or the network. **The boundary is
the frame, not any check of the code.**

| Layer | What it does | Where |
| --- | --- | --- |
| The sandbox | The program runs only in `<iframe sandbox="allow-scripts">`: no `allow-same-origin`, so the frame has an opaque origin (`window.origin` is `"null"`): no cookies, no storage, no way into the app's document or the reader's account; no top navigation, popups, forms, modals or downloads. `allow=""`, `referrerpolicy="no-referrer"`, never in the tab order. | `live/live-drawing.web.tsx` |
| The frame's own policy | `live-frame.html` is a static file of the client export, served under a Content-Security-Policy of its own: `default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts`. No network, no nested frames, no script from anywhere but itself, framed by its own origin only. `'unsafe-eval'` is there because the runner runs the program with `new Function`; it is the one thing the policy allows that a page would not. The `sandbox` directive means even a person who opens the file by itself gets an opaque origin. No inline script (the policy would refuse it). | `ops/vps/ansible/roles/caddy/files/live-frame-content-security-policy.txt`, `Caddyfile.j2`; the same file is served by `apps/client/e2e/serve-export.mjs` |
| The app's policy | `frame-src` is `'none'` in every world but one that serves live pictures, where it names **the one file** (`https://<app host>/live-frame.html`), not `'self'`: the frame cannot be navigated to the app or anywhere else (the browser shows its own blocked page and reports a `frame-src` violation to the app). | `app-content-security-policy.txt` (`{frame_src}`), `Caddyfile.j2` |
| The channel | The page and the frame talk by `postMessage` only. **Everything the frame sends is untrusted data**, because a program can call `parent.postMessage` whatever any check said. `live-protocol.ts` `parseFrameMessage` is the one door: one of five fixed shapes (`ks-hello`, `ks-size`, `ks-now`, `ks-ready`, `ks-error`), no extra key, every number bounded, every string limited; anything else is dropped. A message is believed only if `event.source` is the frame this page made and `event.origin` is `"null"`; a frame that sends over 120 messages in a second is not heard again. The page never evaluates anything the frame sends, never writes it as markup or a URL; words are drawn as plain text and the size is clamped to 100 to 400 units. What the page sends the frame is data too: the program text, the reader's place, font bytes. | `live/live-protocol.ts`, `live-drawing.web.tsx` |
| Fonts | The frame has no network and `font-src data:`, so the page sends the two faces the pen draws with (Patrick Hand and Source Serif 4, the files the app already bundles) as `ArrayBuffer`s; the frame loads them with `FontFace`. Nothing is requested from Google Fonts or anywhere. | `live/live-fonts.ts`, the client's `theme/picture-fonts.ts` |
| The store-time check | A program is refused at store time if it is over 16 000 characters or uses `fetch`, `XMLHttpRequest`, `WebSocket`, `import`, `eval`, `Function`, `parent`, `top`, `opener`, `location`, `cookie`, `localStorage`, `sessionStorage`, `indexedDB`, `postMessage` or `setInterval` (matched as whole identifiers outside strings and comments; `top`, `parent`, `opener` and `location` are allowed as a program's own names, as `const top = kit.layer('top')` is common), or a plain endless loop. **It is defence in depth only**: it sends a model back that reaches for what it must not, and a stored program never says so. The sandbox is the real boundary, and the browser tests run programs the check would refuse. | `packages/backend/src/modules/content/domain/live-picture/program-check.ts` |
| The switch | Served only to a client that declared `livePictures: 1` in its capabilities, only in a world with `KS_LIVE_PICTURES_ENABLED=1` (Ansible `ks_v2_live_pictures_worlds`, dev only; the API refuses the setting in every world but dev, ci and local). | `read-exposure-document.ts`, `infrastructure/config/processes.ts` |

What the browser tests prove (`apps/client/e2e/live-pictures.spec.ts`, production export, Chromium): the frame page's headers are the policy
above, with no `X-Frame-Options`; two real programs run unchanged, draw at their own height and follow and answer; and **the hostile
programs the check would have refused are stopped by the sandbox and the policy, not by the check**: `fetch`, `XMLHttpRequest`, a beacon
and a WebSocket (`connect-src`), an image, a script and a frame from elsewhere, a worker, cookies, local and session storage and
IndexedDB (a `SecurityError`), a popup, reading `parent.document`, navigating `top`, navigating the frame itself (`frame-src`), and
sending the page malformed messages or a flood.

**What it does not stop (residual risks, stated plainly).**

- **A loop that never ends holds the reader's tab.** A frame without `allow-same-origin` still shares the page's renderer process in
  Chromium (measured: a 4 s loop in the frame froze the page for 4 s). The 3 s "ready" timer cannot fire while the thread is held. The
  check refuses `while (true)` and `for (;;)`; the generator slice (L-2) must run every program under a time limit before it stores it
  (the prototype's checker already runs each one at every position). Serving the frame from a separate site would give it a process of its own.
- A program may call `new Function` and `eval` inside the frame (the policy needs `'unsafe-eval'`). That reaches nothing of the page.
- Only Chromium was exercised. `script-src 'self'` in an opaque-origin document and `FontFace` from bytes are standard, but WebKit and
  Firefox have not been run here.
- A program is not keyboard-operable: its touch targets are drag and tap areas. It is never in the tab order, and the words of the
  picture (the Text chip, `describePicture`) are always the picture's text version.

### How it runs

| Piece | Where | What it is |
| --- | --- | --- |
| The data | `content.live_pictures` (migration 0132), `content/adapters/live-picture-store.ts` | One row per program: asset, revision, picture id, program text, `kit_version`, title, controls, model, judge score and notes, status (`ready`, `retired`). A picture has at most one `ready` program (a partial unique index); storing another retires the first in the same transaction. Operator: `content live-picture put|list|retire` (`docs/v2/operations/scroll-production.md`). No model call here. |
| The delivery | `ExposureDocumentResponse.livePictures` (contracts) | `[{ pictureId, program, kitVersion, title?, controls? }]` for the served revision. Present only for a client that declared `livePictures: 1` when it opened the exposure and only in a world with the switch on; absent otherwise (an older client never sees it). |
| The programs in the reader | `live/live-programs.tsx` | `FolioReader`'s `livePictures` prop is put in a context; a picture asks `useLiveProgram(picture.id)`. |
| The host | `live/live-drawing.web.tsx` (`LiveDrawing`; `live-drawing.tsx` is the native stub, `LIVE_PICTURES` false) | The sandboxed frame and everything above: waits for `ks-hello`, sends the program, colour scheme and fonts; shows the frame at the program's own height (`kit.finish(H)`, 220 to 360 units wide 360, scaled by `plateScale`, never over 1.5) with the program's one-line status (`setNow`) and its "Try it: ..." line under it; sends the reader's place; tells the frame when it is off the screen. |
| The frame | `apps/client/public/live-frame.html`, `live-frame.js` | The pen (the prototype's `kit.js` byte for byte, with its sha256 recorded, `KIT_VERSION` `ink-sketch-r6.1` = `LIVE_PICTURE_KIT_VERSION` in scroll-model) and a runner: runs the program with `new Function` and the five names the prototype gave it (`svg`, `kit`, `MIX`, `onState`, `setNow`), re-checks what it is sent, reports the size, status, errors and readiness, and stops a program's `kit.animate` loop while the frame is hidden. A program's drag, tap and animation handlers are called through a guard, because Chromium reports an error in them as a bare "Script error.". |

**The reader's place.** `onState` receives what the prototype's page gave it: `{ beat, t, beats, upTo, upToNext, lit, reduced }`
(`live-protocol.ts`, `liveStateAt`). `beat` is the index of the picture's state in the list the document goes through (the same list the
styled drawing is built for: `PictureFigure.states`), `t` how far the reader is to the next (two decimals, 0 under reduced motion),
`beats` how many there are, `upTo` and `upToNext` the items reached at this and the next state, `lit` the parts the paragraph is about.
When the state changes the host glides `beat` and `t` between neighbours over the subject motion token (`glideOf`; a longer jump is
taken at once to the step before its end) and sends at once under reduced motion.

**The fall back.** The picture is drawn as always (styled or classic, with the same name and the same Text chip) when the frame says
nothing in 3 s, reports an error, carries another pen than the program was checked against, sends too many messages, or the box leaves
the drawing a scale under 0.8 (labels under 12 px). The wrapper then says `data-ks-figure-style="live-fallback"` and
`data-ks-figure-reason`. A program that failed is remembered for the session (a pinned figure that has too little room is not blamed on
the program), so a figure laid out again does not start a frame its twin gave up on. Attributes while it draws: `data-ks-figure-style="live"`,
`data-ks-live-ready`, `data-ks-live-height`, `data-ks-figure-transition`. The picture's wrapper keeps `role="img"` and the words of
`describePicture`; the frame has a `title` (the program's, or "Interactive picture"). Covers, the end plate and the gallery's boards
never use a program (they have no `room`); the reader's text version never does.

**Layout.** The program's height is only known once it has run, so a figure is first laid out for 300 units; the frame then reports its
own height and `rememberPlate` tells Folio (`styledPlateOf`), so a hold whose drawing cannot be read in the room it has lies flat. That
re-layout remounts a figure once. A later slice could store the height the checker measured with the program and deliver it, so the
first layout is exact.

**Checking.** `live/live-protocol.test.ts` (messages, origin, flood limit, the place a program receives), `live/live-fonts.test.ts`,
`live/live-programs.test.tsx`, `picture-figure.test.tsx` (nothing changes on native), the client's `platform/live-frame.test.ts` (the pen
is the prototype's, by hash; the page has no inline script) and `e2e/live-pictures.spec.ts` (everything above, in a real browser).
**Updating the pen:** replace the section of `live-frame.js` between the markers, change the recorded sha256, `KIT_VERSION` and
`LIVE_PICTURE_KIT_VERSION` together (the test fails until they agree), and retire or re-check every stored program.

### Making the programs (D-483)

The server makes the programs: the operator command `content live-picture make` (`apps/worker/src/live-picture-make-operator.ts`,
runbook in `docs/v2/operations/scroll-production.md`). It is the round-6 prototype's pipeline on the server, so a program is stored only
after the same things happened to it that the owner saw in the prototype, plus the limits a server needs.

| Step | What happens | Where |
| --- | --- | --- |
| Which picture | Of each served document v3 Scroll whose `shape` is `mechanism`, the picture the most beats show, of kind flow, cycle or grid (`content live-picture candidates`). | `production/live-picture/sample.ts`, `adapters/live-picture-candidates.ts` |
| Write | MiniMax, through the production harness and ledger, role `content.live-picture-writer` (its own daily cap, dev only, off by default), 32,000 output tokens. The request is the prototype's "spec4" (the pen, how a program is built, the checker's rules, a worked example) with the essay's beats, their states and linked phrases, the picture's data, and the two library programs most like it. Three attempts at once; each is repaired up to twice by sending the checker's exact fault lines back. A make sends at most `best x (1 + rounds) + (1 + rounds)` writer requests (12 at the default; the judge-fix round is the second term) and at most `best + 1` judge requests (4): `requestBounds`. | `domain/live-picture/writer-instructions.ts`, `request.ts`, `production/live-picture/writer.ts`, `make.ts` |
| Check | Headless Chrome (the installed one, its own sandbox), **every request outside the checker's own four files refused**, the program run inside the very `live-frame.html` and `live-frame.js` the web ships, in the sandboxed frame under the frame's policy, with the real fonts, at 390 px, light and dark, at every state and at quarter steps between. The prototype's faults (error, text outside the plate, text under 13 units, text over text, text on a shape or line that is not its own, too few shapes, a drawing that never changes) plus **time limits**: the drawing must be built within 2 s and each state taken within 250 ms, else the fault is `timeout` and the browser is closed. The store-time check runs first. | `adapters/live-picture-checker.ts`, `live-picture-checker-pages.ts` |
| Judge | Claude Sonnet (`judgePictures`, role `content.picture-judge`) looks at a screenshot of every clean attempt at each paragraph and scores mechanism, labels, follows, readable and plate from 0 to 2. The best total wins. | `domain/live-picture/judge.ts`, `production/live-picture/judge.ts` |
| Judge-fix round | When the best judged attempt is under the gate and its verdict names fixes, **one** more MiniMax request (same role, harness, ledger and 32,000 tokens; run purpose `live-picture-judge-fix`, role version `live-writer.v2`) carries that program (`judged_answer`), the judge's five scores and its fixes (`judge_fixes`) and asks for the whole program back with those fixes made and nothing else redesigned (owner Q44 A, 12 Dec 2026: the judge's `fixes` were concrete and short, the five dev pictures scored 5, 5, 5, 5 and none). It goes through the same checker (usual repairs, at most `--rounds`, the fixes still attached); if it ends clean the judge scores it and the higher total wins (a tie keeps the earlier program); if it does not, or cannot be judged, the earlier program is kept. Never a loop; `--judge-fix 0` skips it. | `domain/live-picture/request.ts` (`judgeFixText`), `production/live-picture/make.ts`, `writer.ts` |
| Gate | A total of **6 of 10** or more is stored (above the fixed pictures' about 4 and MiniMax's best-of-three mean of 5.0 in round 6), applied to the winner after the judge-fix round too. Under it, or with no clean attempt, nothing is stored and the fixed picture stays. | `LIVE_PICTURE_GATE` |
| Store | `putLivePicture` with the score, the judge's notes, the model and the pen's version. | `adapters/live-picture-store.ts` |

The example library is a committed fixture (`content/fixtures/live-picture-library/programs.json`, labelled: examples for a request, never
stored, served or shown to a reader). The checker's own tests run every program in it through the shipped frame.

