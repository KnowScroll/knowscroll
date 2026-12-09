# Fonts

Unmodified files from the Google Fonts distribution, fetched 2026-09-21 (carried from v1):

| File | Family | Licence |
|---|---|---|
| `BricolageGrotesque.ttf` (variable) | Bricolage Grotesque — display and headings | `BricolageGrotesque-OFL.txt` |
| `InstrumentSans.ttf` (variable) | Instrument Sans — body and UI | `InstrumentSans-OFL.txt` |
| `DMMono.ttf` | DM Mono — small caps labels | `DMMono-OFL.txt` |
| `SourceSerif4.woff2` (variable, weights 200–900, latin subset) | Source Serif 4 — the lettering of the Ink picture style (and the figures of the Ink sketch style) | `SourceSerif4-OFL.txt` |
| `PatrickHand.woff2` (one weight, latin subset) | Patrick Hand — the handwriting of the Sketchbook picture style (and the labels of the Ink sketch style) | `PatrickHand-OFL.txt` |

Each licence file must travel with its font. The app bundles these files; the reader never requests Google Fonts.

The two `.woff2` files are the latin subset of the Google Fonts distribution (fetched 2026-12-09 from the Google Fonts CSS API, `fonts.gstatic.com`; licences from the `google/fonts` repository), unmodified. They are for the picture styles (`packages/ui/src/scroll/picture/styled/`): they are not in the root layout's `useFonts`, which would delay every screen, but loaded when a styled picture needs them (`apps/client/theme/picture-fonts.ts`). Characters outside the latin subset fall back to the page's serif or sans-serif.
