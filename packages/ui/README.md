# @knowscroll/ui

## Follow a rendered encounter

`ReaderTopBar` accepts an optional `onBack` callback for standalone readers. When supplied, its leading
control is Back; otherwise it remains Your Universe. Routing and restoring the opener belong to the app.

The app supplies a document and semantic callbacks; this package draws it with shared design
tokens. A button reports an action to its caller. It does not authenticate, call the API or decide
whether that person may save, share or read something. The app and client-core own those effects.
Start with [src/index.ts](src/index.ts) and the component used by the screen you are changing.

A native source and its `.web.ts` or `.web.tsx` sibling are both entry points. Metro resolves the
platform variant; an absent explicit web import is not evidence of unused code. Browser Back,
focus, links and gestures often need that separate implementation.

Run `pnpm --filter @knowscroll/ui test` for both Jest projects. App-level browser smoke tests live
under [apps/client/e2e](../../apps/client/e2e). Use authored fixtures for renderer tests, then check
an actual changed screen at its governing artboard and responsive sizes. Fixture success is not a
claim of physical-device or deployed visual acceptance.

Accessible UI primitives of the v2.1 design (`Components.html`, `NavBar.html`, `N01`, `V01`) for
React Native and React Native Web, built only from `@knowscroll/design-tokens`. Components are
router-agnostic and data-agnostic: they take typed props and report semantic actions
(`onSelect('saved')`, `onAction('save')`), never raw gestures. A control whose backend does not
exist is not passed in, so it is not rendered.

A `runtime-verified` mark that names a day and a run folder (`journeys-v3`, `dev-check-N`, `fidelity-v3`, `room-journey`, `mod-steps`) was seen on dev on that day. The folders are on the coordinator's machine, not in the repository; `docs/v2/design/fidelity-v3.md` records what the screens looked like.

The package exports its TypeScript sources (`"."` → `src/index.ts`); Metro and jest-expo compile
them. Tests run locally and in CI (D-030): `pnpm --filter @knowscroll/ui test` runs two Jest projects,
`native` (jest-expo, `src/**/*.test.ts(x)`, React Native Testing Library) and `web`
(jest-expo/web in jsdom, `src/**/*.web.test.ts(x)`) for the `.web.ts` modules. The browser itself
is covered by the app's Playwright smoke (`apps/client/e2e`).

**Navigation controls are links.** Every control that goes somewhere (`TabBar`, `NavRail` items
via `hrefFor`, `AccountButton`, `Button role="link"`, `StateBlock` actions) takes an `href`. On
the web it renders a real `<a href>`, so Enter, middle-click, Ctrl/Cmd-click and "open in new
tab" work; a plain click or Enter is taken over for client-side navigation (`onPress`). Without
an `href` the web control is a button, because React Native Web leaves Enter on a link-role
element to the browser, which acts only on a real anchor. Native keeps `onPress` only.

**Display, once.** Mount `DisplayRoot` at the app root: it reads the window, the system text size
and the reduce-motion setting once, and every component reads `useDisplay()` from context
instead of subscribing itself. `DisplayProvider` pins parts of it (the gallery's previews,
tests); without either, components get the current window at 100 % text and motion on.

## Components

