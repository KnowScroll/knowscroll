# Scroll stage

Draws the picture of a Scroll. What stands on the stage, and where, is decided in `@knowscroll/scroll-model/stage`: a staging and a reading position come to a `Picture`. This package only draws that picture, so the same code runs in the app, in the worker and in a test.

| Folder | What it holds |
|---|---|
| `src/pen/` | `Pen`, the few things a drawing may do, with a canvas behind it (`CanvasPen`) or an SVG (`SvgPen`, an entry of its own, `./svg`, for Android, shared pictures and the server), and the marks of the linocut |
| `src/things/` | One drawing for every thing of the catalogue. The objects and machines are an entry of their own, `./more-things`, that the web fetches only when a staging shows one (`./more-names`); whoever draws hands them over in `FrameView.more` |
| `src/places/` | Skies, ground and one backdrop for every place |
| `src/map/` | The land from above, towns, roads and travellers |
| `src/frame/` | Puts a whole picture together: scene, map, sketch, words, weather, the tear between two stages |
| `sheet/` | A tool for whoever draws: it paints things, places or a whole staging on one sheet |

```sh
node sheet/sheet.mjs things person,coach out.png --light night
node sheet/sheet.mjs places road,sea out.png
node sheet/sheet.mjs staging story.json out.png --at 0,1,1.5
```

A drawing must be the same every time for the same input. It has no randomness and no clock: small motion comes from the `time` it is given, and at `time` 0 it is a good still.
