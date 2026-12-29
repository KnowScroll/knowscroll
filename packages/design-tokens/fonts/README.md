# Fonts

Unmodified files from the Google Fonts distribution, fetched 2026-09-21 (carried from v1), and one small font of our own, the last:

| File | Family | Licence |
|---|---|---|
| `BricolageGrotesque.ttf` (variable) | Bricolage Grotesque — display and headings | `BricolageGrotesque-OFL.txt` |
| `InstrumentSans.ttf` (variable) | Instrument Sans — body and UI | `InstrumentSans-OFL.txt` |
| `DMMono.ttf` | DM Mono — small caps labels | `DMMono-OFL.txt` |
| `BricolageGrotesque.woff2`, `InstrumentSans.woff2`, `DMMono.woff2` | The three TTF files above, whole, as WOFF2: what the web app downloads | The same three |
| `EmojiSpace.ttf` (1.1 KB) | Emoji Space: made by us (D-515). It has nothing but blank letters, 1.5 em wide, from U+E000. Each stands for one party emoji in the message box on the web, where its picture lies over it | Ours |

Each licence file must travel with its font. The app bundles these files; the reader never requests Google Fonts.

Phones ship the three TTF files. The web app loads their WOFF2 copies (`apps/client/theme/app-font-files.web.ts`), since its first paint waits for all three. The copies are not subsetted. After changing one of those TTF files, write them again:

```sh
pnpm --filter @knowscroll/design-tokens run fonts:web
```

`src/web-fonts.test.ts` fails if a committed WOFF2 is not the same font as its TTF (every table and every glyph outline).

`EmojiSpace.ttf` was written with fontTools' `FontBuilder`: 1,000 units to an em, ascent 800, descent 200, and one empty glyph 1,500 units wide for U+E000 to U+E0FF. That is room for 256 party emoji, and there are 48.