| Component                                              | States and behaviour                                                                                                                                                                                                                                                                                                                                                                                                | Accessibility                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Text`                                                 | Token type role; desktop +15 %; own text-size scaling (`allowFontScaling` off, `resolveType` applies the system size with the 200 % rules)                                                                                                                                                                                                                                                                          | `heading={1..3}` (native header; web `h1`–`h3`); on the web a heading breaks a word wider than its line instead of running past the edge                                                                                                                                                    |
| `Icon`                                                 | The export's 24 × 24 line icons (list below)                                                                                                                                                                                                                                                                                                                                                                        | Always hidden; the control carries the name                                                                                                                                                                                                                                                 |
| `Button`                                               | Variants `primary · default · ink · ghost · space · danger · continue`; sizes `md` 48 / `sm` 44; default · pressed (travels 3 px, loses the shadow; no travel under reduced motion) · focus-visible · disabled (45 %) · busy (spinner + "…ing" label, no presses)                                                                                                                                                   | `button` or `link`; `toggled` makes a toggle button; `aria-busy`, `aria-disabled`                                                                                                                                                                                                           |
| `IconButton`                                           | `paper · onMedia · onSpace · plain · accent`; 48 or 44 only; `pressed` (filled glyph on cobalt on paper, on opaque cream over media and the map; never yellow, D-006 b as amended on #255; Components.html draws it yellow) · disabled · busy                                                                                                                                                                       | Name from `label` ("Back to Keep"), never the icon                                                                                                                                                                                                                                          |
| `FormatSwitch`                                         | Reel ⇄ Scroll; ready · preparing (stripe + "· preparing") · requestable (plain name, choosing it starts the request flow) · unavailable (disabled); tap only                                                                                                                                                                                                                                                        | `terse` draws only "Reel" and "Scroll" for a tight bar; the state stays in the accessible name. Labelled `radiogroup` of two `radio`s, the current format checked (choosing it again does nothing, as for any radio); on the web one Tab stop and arrow keys move and choose; 44 px options |
| `EdgeTab`                                              | The continuation tab on a Reel's edge (E01, E05): `part` solid yellow, `related` dashed on paper, `previous` ink on the start edge; 72 px high, focus ring on dark                                                                                                                                                                                                                                                  | A button named for its destination ("Continue: Part 2, Attention at work"); the arrow alone says nothing                                                                                                                                                                                    |
| `ReelPlayer`                                           | Full-bleed expo-video stage that fills its parent; its only control is the stage-wide play/pause button (a Play disc while paused, a spinner while loading, "Playback interrupted" with Retry). Screen chrome is passed as `children` (a node or `(playback) => node`) and sits outside the stage wrapper                                                                                                           | The toggle is named Play, Pause or Retry; the sound switch is `ReelProgress`                                                                                                                                                                                                                |
| `ReelProgress`                                         | Thin progress track, "0:31 / 0:50" and the Mute/Unmute switch; no percentages, not a scrubber                                                                                                                                                                                                                                                                                                                       | `progressbar` with value text; the switch is a toggle button                                                                                                                                                                                                                                |
| `RequestStatusChip`                                    | requested · preparing · ready · failed · cancelled; a button only when ready/failed have an action; no percentages or times                                                                                                                                                                                                                                                                                         | Waiting states are a `status`                                                                                                                                                                                                                                                               |
| `ActionRail` / `ActionStrip`                           | (`ActionRail` takes `surface="paper"` beside a Reel card, D01.) One action set (Like · Save · Share · Ask · More) and one placement (`encounterActionPlacement`, no format argument) that both components lay themselves out from, for Reel and Scroll (D-006 b); compact (≤ 360) 44 px buttons; above 150 % text a 2 × 2 grid of text buttons (pressed = primary cobalt); Save busy while its command is in flight | A `group` named "Actions" (not `toolbar`: each action is its own Tab stop); Like/Save are toggle buttons whose names and visible words stay "Like"/"Save" in both arrangements (the state is announced, never added to the name); rail words hidden (the button says it)                    |
| `Tag`                                                  | `neutral · part · onDark · hypothetical · corrected` (no "Speculative", D-006 a)                                                                                                                                                                                                                                                                                                                                    | Non-interactive text; caps become sentence case above 150 %                                                                                                                                                                                                                                 |
| `Banner`                                               | `offline · reconnecting · corrected · accessEnded · recordingPaused · info · error`; optional inline action (44 × 44 minimum)                                                                                                                                                                                                                                                                                       | Offline/reconnecting `status` (polite), error `alert`, info plain                                                                                                                                                                                                                           |
| `Skeleton`                                             | Loading cards; gentle pulse, still under reduced motion                                                                                                                                                                                                                                                                                                                                                             | One busy `progressbar` with a name                                                                                                                                                                                                                                                          |
| `StateBlock`, `OfflineState`, `ErrorState`             | Empty / offline / error blocks: illustration, display title, one sentence, the real next steps                                                                                                                                                                                                                                                                                                                      | Title is a heading; illustration hidden                                                                                                                                                                                                                                                     |
| `BottomSheet`, `Scrim`                                 | Overlay (Modal), never a route; closes on Close, scrim, Back, Esc; rises 24 px over 240 ms, fades 140 ms under reduced motion. Web: while open it adds one transient history entry for the same address, so browser Back closes the sheet only (N01; ruling on #255), and removes it when the sheet closes another way                                                                                              | One labelled modal dialog (on the web the Modal's own `role="dialog" aria-modal`, no second one inside); scrim not focusable; focus returns to the opener                                                                                                                                   |
| `CardSheet` | A paper card that comes up over a chat (D-505): `head`, then what scrolls. `foot` stays under what scrolls, for the one button of a long list. Closes with a pull past 80 px or a flick, its handle, the veil, Back and Esc; `onGone` once it has left. `over` is given where the card stands and draws what travels into it | A named dialog; focus goes in and back, and `onGone` comes after that. Reduced motion: fades in its place |
| `TalkThemeProvider`, `useTalkTheme`                    | Names the Talk theme (`sky` by default, `daylight`) for everything below it; components read roles from it, so the person's Appearance (Dark → `sky`, Light → `daylight`, D-400, D-503) changes no component (D-145)                                                                                                                                                                                                                                           | —                                                                                                                                                                                                                                                                                           |
| `TalkGround` | Talk's ground, drawn once behind a whole screen (D-503): stars on black, or Daylight's morning sky with a sun and clouds. Put it first in a frame and keep what is over it clear or glass. `bare` leaves the sun and the clouds out, for a narrow strip such as the rail | Decoration: hidden from screen readers and not touchable |
| `TalkBubble`, `DateCapsule`, `QuoteStrip`, `ReplyChip`, `ReplyGone` | The Talk look (D-145, D-146, D-504): a light or cobalt bubble with a tail (`by` is a friend's person id, in a group only: in Daylight it tints the bubble in their colour; `edge` is the colour round a resident's bubble), a yellow light round it after a jump (`lit`; `CardLight` for a card), an outline when it was not sent (`failed`); a glass day capsule; the quote inside a reply; the chip over the message box that names who you answer; and the note that says that message was removed | The quote is a button only when it can jump, and says so; the chip's ✕ is named |
| `ReactionGlyph`, `ReactionPicker`, `ReactionChips` | The five drawn reactions (Spark, Mind blown, Ha, Heart, Question; the drawings of D-502 are in `reaction-art.tsx`), or any emoji and party emoji as it is drawn elsewhere (D-516); the pill of five, with a + behind them when `onMore` is given, where the one under the finger, the pointer or the keyboard lifts and shows its name; and the chips on a message's edge, yours with a cobalt edge, with a count from two (D-504). | Glyphs hidden; each control is named by its word and how many people; held reactions are pressed toggles |
| `HoldLayer`, `HoldRing`, `MenuList`, `MenuRow` | The menu of a held message (D-504): the chat dims, the message lifts out of it, its reactions stand over it and its actions under it, and a new reaction flies to its chip. A row can be off and say why. `HoldHandle` passes on a finger that is still down. With `emoji` the + of the pill puts all emoji in the place of the actions, and the message makes room (D-516). `hold-place.ts` works out where everything stands. An overlay, not a route (Esc, Back and a tap on the dimmed chat close only it) | A dialog; it takes the focus, and no reaction is marked until the keyboard goes to one |
| `HeaderBand`, `FootBand`, `glassBlur` | The bands a chat's messages fade under, at its header and over its message box (D-505); and the blur of Talk's glass on the web | Decoration |
| `CardButton`, `CardField` | The button of a paper card (`main`, `plain`, `ink`, `danger`, `quiet`; `href` makes it a real link, `small` and `inMessage` are for a card in the chat, `round` shows only its icon) and its field (D-505) | The field is named by the words over it |
| `PlusMenu` | The menu that grows out of the + of a message box (D-505): rows with an icon, a name and a line. The picked row runs once the menu has gone, so a sheet can follow | A named `menu`; arrows, Home and End move in it, and focus goes back to the + |
| `MessageHover`, `TalkButton` | A message and its ⋯ as one region for the pointer, so the button can be reached (#703); and the small button on Talk's ground, such as Try again, or (`small`) a low outline right under a message | ⋯ is found by the keyboard and named for whose message it is |
| `TabBar`                                               | Floating pill, `paper`/`space` tone (`mark="glass"` is the Universe's 13 % white current pill); icon-only ≤ 360                                                                                                                                                                                                                                                                                                                                                                | Native `tablist`/`tab` + selected; web `nav` + links with `aria-current`; unread is a description, never in the name (D-006 n)                                                                                                                                                              |
| `NavRail`                                              | Tablet 76 px; desktop 88 px with the K mark and the account avatar (`mark="dot"`: the Universe's bold word and yellow dot)                                                                                                                                                                                                                                                                                                                                                  | Same as `TabBar`; K mark hidden                                                                                                                                                                                                                                                             |
| `TopBar`                                               | Back · title or format switch · trailing (account avatar on every tab, D-006 c)                                                                                                                                                                                                                                                                                                                                     | Title is the screen heading                                                                                                                                                                                                                                                                 |
| `AccountButton`                                        | Initial, or a person glyph when signed out; current on the account screen; 48 target (40 px avatar in the rail)                                                                                                                                                                                                                                                                                                     | Link "Account and settings"                                                                                                                                                                                                                                                                 |
| `Spinner`, `PendingStripe`                             | Busy arc (still under reduced motion); the 135° preparing stripe                                                                                                                                                                                                                                                                                                                                                    | Decorative                                                                                                                                                                                                                                                                                  |
| `DisplayRoot`, `DisplayProvider`, `useDisplay`         | Width → breakpoint, system text size, reduced motion, read once at the root (see above); pinnable for the gallery and tests                                                                                                                                                                                                                                                                                         | —                                                                                                                                                                                                                                                                                           |

## Motion (`src/motion`, D-502)

How things move in Talk. The times and curves are `talkMotion` in the design tokens; a screen uses a piece from here and
never writes a time of its own.

| Piece | What it does | With reduced motion |
| --- | --- | --- |
| `PopIn` | Arrives a little past its size, then settles: a message, a reaction, a chip, a badge | Fades in, 150 ms |
| `SlideIn` (`from`, `distance`) | Comes in from a side and goes back to it: a sheet, a menu, a banner | Fades in, 150 ms |
| `FadeIn` | Fades in where it is: a veil, a label, Sent and Seen | Fades in, 150 ms |
| `Rise` (`makeRoom(distance)`) | What stands in it starts lower by that much and glides up: a chat making room for a new message. A distance below 0 starts higher and glides down | Stays where it is |
| `PressScale` (`row`), `usePress` | A `Pressable` that shrinks under the finger; the hook is for a button whose picture is beside it | Dims, keeps its size |
| `Travel` (`from`, `to`, `onArrive`) | Carries a face, a world or a reaction to another place on an arc. Hidden from screen readers and not touchable | Fades in at the end |
| `Glide` (`at`) | A thing that keeps being itself and glides to a new place and size: a world of a thread's header | Is in its place at once |
| `Unfold` (`above`) | Makes its own room in a column: opens to the height of what is in it, follows that height, and closes again when it leaves | Fades; its height is there at once |
| `SideColumn` (`show`, `width`) | A column at the left that can be put away: it slides out at the side and gives its room back, and then it is gone | Fades where it stands; nothing slides |
| `Wipe` (`color`) | A colour that covers what it lies on, from left to right | Fades in |
| `Step` | A row of a column that glides to its new place when the order changes | Is in its place at once |
| `useHeight(onHeight)` | Spread on a view, it tells that view's height in time to move things in the same picture. On the web `onLayout` is one picture late | The same |
| `lightTick()` | A phone's light tick. Nothing on the web, and no error on a phone that has none | The same |

`PopIn`, `SlideIn`, `FadeIn` and `Unfold` take `show`: turning it off makes the piece leave (Exit), then takes its children away and
calls `onGone` once. Shown again before it has gone, it stays. `useTalkMotion()` gives the same moves to a component that
needs a shared value of its own. Reanimated's own reduced-motion setting is off, because it would drop our fade too.

Jest runs Reanimated for real (`jest.resolver.cjs`): use fake timers, move the clock and read the pose with
`getAnimatedStyle`, as `motion.test.tsx` does.

## Scroll renderer (`src/scroll`)

Related: S2.1 part 2, #230.

Renders a consumer `scroll-document.v1` from `@knowscroll/scroll-model` (the client path only: `parseDocument`,
`parseBlock`; the admission path, with its full-grid proof, never runs on a device, and a test scans the sources for
it). The route (#229) owns chrome and navigation; `ScrollArticle` owns reading.

| Piece                                          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepareScrollDocument(input, {verify?})`      | The client's way in: `parseDocument` and a typed outcome (`ready · unsupported-version · invalid`). The hash is checked only with `verify` (it costs on Hermes).                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ScrollArticle`                                | A vertical `ScrollView`: the template's opening (poster card or editorial essay), the persistent framing (Hypothetical, perspective) and correction notes, every section and block through the registry, the end mark. Props: `document`, `observer?`, `diagnostics?`, `store?`, `anchorBlockId?`, `paused?`, `contentInset?`, `readingInset?`, `afterHeader?`, `endSlot?`. Keyed by `(assetId, revision)`.                                                                                                                                                                                                    |
| Registry (`blocks/registry.tsx`)               | Block type → component, in an exhaustive `switch` (a new block type does not compile until decided). `SCROLL_RENDERER_CAPABILITIES` is exactly what the build renders (every type of v1, equal to `FULL_V1_CAPABILITIES`); a type marked unimplemented would not be advertised, so the server's `negotiate` would replace it with a `fallback` block, and a document that still carried one shows its own text.                                                                                                                                                                                                |
| Text blocks                                    | Paragraph (marks; runs concatenated with nothing between them, so the text is the passage projection; on the web every run carries `data-ks-block` and `data-ks-offset`), subheading (a real level-3 heading; section headings are level 2; the title is level 1), list, quote, callout, disclosure (state `{expanded}` kept by revision and block), code (horizontal scroll inside the frame, focusable on the web, Copy through `expo-clipboard`). The editorial opening has a drop cap: `::first-letter` on the web, an enlarged first letter on native (no float); the paragraph text is whole either way. |
| Fallback (`blocks/fallback.tsx`)               | E02 "Diagram couldn't load · text version": the block's own text under a one-line label, never blank. `Retry` only where retrying can help (a block that threw while rendering, caught by `BlockBoundary`); a block the build cannot draw says "Needs an app update · text version" (one mono line at 390 px; the DSL doc's longer "This part needs an app update" wrapped). Every case calls `diagnostics.onRenderFallback` (internal; never shown to the reader).                                                                                                                                            |
| Anchors (`anchors.ts`)                         | `#block` is a block id (`parseBlockAnchor`, `formatBlockAnchor`); `anchorBlockId` scrolls to the block and flashes it on `content.highlight`; a block inside a disclosure opens it first.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Observer (`observer.ts`)                       | The three-event interface the recorder (#229, `client-core`) implements: `onBlockVisibility`, `onBlockInteraction`, `onActivity`. The article measures (web: IntersectionObserver rooted in the article, with per-block thresholds rebuilt on resize; native: layout and scroll offset) and reports by one rule (`reading/visibility.ts`): visible height / min(block height, reading height); a change of ≥ 0.1, a crossing of 0, 0.5 or 1, mount or unmount. Replacement observers receive current visibility and activity. Activity: `AppState` / `visibilitychange`, plus `paused` for an open overlay.    |
| Block state (`state.ts`)                       | `ScrollBlockStateStore`: `get · set · clear · earlier` by `(assetId, revision, blockId)`, values only the package's `BlockState`. In-memory by default; the AccountScope-scoped persistent one is `createScopedBlockStateStore` in `@knowscroll/client-core` (purged when the scope ends).                                                                                                                                                                                                                                                                                                                     |
| `fixtures/` (`@knowscroll/ui/scroll-fixtures`) | Original, labelled fixture documents for tests and the developer gallery (`/gallery-scroll`); never product content, never imported by production code.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Reading measure: full width on phones, 500 px on tablets, 680 px on desktops (880 for code and interactive blocks).
Code is shown in DM Mono 13/21 (the token set has no code role yet, D-006 p).

### Interactive and visual blocks (PR B)

Every block says whether it captures a gesture (`block.gesture`, derived by the package: `none`, `horizontal`, `two-axis`),
has an accessible alternative, shows its notices and keeps its state by (revision, block id). Nothing animates: states change
at once, so reduced motion needs no variant (figures and clips ask the media slot for the poster, never autoplay).

| Block                    | What it draws                                                                                                                                                                                                                                                                                                          | Accessible alternative · state · interactions                                                                                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table`                  | Caption, header row with units, aligned cells, grouped numbers (`DataTable`: `table`/`row`/`columnheader`/`cell`)                                                                                                                                                                                                      | Is its own text version                                                                                                                                                                                                                                                             |
| `figure`, `media`        | `renderMedia` slot (S2.4), else a placeholder with the alt text in plain sight; a clip's transcript is always shown; no control until media exists                                                                                                                                                                     | Alt text · transcript                                                                                                                                                                                                                                                               |
| `comparison`, `timeline` | Columns (three stack on a phone) · a rail of events in document order                                                                                                                                                                                                                                                  | Labelled groups, lists                                                                                                                                                                                                                                                              |
| `sequence`               | Stepper: "Step 2 of 5", Previous / Next / Reset, step figure                                                                                                                                                                                                                                                           | Text version lists every step · `{step}` · `step`, `control`                                                                                                                                                                                                                        |
| `diagram`                | SVG: layouts `flow-lr`, `flow-tb`, `layers`, `radial`, `cycle`, `grid` computed by `layout.ts` (no model coordinates); frames hide, point at and re-weight; static, steps, toggle or drag-to-target                                                                                                                    | "Describe this diagram" and the article text version (nodes and connections); targets as buttons beside the drag; Reset · `{frame}` · `step`, `drag`, `control`, `text_version`                                                                                                     |
| `chart`                  | SVG bar (vertical, horizontal, log), line, scatter, heatmap from the data; scales derived by `scales.ts`; series told apart by colour, dash and marker                                                                                                                                                                 | The data as a generated table ("Show data as a table", or the article text version) · `text_version` · no "inspect", no comparison glyph (v1)                                                                                                                                       |
| `simulation`             | Controls bound to declared keys (slider, stepper, typed number), one of four views (`readout`, `cards`, `plot`, `area`) scaled by the display the package stored at admission (`displayFraction`, `displayRange`: read, never computed), the readout sentence and band, the model note and the **Illustrative** notice | Slider: role `slider`, value text, arrows, Page Up/Down, Home/End, increment/decrement actions; stepper twin and the outputs in words under the text version · `{params}` · `control`, `drag` · a non-finite output shows the block's own text in place of the view (controls stay) |

Gestures (blueprint §18, `gestures/arbitration.ts`): vertical reading comes first. A horizontal capture (the slider) is
given to the block only after the horizontal axis locks and is owned until release; a two-axis capture (the diagram token)
owns the touch from the first movement; a block that declares `none` never takes a drag. One rule, two implementations:
native hands `react-native-gesture-handler` `activeOffsetX` and `failOffsetY` of ±10 px (`usePanGesture`, callbacks on the
JS thread), and the web applies `classifyMove` to pointer events on a track that says `touch-action: pan-y` (the token says
`none`). The article carries its own `GestureHandlerRootView` on native. "Text version of diagrams" is one switch for the whole
article (E03-4). When a revision changes what a block's state means the block starts over and says so (`ResetNotice`), unless
the caller declares it unchanged (`carryOverBlockIds`, from the package's anchor map).

## Scroll play blocks and the reader's chrome (`src/scroll/{play-blocks,reader,calls}`)

What Folio (below) draws a v2 Scroll with. The Stage + Spine reader that first drew them (D-133 to D-135) was retired by D-425 and deleted (#737).

**No drawing kit is left (#835).** The last v2 kit, Earth & sky, and the stage engine, the kit registry and the tilt control that served the kits are deleted; a v2 Scroll draws no figure, and a document v3's pictures are drawn by `src/scroll/picture/`, the only renderer of a Scroll's figure. A stored v2 stage (of any of the nine kits that existed) is parsed and served, and `readingModelOfV2` never reads it, so a v2 Scroll reads as text, exactly as one with no stage does.

| Piece                                                                                                                                                                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `play-blocks/`                                                                                                                                                          | The play blocks of a read stop (D-207, D-209): `PlayBlockView` draws a `sort` (cards with arrow buttons, check, how many are in place, the order and why), a `fork` (two path cards, the chosen path read, the other kept), a `scale` (an SVG line, linear or log, "you are here", zoom chips derived from the points) or a growing `chart` (bars or a line revealed a point at a time on a fixed axis), and `GuideView` draws a guide's line beside Ray (`Ray`, a yellow slanted band with a face by pose). Each has a text version, the reader's (T key) or its own switch (`useTextVersion`). They are played on the device and report nothing to the recorder; nothing in them moves by itself, so reduced motion has nothing to remove. The scale's and the chart's axes come from `blocks/chart/scales.ts`. Status: **implemented**, unit-tested (`play-blocks.test.tsx`) and smoke-tested on the web with axe at 390 and 1440 wide, also under reduced motion (`apps/client/e2e/blocks-smoke.spec.ts`); not run on a native device                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `reader/` | What a Scroll reader draws around and over its page, whichever reader draws it: the top bar and dock (`ReaderTopBar`, `ReaderDock`), the Quick answer card, the ••• list, the selection menu (Simpler, Ask), the keyboard group (`ReaderFocus`, `readerKeyOf`) and the commands a screen hands a reader (`reader-commands.ts`). |
| `calls/` | Call play as Ask's waiting puzzle shows it (`CallPlay`, `CallLock`) and the chip that shows a call's result (`PlayChip`). Folio draws calls as text and plays none (D-425). |

**The reader's chrome after the V3 frames (D-331 to D-340; status: implemented, web smoke-tested, native by unit tests only; **runtime-verified** on dev, web, 2 Nov, fidelity-v3: the seven rows, the Ask sparkle).** `ReaderMoreList` draws the rows of the ••• sheet (title, sub-line, key chip); the app chooses the rows (`moreRowsOf`). `ReaderDock` is ♡ Like · Share · Save, then ••• and the next Part (D-429): 44 px glyphs with a small word beneath, the row wrapping with large text; Share is never disabled: it names "Share a moment" or "Share this Scroll" by what it will share (`DockShare.what`); Ask is the first row of •••, no longer in the dock. `ReaderTopBar` lets Next say its word on a phone when the title leaves room, judged from layout (the controls' position and an unseen copy of the title). New reader keys: S, H, C, Shift + S, P, R, and L for Like (`reader-keys.ts`, each listed in the keyboard map). Tests: `reader-chrome.test.tsx`, `reader-keys.test.ts`.


**Quick answer card (D-253; status: implemented, web smoke-tested; **runtime-verified** on dev, web, 2 Nov, dev-check-9).** `QuickAnswerCard` (`reader/quick-answer-card.tsx`) is the presentational card the app draws under a stop through the reader's `stopFooter` slot: the server's label ("Quick answer · not a checked Scroll") on every state, then "working", the question and answer, or a plain sentence saying why there is none, with "Make it a full Scroll", "Ask a follow-up", Report and Close. It takes no model, request or evidence: the app's session owns those. It marks itself `data-ks-no-ask`, so the web selection menu offers nothing on words inside it, and Folio brings a card that appears or grows under a beat wholly on screen. Tests: `quick-answer-card.test.tsx`, `selection-menu.web.test.tsx`.

## Folio reader (`src/scroll/folio`, D-423)

Status: **implemented**, the reader for every `scroll-document.v2` (D-425), unit-tested and smoke-tested on the web; a hold is checked on the Android emulator. A Scroll as an essay: `readingModelOfV2` turns a `scroll-document.v2` into a reading model, and `FolioReader` draws it with the commands, handle, header and dock of `reader/`. Figures are a document v3's pictures, drawn by `picture/` (a v2 Scroll has none, #835). The folder's own README says how a document becomes a screen, where a new document version plugs in and how reading is measured.

## Reader of a drawn story (`src/scroll/story`, D-530)

Status: **implemented**, the reader for every `scroll-document.v4`; unit-tested, and browser-tested over fixtures. `StoryReader` draws one picture that stays while the words go by under it, and `StoryCover` draws the top of the same page for the feed. The folder's own README says how a story becomes a page and which rule names the paragraph being read.

## Swipes (`src/swipe`, D-531)

Status: **implemented** for covers, Scrolls and Reels; unit-tested, and browser-tested with real touches over fixtures. On Android it is checked by unit tests only, and a page there has no pull past its end. `SwipeFrame` goes around what moves, and `waysOf` says where each direction leads. The folder's own README says how to use it and what breaks easily.

## Platform files

Only where behaviour differs (blueprint §18):

| File                                                                                                       | Native                                                                                                                    | Web                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `display/focus-ring(.web).ts`                                                                              | Ring drawn while the element has focus (`outline*` styles)                                                                | One stylesheet draws the ring on `:focus-visible` only, so pointer clicks do not                                                                                                                                                                                                                                                                                                                                  |
| `display/printed(.web).ts` | Nothing: native styles already hold the Light values | `printedSurface()` sets `data-ks-appearance="light"`, pinning the article's page, a Reel and yellow continuation surfaces to Light in both appearances (#666) |
| `display/scroll-page-surface(.web).ts` | Nothing: native draws the Light page (#740) | `scrollPageSurface()` sets `data-ks-page`, so Folio's page takes its own palette for the person's appearance (D-424) |
| `display/semantics(.web).ts`                                                                               | `togglebutton` + checked, `radio` + checked, `tab` + selected, `tablist`, accessibility hint, dialog on the sheet's panel | `button` + `aria-pressed`, `radio` + `aria-checked`, `link` + `aria-current` (button without an `href`), `navigation` landmark, `aria-describedby`, `aria-level`, the dialog name on the Modal                                                                                                                                                                                                                    |
| `display/link(.web).ts`                                                                                    | `onPress` only                                                                                                            | `href` plus a press handler that leaves modified and middle clicks to the browser                                                                                                                                                                                                                                                                                                                                 |
| `scroll/reader/reader-focus(.web).tsx`, `display/data-set(.web).ts` | No key layer, no data attributes | The keyboard group, `data-ks-*` attributes |
| `overlay/overlay-history(.web).ts`                                                                         | Nothing (Android Back reaches `onRequestClose`); `claimOverlayEntry` returns the state unchanged                          | The transient history entry that makes browser Back close an open overlay. `claimOverlayEntry(state)` is for a screen with a history marker of its own that opens in the same commit an overlay closes (the encounter's sheet opening from a ••• sheet): it says which state the marker should carry and whether to replace the closing overlay's entry, so the overlay does not call Back and pop the new marker |

## Icons

From the export's 24 × 24 line icons (paths copied from `source/*.dc.html`): `explore`,
`universe`, `talk`, `keep`, `back`, `forward`, `chevronUp`, `chevronDown`, `arrowRight`,
`arrowLeft`, `arrowUp`, `arrowDown`, `close`, `menu`, `like`, `save`, `share`, `ask` (with "?",
so Ask never looks like Talk), `more`, `send`, `shareMoment`, `fullScreen`, `play`, `pause`,
`reel`, `scroll`, `check`, `spinner`, `retry`, `clock`, `offline`, `alert`, `info`,
`hypothetical` (branch), `corrected` (pencil), `lock`, `shield`, `plus`, `minus`, `search`,
`link`, `list`, `hash`, `find`, `tv`, `scales`, `pin` (the room's channel list), `wifiOff` and `spark` (the Universe's offline and quiet-notice marks) and `filter` (the orbit dial). Composed for this package: `person` (signed-out account glyph, from the Members
icon's geometry). Icons the export draws but no primitive needs yet (members, volume, eye, flag,
block, trash, branch map, captions) are added with the surfaces that use them; `copy` came with the Scroll code block.

## Not built here (later surfaces)

Content, message, snippet and branch cards, the share sheet's options, episode browser, mini
player, thread rail, continue tab, inputs, switches, settings rows and the spatial kit are built
with the journeys that use them, from these tokens and primitives.

### Private local Scroll positions

`ScrollArticle` accepts `initialPosition: ScrollLocalPosition` and exposes
`positionRef: Ref<ScrollPositionHandle>`. Call `positionRef.current?.capture()` synchronously
**before** parking or unmounting the article; geometry and the ref disappear during cleanup.
`onPositionChange` also reports scrolling while the article is unpaused. These are local session
callbacks, separate from `ScrollReadingObserver`; never put offsets in telemetry, URLs or API
payloads. The AccountScope consumer owns storage, identity fencing and purge.

Positions bind `assetId`, immutable `revision`, measured top-level `blockId` and
`offsetWithinBlock` (pixels from the block top to the unobscured reading edge). Web uses actual
DOM rectangles relative to the article scroller; native uses layout and scroll geometry. Restore
waits for usable geometry, subtracts the current reading top inset, clamps to the current block
height and scrollable content bounds, and adjusts after layout/font/viewport changes until the
reader takes over. Restoring invokes no block interaction; subsequent actual visible reading
continues through the normal observer/activity path.

Unknown blocks, different assets/revisions and non-finite offsets do not restore local offsets.
`anchorBlockId` retains its existing opening/highlight behaviour and is the fallback when given.
Captures inside an expanded disclosure use its top-level block ID and offset; preserve the
revision-keyed block store alongside the local position. Resume opens that disclosure before
layout. An explicitly supplied nested child ID has no independent measured box: it falls back
to the existing open-disclosure anchor behaviour, without converting its offset to parent pixels.
`initialPosition` is mount-only; remount for a different restore intent.

`media/ReelPlayer` uses Expo SDK 58's pinned expo-video 58.0.11 on both platforms. Paused first frames
serve as the poster; the title appears while loading. Visible buffering/error/retry states accompany
custom play/pause, Mute/Unmute and ±10s seek controls. The sound toggle uses the same accessible
pressed state, focus/keyboard behavior and wrapping phone control row as existing buttons. Explicit
sound changes never play, seek, reload a source or emit an observation. Those controls explicitly fence the recorder at seeks; native
controls/PiP/external/background playback are disabled because their offsurface/seek events would not
satisfy the recorder contract. Web intersection/visibility plus route focus/AppState gate observations.
A 60s grant refreshes at most every 40s during intended playback, preserving position and the same
exposure; replacement is a recording discontinuity. Paused/hidden renewal is deferred until explicit
Play (buffered media remains paused). SDK 58 web replacement internally tries autoplay: audio is muted
around replacement and paused immediately in the same JavaScript turn as well as after settlement;
only current visible foreground Play intent may resume. Internal autoplay never records evidence. Playback failure requires Retry; teardown cancels renewal and clears the
source. Native playback is still a separate emulator/device verification requirement.

### Private local Reel positions

Related: #234.

`ReelPlayer` accepts mount-only `initialPositionMs` (default zero; non-finite values become zero,
finite values clamp to `[0, durationMs]`) and `positionRef: Ref<ReelPositionHandle>`. The same public
seam works on native and web. `capture()` synchronously reads the actual SDK playhead and returns
`ReelLocalPosition { positionMs, playing, muted }`, including progress since the last recorder time update.
It returns `null` while the source is unavailable, replacing, awaiting readiness, or released; it
never substitutes a recorder sample. Call `capture()` **before** `pause()` and before unmounting to
park the current position and prior play state. `pause()` immediately clears playback intent and
pauses without emitting a sample. Repeated calls keep playback paused.

The consumer binds the position to the same activated encounter's asset and immutable revision,
stores it only within AccountScope, and purges it when that scope ends. No grant, source URL,
exposure activation, telemetry, upload or wire persistence belongs in this local position. The ref
clears synchronously on unmount or ScopeEnd; retained methods cannot operate on the ended player.
Restore waits for the source commit and SDK readiness and remains paused until explicit Play, except for the one `initialPlaying` case below (a sheet that was opened over a playing Reel and has closed).
Changing `initialPositionMs` on a mounted player does not seek; remount for another restore intent.
Grant renewal and Retry preserve the newest actual playhead instead of reapplying the initial offset. `initialMuted` is mount-only, default false; `onMutedChange` reports explicit user intent only.
The sound choice is distinct from temporary SDK autoplay muting. While replacement is pending,
toggles update intent but keep the SDK muted; settlement pauses first, then restores the latest
choice. Disposed players never receive a late unmute or resume. The encounter owner retains the
sound choice only for that exact entry, including a park with unavailable SDK position; scope end,
eviction or a new encounter ends that preference. It is not part of durable resume storage.
This is a player prerequisite only: navigation/Back integration and real native/browser acceptance
remain separate work. Playback restoration after a sheet is `initialPlaying`, below.

`ReelPlayer.renderStage` optionally wraps only the video and its play surface in an app-owned
navigation surface. Its returned element must fill the supplied stage. The screen's chrome (switch,
actions, title, progress, edge tabs) is passed as `children` and drawn over the stage, outside that
wrapper, so encounter navigation never has to inspect private button nodes or capture their gestures.
This hook adds no player, source, grant, position or recorder lifecycle; the app owns axis/edge/child
arbitration. SDK stand-in CI verifies the stage/chrome boundary and source/playhead continuity across
wrapper rerenders; actual full-stage gestures and decoding require consumer browser/native evidence.

`initialPlaying` (mount-only) is for one case: the Reel was playing under a sheet that has just
closed (D-006 k), so it plays on once its source is restored and the stage is visible, and again if the
screen becomes active after that. The encounter sets it from `resumePlaying` and never for Back, a trail
jump or a tab detour, which return paused.

Play and pause are one stage-wide button (a Play disc while paused, Retry after a failure). A screen
that draws its own compact controls (a thread's inline player) turns that off and must then pass
`controlsRef`: `tapToToggle: false` without it does not type-check, so a player cannot be left
unplayable. `ReelControls` gives that screen `toggle()` (play, pause or Retry, exactly as tapping the
stage would) and `seekBy(seconds)` (clamped to the Reel); it creates no source, grant or recorder event
beyond what the same action would.

### Reel geometry

Related: #234, #359.

`ReelPlayer` fills its parent: the stage and the chrome layer are both absolute-filled inside a frame
with `flex: 1`. It measures nothing for its own height. A screen that wants a smaller player (a thread)
gives the player's parent a height; Explore gives it the whole screen, or a column of at most 480 px on
a wide display. Layout changes never replace the SDK player/source or reset sound/playhead. Web
visibility observes the video stage itself. `FormatSwitch` bounds its full state labels to the parent
width and permits wrapping while preserving 44 px targets.

### RowLink

Related: #242.

`RowLink` is one list row that is a link to a destination (a person's shared things, a menu of settings). It is at least 48 px tall, shows
the focus ring on paper and, with `href`, is a real `<a>` on the web (Enter, middle-click, new tab). `label` is its
whole accessible name. `current` marks the row whose destination is open beside the list (`aria-current="page"` and a
tint). `tint` sets that colour (the highlight on paper; a cream wash on the dark sky), and `focusTone` picks the ring
for the ground the row sits on: `onLight` (cobalt) on paper, `onDark` (yellow) on the sky (D-006 n, 3:1 under 1.4.11). It
draws no content of its own; the caller supplies the row.

### TalkRow, TalkGroup and TalkListLoading

Related: #1030, D-506.

`TalkRow` is one chat in Talk's list: a friend, a thread or a room. The caller gives what stands at its left (46 px) and
its whole accessible name, which has everything that is drawn and what there was no room for. The marks (`unread`,
`count`, `mentions`, `muted`) pop in when they come later, and new last words fade over the old ones. Their testIDs are
the row's own with `-dot`, `-count`, `-mentions` or `-muted`. `TalkGroup` puts rows under a heading and moves one that
rises over the others; it draws nothing for no rows. `level` is the heading's: 2 on Talk's own page, 3 in its column beside
a chat. `TalkListLoading` is the same list with rows that have no words yet.

### TypingDots

Related: #1033, D-507.

A friend is writing: three dots in a bubble of theirs, as high as one line of words. `label` is all a screen reader gets, as words
("Ravi Menon is typing"). It only draws; the chat decides when, and wraps it in `PopIn`. With less motion the dots hold still.

### SearchField, FoundGroup, FoundRow, FoundText and FootPill

Related: #1044, D-511.

`SearchField` is where somebody types what they look for in Talk: `label` is its name, `where` shows the one chat that is searched, and
`onClose` gives it its own × and Escape (without it the × clears what was typed). `FoundRow` is one message that was found, with a
face, who and where, the day, and about two lines; `FoundGroup` lists such rows, or `TalkRow`s, under a heading with how many there are.
`FoundText` draws a text whose found pieces are marked (`testID="found-words"`); `TalkRow` takes them for its name as `found`.
`FootPill` is a dark button over the foot of a chat, like "Back to latest".

### Emoji, EmojiWords and BigEmoji

Related: #1057, D-515.

`EmojiWords` goes inside a `Text` with the same `variant` and draws the emoji of its words; every place that shows what somebody
wrote uses it. `BigEmoji` is a message with only emoji, and `Emoji` is one in a square of any size. What is an emoji, where its
file is and whether it moves comes from `EmojiContext`, which the app fills (`apps/client/providers/emoji.tsx`); without it words stay words.

On the web `kept-pictures.ts` plays each moving emoji once and keeps its pictures, `picture-clock.ts` is the one clock that shows them, 25 a
second, and `in-view.ts` lets those off the screen rest. `plain-canvas.ts` keeps the player's drawing off the graphics card, which held up
the page. A phone shows its own still emoji, and the party ones moving. The pictures and their licences: `assets/emoji/README.md`.

### Keyboard on the web

React Native Web gives a checkbox, radio or switch Enter but reserves Space for button roles. Spread
`spaceActivates(action)` on such a `Pressable` so Space presses it once (no repeat while held); on native it adds
nothing. It also does not write `accessibilityState` to the DOM: set `aria-checked`, `aria-expanded`, `aria-busy`
or `aria-current` beside it. `dialogSemantics(title)` goes on a sheet inside a `Modal` and `dialogHostSemantics(title)`
on the `Modal` itself, so the web dialog has one name.

`usePageInert(open)` makes the app root `inert` while a modal sheet is open (the sheet is drawn into `document.body`, outside
it), so the page behind cannot be focused, clicked or read; holds are counted so a sheet over a sheet frees the page only
when the last one closes. `BottomSheet` and the Universe's modal sheets use it.

`DisplayRoot` reads the system text size: the window's font scale on native, and on the web the browser's own text size
(the root font size over 16 px, at least 1), read again on resize and focus. The type roles then apply their 200 % rules
as on a phone. Page zoom changes the window width instead, which the breakpoints follow.

### Reading without answering (D-397)

Implemented: each call offers Reveal explanation and Keep reading. A reveal without a lock discards any uncommitted pick, shows the explanation (and its reveal picture when present), and reports only a reveal interaction. It never calls play or awards a reward. Navigation and revision-bound resume are independent of calls. Zero-call Scrolls keep the recap and ways on without a Final call prompt, score or challenge button. Old locks continue to render from the original revision.
