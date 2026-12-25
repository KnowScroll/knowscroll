# Google's moving emoji

"Noto animated emoji" by Google, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
(announced at <https://developers.googleblog.com/en/updates-to-emoji-new-characters-new-animation-new-color-customization-and-more/>),
from <https://googlefonts.github.io/noto-emoji-animation/>. The app names Google and the licence in Account, Accessibility & playback.

**Changed by us:** numbers rounded to a thousandth, names nothing reads dropped, and `rest` added, the picture shown while
nothing moves. Each file is a Lottie animation, packed with gzip, named after the emoji's code points.
`scripts/emoji/fetch-moving.mjs` makes them. A server keeps `/assets/*` for a year (Caddy), so a changed set goes into a new
folder, `google-2`.
