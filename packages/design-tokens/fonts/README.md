# Fonts

Unmodified files from the Google Fonts distribution, fetched 2026-09-21 (carried from v1), and one small font of our own, the last:

| File | Family | Licence |
|---|---|---|
| `BricolageGrotesque.ttf` (variable) | Bricolage Grotesque — display and headings | `BricolageGrotesque-OFL.txt` |
| `InstrumentSans.ttf` (variable) | Instrument Sans — body and UI | `InstrumentSans-OFL.txt` |
| `DMMono.ttf` | DM Mono — small caps labels | `DMMono-OFL.txt` |
| `BricolageGrotesque.woff2`, `InstrumentSans.woff2`, `DMMono.woff2` | The three TTF files above, whole, as WOFF2: what the web app downloads | The same three |
| `SourceSerif4.woff2` (variable, weights 200–900, latin subset) | Source Serif 4 — the lettering of the Ink picture style (and the figures of the Ink sketch style) | `SourceSerif4-OFL.txt` |
| `PatrickHand.woff2` (one weight, latin subset) | Patrick Hand — the handwriting of the Sketchbook picture style (and the labels of the Ink sketch style) | `PatrickHand-OFL.txt` |
| `BarlowCondensed-500.woff2`, `BarlowCondensed-600.woff2` (latin subset) | Barlow Condensed — the capitals of the Blueprint picture style | `BarlowCondensed-OFL.txt` |
| `Schoolbell.woff2` (one weight, latin subset) | Schoolbell — the chalk lettering of the Chalkboard picture style | `Schoolbell-LICENSE.txt` (**Apache 2.0**, not OFL: the Google Fonts distribution licenses Schoolbell that way) |
| `OldStandardTT-400.woff2`, `OldStandardTT-700.woff2` (latin subset) | Old Standard TT — the old-style serif of the Engraving plate picture style | `OldStandardTT-OFL.txt` |
| `Nunito.woff2` (variable, weights 500–800, latin subset) | Nunito — the labels of the Paper cut-out picture style | `Nunito-OFL.txt` |
| `Fredoka.woff2` (variable, weights 400–700, latin subset) | Fredoka — the numbers and statements of the Paper cut-out picture style | `Fredoka-OFL.txt` |
| `EduSABeginner.woff2` (variable, weights 400–700, latin subset) | Edu SA Beginner — the handwriting of the Field notebook picture style | `EduSABeginner-OFL.txt` |
| `EmojiSpace.ttf` (1.1 KB) | Emoji Space: made by us (D-515). It has nothing but blank letters, 1.5 em wide, from U+E000. Each stands for one party emoji in the message box on the web, where its picture lies over it | Ours |

The Riso print picture style draws in Bricolage Grotesque, the `BricolageGrotesque.ttf` above: the app registers the same file a second time under the name `Bricolage Grotesque` (the name the style's lettering uses), so no new file is carried for it.

Each licence file must travel with its font. The app bundles these files; the reader never requests Google Fonts.

Phones ship the three TTF files. The web app loads their WOFF2 copies (`apps/client/theme/app-font-files.web.ts`), since its first paint waits for all three. The copies are not subsetted. After changing one of those TTF files, write them again:

```sh
pnpm --filter @knowscroll/design-tokens run fonts:web
```

`src/web-fonts.test.ts` fails if a committed WOFF2 is not what that command writes, or is not the same font as its TTF (every table and every glyph outline).

The other `.woff2` files are the latin subset of the Google Fonts distribution (fetched 2026-12-09 from the Google Fonts CSS API, `fonts.gstatic.com`; licences from the `google/fonts` repository), unmodified. They are for the picture styles (`packages/ui/src/scroll/picture/styled/`): they are not in the root layout's `useFonts`, which would delay every screen, but loaded when a styled picture needs them (`apps/client/theme/picture-fonts.ts`). Characters outside the latin subset fall back to the page's serif or sans-serif.

`EmojiSpace.ttf` was written with fontTools' `FontBuilder`: 1,000 units to an em, ascent 800, descent 200, and one empty glyph 1,500 units wide for U+E000 to U+E0FF. That is room for 256 party emoji, and there are 48.
